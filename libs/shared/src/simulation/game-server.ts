import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import { roleOf } from './traffic-flow';

/** What sits in front of a game server and decides which replica gets each input. */
export interface SessionMisroute {
  gameServerId: string;
  /** Distributors in front of it that route with no notion of the match (round robin, least connections, IP hash, proxies). */
  distributorIds: string[];
  /** Share of its inputs that land on a replica that does not hold their match, and fail. */
  share: number;
}

/** Only a Load Balancer routing by session keeps a whole match on one replica; a client connecting straight to the address the matchmaker gave is fine too. */
function routesBySession(node: ComponentNode): boolean {
  return node.config?.kind === 'lb' && node.config.algorithm === 'session';
}

/**
 * AD-165: a match lives in the memory of one replica. A distributor that spreads inputs without knowing the match
 * sends each one to any of the N replicas, so 1 − 1/N of them reach a server that never heard of that match. IP hash
 * pins a player, not a match: the other players of the same match hash elsewhere. With one replica nothing misroutes.
 */
export function sessionMisroutes(graph: ArchitectureGraph): SessionMisroute[] {
  if (graph.simulation?.engineRules === 'v3') return [];
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const out: SessionMisroute[] = [];
  for (const node of graph.nodes) {
    if (node.type !== 'game_server') continue;
    const replicas = Math.max(1, node.replicas ?? 1);
    if (replicas <= 1) continue;
    const feeders = graph.edges.filter((e) => e.to === node.id).map((e) => byId.get(e.from)).filter((n): n is ComponentNode => n != null);
    const blind = feeders.filter((n) => roleOf(n) === 'distributor' && n.type !== 'dns' && !routesBySession(n));
    if (blind.length === 0) continue;
    out.push({ gameServerId: node.id, distributorIds: blind.map((n) => n.id), share: (blind.length / feeders.length) * (1 - 1 / replicas) });
  }
  return out;
}

/** Error rate per game server from misrouted inputs, to add to the chaos errors. */
export function sessionMisrouteErrors(graph: ArchitectureGraph): Record<string, number> {
  return Object.fromEntries(sessionMisroutes(graph).map((m) => [m.gameServerId, m.share]));
}

export interface ScaleOutInput {
  /** Players online, spread over the old replicas when the scale-out happens. */
  players: number;
  fromReplicas: number;
  toReplicas: number;
  playersPerReplica: number;
  matchMinutes: number;
  /** Minutes since the new replicas came up. */
  minute: number;
}

export interface ScaleOutLoad {
  /** Use of each replica that was already running (its old matches plus any new ones). */
  oldReplica: number;
  /** Use of each replica that came up with the scale-out. */
  newReplica: number;
}

/**
 * Scaling out does not move matches already running (AD-165): they stay in the memory of the replica that started
 * them. Matches end evenly over `matchMinutes`; the players that come back to the queue are placed by the matchmaker on
 * the emptiest replicas, so the old replicas only cool down as their matches end (doubling the fleet balances when half
 * of the old matches have ended, 10 of the 20 minutes).
 */
export function scaleOutLoad(input: ScaleOutInput): ScaleOutLoad {
  const from = Math.max(1, input.fromReplicas);
  const to = Math.max(from, input.toReplicas);
  const cap = Math.max(1e-9, input.playersPerReplica);
  const ended = Math.min(1, Math.max(0, input.minute) / Math.max(1e-9, input.matchMinutes));
  const stayingPerOld = (input.players * (1 - ended)) / from;
  const requeued = input.players * ended;
  const newCount = to - from;
  // the matchmaker fills the emptiest replicas first: the new ones, up to the level of the old ones, then all evenly
  if (requeued <= stayingPerOld * newCount) {
    return { oldReplica: stayingPerOld / cap, newReplica: newCount === 0 ? 0 : requeued / newCount / cap };
  }
  const balanced = input.players / to;
  return { oldReplica: balanced / cap, newReplica: newCount === 0 ? 0 : balanced / cap };
}
