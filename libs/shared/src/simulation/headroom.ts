import type { ArchitectureGraph, SimulationSettings } from '../schema/architecture-graph';
import { normalizeGraph, resolveIngressRps } from '../schema/normalize-graph';
import { evaluateSimulation, type SimulationEvaluation } from './evaluate-simulation';
import { MAX_INGRESS_RPS } from './traffic-scale';
import { waitsAtLimit } from './traffic-flow';

export interface Headroom {
  /** Highest ingress the design serves without any node above capacity. */
  maxRps: number;
  currentRps: number;
  /** maxRps / currentRps: below 1 the design is already over capacity. */
  factor: number;
  /** First node to saturate as load grows. */
  bottleneckId: string | null;
  bottleneckLabel: string | null;
  /**
   * AD-161: a waiting room (Rate Limiter with `overflow: 'wait'`, AD-146) accepts up to `maxRps` but lets through only
   * its limit; the rest waits in line. The one with the lowest limit below `maxRps`, so the HUD can say both numbers.
   */
  waitingRoom?: { id: string; label: string; passRps: number };
}

/** AD-161: what passes through the waiting room, as the HUD and the link preview both say it. */
export interface WaitingRoomPass {
  label: string;
  passRps: number;
  /** The waiting room is also the first node to saturate (it accepts no more than it lets through plus its line). */
  isBottleneck: boolean;
}

export function waitingRoomPass(headroom: Pick<Headroom, 'waitingRoom' | 'bottleneckId'>): WaitingRoomPass | null {
  const room = headroom.waitingRoom;
  return room ? { label: room.label, passRps: room.passRps, isBottleneck: room.id === headroom.bottleneckId } : null;
}

function waitingRoomOf(graph: ArchitectureGraph, maxRps: number): Headroom['waitingRoom'] {
  let best: Headroom['waitingRoom'];
  for (const node of graph.nodes) {
    const limit = waitsAtLimit(node);
    if (limit === null || limit >= maxRps || (best && best.passRps <= limit)) continue;
    best = { id: node.id, label: node.label || node.type, passRps: limit };
  }
  return best;
}

const SEARCH_STEPS = 28;
const CEILING_RPS = MAX_INGRESS_RPS;

function withIngress(graph: ArchitectureGraph, rps: number): ArchitectureGraph {
  const sim = graph.simulation as SimulationSettings;
  const readFrac = (sim.readRps ?? 0) + (sim.writeRps ?? 0) > 0 ? (sim.readRps ?? 0) / ((sim.readRps ?? 0) + (sim.writeRps ?? 0)) : sim.readRatio / 100;
  const base = resolveIngressRps(sim);
  const users = sim.concurrentUsers != null && base > 0 ? { concurrentUsers: (sim.concurrentUsers * rps) / base } : {};
  return { ...graph, simulation: { ...sim, rps, readRps: rps * readFrac, writeRps: rps * (1 - readFrac), growthFactor: 1, ...users } };
}

/** Something over capacity, or a queue whose consumers already pull at full pace and still fall behind (AD-147). */
function saturated(evaluation: SimulationEvaluation): boolean {
  return Object.values(evaluation.nodes).includes('hot') || (evaluation.atPace?.length ?? 0) > 0;
}

function hottest(graph: ArchitectureGraph, evaluation: SimulationEvaluation): string | null {
  let best: string | null = null;
  let bestUtil = 0;
  const atPace = new Set(evaluation.atPace ?? []);
  for (const node of graph.nodes) {
    const runtime = evaluation.runtime[node.id];
    // the consumer at full pace is what to scale, ahead of the queue that only shows its lag
    const util = (runtime?.utilization ?? 0) + ((runtime?.queueLagSeconds ?? 0) > 0 ? 1 : 0) + (atPace.has(node.id) ? 1.5 : 0);
    if (util > bestUtil) {
      bestUtil = util;
      best = node.id;
    }
  }
  return best;
}

/** How much traffic the design can take before something saturates, and what saturates first. */
export function findHeadroom(graph: ArchitectureGraph): Headroom | null {
  const normalized = normalizeGraph(graph);
  if (normalized.nodes.length === 0 || normalized.edges.length === 0) return null;
  const currentRps = resolveIngressRps(normalized.simulation as SimulationSettings);
  // AD-130: when no client sends anything anywhere (no arrows out, or arrows reversed), the design serves 0.
  const clients = normalized.nodes.filter((n) => n.type === 'client_web' || n.type === 'client_mobile');
  if (clients.length > 0 && !normalized.edges.some((e) => clients.some((c) => c.id === e.from))) {
    const first = clients[0]!;
    return { maxRps: 0, currentRps, factor: 0, bottleneckId: first.id, bottleneckLabel: first.label || first.type };
  }

  let low = 0;
  let high = 1;
  while (!saturated(evaluateSimulation(withIngress(normalized, high)))) {
    if (high >= CEILING_RPS) {
      const waitingRoom = waitingRoomOf(normalized, CEILING_RPS);
      return {
        maxRps: CEILING_RPS,
        currentRps,
        factor: CEILING_RPS / Math.max(currentRps, 1),
        bottleneckId: null,
        bottleneckLabel: null,
        ...(waitingRoom ? { waitingRoom } : {}),
      };
    }
    low = high;
    high = Math.min(high * 4, CEILING_RPS);
  }
  for (let i = 0; i < SEARCH_STEPS && high - low > 1; i++) {
    const mid = (low + high) / 2;
    if (saturated(evaluateSimulation(withIngress(normalized, mid)))) high = mid;
    else low = mid;
  }

  const atLimit = evaluateSimulation(withIngress(normalized, high));
  const bottleneckId = hottest(normalized, atLimit);
  const node = normalized.nodes.find((n) => n.id === bottleneckId);
  const maxRps = Math.floor(low);
  const waitingRoom = waitingRoomOf(normalized, maxRps);
  return {
    maxRps,
    currentRps,
    factor: Math.round((maxRps / Math.max(currentRps, 1)) * 100) / 100,
    bottleneckId,
    bottleneckLabel: node?.label ?? node?.type ?? null,
    ...(waitingRoom ? { waitingRoom } : {}),
  };
}
