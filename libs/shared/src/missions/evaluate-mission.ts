import type { ArchitectureFinding, ArchitectureGraph } from '../schema/architecture-graph';
import type { Locale } from '../schema/problem';
import { normalizeGraph } from '../schema/normalize-graph';
import type { ChaosContext } from '../resilience/chaos-modifiers';
import { getChaosEvent } from '../resilience/failure-catalog';
import { isMissionEvent } from '../resilience/mission-events';
import { evaluateSimulation, type SimulationEvaluation } from '../simulation/evaluate-simulation';
import type { Headroom } from '../simulation/headroom';
import { analyzeTopology } from '../simulation/analyze-topology';
import { propagate } from '../simulation/traffic-flow';
import { formatUsd } from '../judge/evaluate-cost-budget';
import { percentText } from '../i18n/percent';
import { headroomAtMissionLoad, withMissionWorkload } from './mission-load';

export { withMissionWorkload };
import { adjacency, hasDirectEdge, nodesOfType, reaches, typesOf } from './graph-queries';
import type {
  Cmp,
  DisasterId,
  FlowRef,
  LiveReadout,
  MetricKey,
  Mission,
  MissionEvaluation,
  MissionWorkload,
  Predicate,
  TypeSet,
} from './types';

const QUEUE_TYPES = ['message_queue', 'kafka', 'pub_sub'] as const;
const CACHE_TYPES = ['cache_redis', 'cdn'] as const;

export interface PredicateResult {
  ok: boolean;
  /** Metric value behind the verdict, when the predicate measures one. */
  value?: number | null;
}

export interface MissionScenario {
  /** Ingress multiplier over the mission load. */
  multiplier: number;
  event?: DisasterId;
  target?: TypeSet;
  magnitude?: number;
}

interface ScenarioData {
  graph: ArchitectureGraph;
  chaos: ChaosContext | null;
  supported: boolean;
  evaluation(): SimulationEvaluation;
  topology(): ArchitectureFinding[];
  headroom(): Headroom | null;
}

function compare(value: number, cmp: Cmp, target: number | string | boolean): boolean {
  if (typeof target !== 'number') return cmp === 'eq' && (value as unknown) === target;
  switch (cmp) {
    case 'lt':
      return value < target;
    case 'lte':
      return value <= target;
    case 'gt':
      return value > target;
    case 'gte':
      return value >= target;
    case 'eq':
      return value === target;
  }
}

function compareAny(value: unknown, cmp: Cmp, target: string | number | boolean): boolean {
  if (typeof value === 'number' && typeof target === 'number') return compare(value, cmp, target);
  return cmp === 'eq' && value === target;
}

function isKnownEvent(id: DisasterId): boolean {
  return getChaosEvent(id) !== undefined || isMissionEvent(id);
}

/** Evaluates predicates of one mission against one drawing, caching every engine run per scenario. */
export class MissionContext {
  private readonly scenarios = new Map<string, ScenarioData>();
  private readonly flowEdges = new Map<FlowRef, Set<string>>();

  constructor(
    readonly mission: Pick<Mission, 'workload'> & { id?: string },
    readonly graph: ArchitectureGraph,
  ) {}

  scenario(s: MissionScenario = { multiplier: 1 }): ScenarioData {
    const key = `${s.multiplier}|${s.event ?? ''}|${s.target ? [...typesOf(s.target)].join(',') : ''}|${s.magnitude ?? ''}`;
    const hit = this.scenarios.get(key);
    if (hit) return hit;
    const graph = withMissionWorkload(this.graph, this.mission.workload, s.multiplier);
    let chaos: ChaosContext | null = null;
    let supported = true;
    if (s.event) {
      const target = s.target ? nodesOfType(graph, s.target)[0] : undefined;
      if (!isKnownEvent(s.event) || (s.target && !target)) {
        supported = false;
      } else {
        chaos = { eventId: s.event, ...(target ? { targetNodeId: target.id } : {}), ...(s.magnitude ? { magnitude: s.magnitude } : {}) };
      }
    }
    let evaluation: SimulationEvaluation | undefined;
    let topology: ArchitectureFinding[] | undefined;
    let headroom: Headroom | null | undefined;
    const data: ScenarioData = {
      graph,
      chaos,
      supported,
      evaluation: () => (evaluation ??= evaluateSimulation(graph, chaos)),
      topology: () => (topology ??= analyzeTopology(graph, data.evaluation(), { problemId: this.mission.id })),
      headroom: () =>
        headroom === undefined ? (headroom = headroomAtMissionLoad(this.graph, this.mission.workload, s.multiplier)) : headroom,
    };
    this.scenarios.set(key, data);
    return data;
  }

  /** Edges that carry traffic of one kind (read-only, write-only, or one named flow alone). */
  edgesCarrying(flow: FlowRef): Set<string> {
    const hit = this.flowEdges.get(flow);
    if (hit) return hit;
    const graph = withMissionWorkload(this.graph, this.mission.workload);
    const named = this.mission.workload.flows?.find((f) => f.id === flow);
    let edgeRps: Record<string, number>;
    if (named) {
      const r = named.readRatio / 100;
      edgeRps = propagate(graph, { r, w: 1 - r }, {}, {}, { sourceFlows: [{ r, w: 1 - r, entry: typesOf(named.entry) }] }).edgeRps;
    } else {
      const ingress = flow === 'read' ? { r: 1, w: 0 } : { r: 0, w: 1 };
      edgeRps = propagate(graph, ingress, {}).edgeRps;
    }
    const set = new Set(Object.entries(edgeRps).filter(([, rps]) => rps > 0).map(([id]) => id));
    this.flowEdges.set(flow, set);
    return set;
  }

  metric(metric: MetricKey, on: TypeSet | undefined, scenario: MissionScenario = { multiplier: 1 }): number | null {
    const sc = this.scenario(scenario);
    if (!sc.supported) return null;
    const pick = (fallback?: TypeSet) => {
      const set = on ?? fallback;
      return set ? nodesOfType(sc.graph, set) : sc.graph.nodes.filter((n) => n.type !== 'client_web' && n.type !== 'client_mobile');
    };
    switch (metric) {
      case 'capacityFactor':
        return sc.headroom()?.factor ?? null;
      case 'p99':
        return sc.evaluation().p99LatencyMs;
      case 'p99Read':
        return sc.evaluation().readLatency.p99;
      case 'p99Write':
        return sc.evaluation().writeLatency.p99;
      case 'availability':
        return sc.evaluation().availability;
      case 'errorRate':
        return sc.evaluation().errorRate;
      case 'monthlyCost':
        return sc.evaluation().monthlyCostUsd;
      case 'utilization': {
        const nodes = pick();
        if (nodes.length === 0) return null;
        const runtime = sc.evaluation().runtime;
        return Math.max(...nodes.map((n) => runtime[n.id]?.utilization ?? 0));
      }
      case 'dropped': {
        const nodes = pick();
        if (nodes.length === 0) return null;
        const runtime = sc.evaluation().runtime;
        return nodes.reduce((s, n) => s + (runtime[n.id]?.droppedRps ?? 0), 0);
      }
      case 'queueLagSec': {
        const nodes = pick(QUEUE_TYPES);
        if (nodes.length === 0) return null;
        const runtime = sc.evaluation().runtime;
        return Math.max(...nodes.map((n) => runtime[n.id]?.queueLagSeconds ?? 0));
      }
      case 'duplicateWritePct': {
        const ev = sc.evaluation();
        if (!on) return ev.duplicateWritePct ?? 0;
        const written = nodesOfType(sc.graph, on).flatMap((n) => (ev.duplicateWrites?.[n.id] ? [ev.duplicateWrites[n.id]!.pct] : []));
        return written.length === 0 ? null : Math.max(...written);
      }
      case 'cacheHitRate': {
        const nodes = pick(CACHE_TYPES);
        const rates = nodes.flatMap((n) => (n.config?.kind === 'cache' || n.config?.kind === 'cdn' ? [n.config.hitRate] : []));
        return rates.length === 0 ? null : Math.min(...rates);
      }
    }
  }

  /** Node behind a metric (the most loaded of `on`), for live readouts. */
  metricNode(metric: MetricKey, on: TypeSet | undefined): string | null {
    const sc = this.scenario();
    const nodes = on ? nodesOfType(sc.graph, on) : sc.graph.nodes;
    if (nodes.length === 0) return null;
    const runtime = sc.evaluation().runtime;
    const score = (id: string) =>
      metric === 'queueLagSec' ? runtime[id]?.queueLagSeconds ?? 0 : metric === 'dropped' ? runtime[id]?.droppedRps ?? 0 : runtime[id]?.utilization ?? 0;
    const best = [...nodes].sort((a, b) => score(b.id) - score(a.id))[0]!;
    return best.label || best.type;
  }

  check(p: Predicate, scenario: MissionScenario = { multiplier: 1 }): PredicateResult {
    const graph = this.scenario(scenario).graph;
    switch (p.kind) {
      case 'has': {
        const count = nodesOfType(graph, p.type).length;
        return { ok: count >= (p.min ?? 1), value: count };
      }
      case 'edge':
        return { ok: hasDirectEdge(graph, p.from, p.to) };
      case 'reach':
        return { ok: this.reach(graph, p.from, p.to, p.flow) };
      case 'via': {
        if (!this.reach(graph, p.from, p.to, p.flow)) return { ok: false };
        const blocked = new Set(nodesOfType(graph, p.through).map((n) => n.id));
        return { ok: !this.reach(graph, p.from, p.to, p.flow, blocked) };
      }
      case 'config': {
        const nodes = nodesOfType(graph, p.type);
        if (nodes.length === 0) return { ok: false };
        const test = (n: (typeof nodes)[number]) =>
          compareAny((n.config as unknown as Record<string, unknown> | undefined)?.[p.field], p.cmp, p.value);
        return { ok: p.all ? nodes.every(test) : nodes.some(test) };
      }
      case 'replicas': {
        const nodes = nodesOfType(graph, p.type);
        const best = nodes.length === 0 ? null : Math.max(...nodes.map((n) => n.replicas ?? 1));
        return { ok: nodes.some((n) => compare(n.replicas ?? 1, p.cmp, p.value)), value: best };
      }
      case 'distinct': {
        const fed = new Set(graph.edges.flatMap((e) => (e.direction === 'bidirectional' ? [e.to, e.from] : [e.to])));
        const count = nodesOfType(graph, p.type).filter((n) => fed.has(n.id)).length;
        return { ok: count >= p.min, value: count };
      }
      case 'noFinding': {
        const sc = this.scenario(scenario);
        const on = p.on ? new Set(nodesOfType(graph, p.on).map((n) => n.id)) : null;
        const hits = sc
          .topology()
          .filter((f) => f.code === p.code && (!on || f.nodeIds.some((id) => on.has(id))));
        return { ok: hits.length === 0, value: hits.length };
      }
      case 'metric': {
        const value = this.metric(p.metric, p.on, scenario);
        return { ok: value != null && compare(value, p.cmp, p.value), value };
      }
      case 'underDisaster':
        return this.check(p.then, { ...scenario, event: p.event, target: p.target, magnitude: p.magnitude });
      case 'atLoad':
        return this.check(p.then, { ...scenario, multiplier: scenario.multiplier * p.multiplier });
      case 'all': {
        let value: number | null | undefined;
        for (const sub of p.of) {
          const r = this.check(sub, scenario);
          if (value === undefined && r.value !== undefined) value = r.value;
          if (!r.ok) return { ok: false, value: r.value ?? value };
        }
        return { ok: true, value };
      }
      case 'any': {
        let value: number | null | undefined;
        for (const sub of p.of) {
          const r = this.check(sub, scenario);
          if (r.ok) return r;
          if (value === undefined) value = r.value;
        }
        return { ok: false, value };
      }
      case 'not': {
        const r = this.check(p.of, scenario);
        return { ok: !r.ok, value: r.value };
      }
    }
  }

  private reach(graph: ArchitectureGraph, from: TypeSet, to: TypeSet, flow?: FlowRef, blocked?: ReadonlySet<string>): boolean {
    const carrying = flow ? this.edgesCarrying(flow) : null;
    const adj = adjacency(graph, carrying ? (id) => carrying.has(id) : undefined);
    const fromIds = nodesOfType(graph, from).map((n) => n.id);
    const toIds = new Set(nodesOfType(graph, to).map((n) => n.id));
    return reaches(adj, fromIds, toIds, blocked);
  }
}

function tag(locale: Locale): string {
  return locale === 'en' ? 'en-US' : 'pt-BR';
}

export function formatMetric(metric: MetricKey, value: number | null, locale: Locale): string {
  if (value == null) return '—';
  const num = (v: number, digits = 0) => new Intl.NumberFormat(tag(locale), { maximumFractionDigits: digits }).format(v);
  switch (metric) {
    case 'utilization':
      return percentText(num(Math.round(value * 100)), locale);
    case 'availability':
      return percentText(num(value, 2), locale);
    case 'errorRate':
      return percentText(num(value * 100, 2), locale);
    case 'p99':
    case 'p99Read':
    case 'p99Write':
      return `${num(value)} ms`;
    case 'monthlyCost':
      return formatUsd(value, locale);
    case 'queueLagSec':
      return `${num(value, 1)} s`;
    case 'capacityFactor':
      return `${num(value, 1)}×`;
    case 'cacheHitRate':
      return percentText(num(value), locale);
    case 'duplicateWritePct':
      return percentText(num(value, 2), locale);
    case 'dropped':
      return `${num(value)}/s`;
  }
}

function fillLive(ctx: MissionContext, live: LiveReadout, value: number | null | undefined, locale: Locale): string {
  const headroom = ctx.scenario().headroom();
  const metricValue = live.metric ? ctx.metric(live.metric, live.on) : value ?? null;
  const vars: Record<string, string> = {
    value: live.metric ? formatMetric(live.metric, metricValue, locale) : value == null ? '—' : String(value),
    node: live.metric ? ctx.metricNode(live.metric, live.on) ?? '—' : '—',
    bottleneck: headroom?.bottleneckLabel ?? '—',
    maxRps: headroom ? new Intl.NumberFormat(tag(locale)).format(headroom.maxRps) : '—',
    missionRps: new Intl.NumberFormat(tag(locale)).format(ctx.mission.workload.totalRps),
  };
  return live.text[locale].replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}

/** A proof step runs the engine (capacity, p99, a disaster, a higher load) instead of reading the drawing's shape. */
export function isProofPredicate(p: Predicate): boolean {
  switch (p.kind) {
    case 'metric':
    case 'atLoad':
    case 'underDisaster':
      return true;
    case 'all':
    case 'any':
      return p.of.some(isProofPredicate);
    case 'not':
      return isProofPredicate(p.of);
    default:
      return false;
  }
}

const CACHE_SIZE = 16;
const cache = new Map<string, MissionEvaluation>();

function graphKey(graph: ArchitectureGraph): string {
  return JSON.stringify({ n: graph.nodes, e: graph.edges });
}

/**
 * Checks a mission's steps, objective and bonuses against a drawing at the mission load (the player's
 * own load settings are ignored). Pure; results are cached per mission, locale and graph.
 */
export function evaluateMission(mission: Mission, graph: ArchitectureGraph, locale: Locale = 'pt-BR'): MissionEvaluation {
  const normalized = normalizeGraph(graph);
  const key = `${mission.id}|${locale}|${graphKey(normalized)}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const ctx = new MissionContext(mission, normalized);
  const steps = mission.steps.map((step) => {
    const r = ctx.check(step.check);
    return { id: step.id, done: r.ok, live: fillLive(ctx, step.live, r.value, locale) };
  });
  const hasMobile = normalized.nodes.some((n) => n.type === 'client_mobile');
  const gauges = mission.objective.gauges.map((g) => {
    const value = ctx.metric(g.metric, g.on);
    const target = hasMobile && g.mobileTarget != null ? g.mobileTarget : g.target;
    return { metric: g.metric, value, target, ok: value != null && compare(value, g.cmp, target) };
  });
  const objectiveDone = ctx.check(mission.objective.check).ok && gauges.every((g) => g.ok);
  const result: MissionEvaluation = {
    objectiveDone,
    gauges,
    steps,
    currentStepId: steps.find((s) => !s.done)?.id ?? null,
    bonuses: mission.bonuses.map((b) => ({ id: b.id, done: ctx.check(b.check).ok })),
  };

  cache.set(key, result);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
  return result;
}

/** One predicate against a drawing at a mission load; handy for follow-up questions and tests. */
export function checkPredicate(workload: MissionWorkload, graph: ArchitectureGraph, predicate: Predicate, missionId?: string): PredicateResult {
  return new MissionContext({ workload, id: missionId }, normalizeGraph(graph)).check(predicate);
}
