import type { ComponentType } from '../schema/component-types';
import type {
  ArchitectureGraph,
  ComponentNode,
  PressureLevel,
  SimulationSettings,
} from '../schema/architecture-graph';
import {
  DEFAULT_RETRY_BUDGET_PCT,
  blindLoadBalancerTargets,
  hasAbsoluteWorkload,
  normalizeGraph,
  resolveIngressRps,
  withHitRate,
} from '../schema/normalize-graph';
import type { ChaosContext, ChaosEffects } from '../resilience/chaos-modifiers';
import type { resolveChaosEffects } from '../resilience/chaos-modifiers';
import { CELEBRITY_WINDOW_SECONDS } from '../resilience/celebrity-window';
import { profileOf, SECONDS_PER_MONTH } from './component-profiles';
import { unitMonthlyCostUsd } from './node-cost';
import { massOf, meanOf, mixture, percentileOf, type LatencyDistribution } from './latency-distribution';
import { applyGatewayBreakers } from './circuit-breaker';
import { sessionMisrouteErrors } from './game-server';
import type { duplicateWrites } from './idempotency';
import { attemptsPerRequest, createPathEvaluator, nodeOwnMeanMs, queueLagSecondsOf, RETRY_ATTEMPTS_TOLERANCE } from './request-paths';
import { consumerParallelism, forwardEdges, propagate, roleOf, waitsAtLimit, shedsExcessPerKey, type FlowContext, type FlowResult, type NodeFlow } from './traffic-flow';
import { engineReasonText, type EngineReason } from './engine-reasons';

export type { PressureLevel };
export type { ChaosContext };

export interface PathLatency {
  p50: number;
  p95: number;
  p99: number;
}

export interface NodeRuntime {
  utilization: number;
  servedRps: number;
  droppedRps: number;
  capacityRps: number;
  queueLagSeconds: number;
  /** Requests per second held in a waiting room (rate limiter in wait mode): neither served nor refused. */
  waitingRps?: number;
}

export interface SimulationEvaluation {
  nodes: Record<string, PressureLevel>;
  /** Queues under their own capacity whose lag grows because what they feed is over capacity or down: 'warn', not a bottleneck. */
  backingUp?: string[];
  /** Consumers a queue holds back (AD-147), and the stores that hold them back (AD-151): busy ('warn'), never refusing. */
  atPace?: string[];
  /** Consumer → the store it writes whose room holds it back (AD-151): more consumers would not drain faster. */
  pacedBy?: Record<string, string>;
  latencyMs: Record<string, number>;
  /** Why each piece is under pressure, in PT (mentor, judge, golden). */
  reasons: Record<string, string>;
  /** The same reasons as code + parameters; the client renders them in the player's language (AD-133). */
  reasonCodes: Record<string, EngineReason>;
  hotReadPath: boolean;
  ingressRps: number;
  errorRate: number;
  availability: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  runtime: Record<string, NodeRuntime>;
  readLatency: PathLatency;
  writeLatency: PathLatency;
  servedRps: number;
  monthlyCostUsd: number;
  /** Requests per second flowing through each connection. */
  edgeRps: Record<string, number>;
  /** Excess traffic answered 429 by per-key rate limiters; outside the availability SLI. */
  excessRejectedRps: number;
  /** Monthly cost of each node in USD (cents precision); sums to `monthlyCostUsd` up to rounding. */
  costByNode?: Record<string, number>;
  /** Messages per second bounded queues handed back to their producers as 429 (backpressure); outside the availability SLI. */
  backpressureRejectedRps: number;
  /** Percent of the reads answered with data older than the last write. Consistency: never part of availability. */
  staleReadPct: number;
  /** Percent of the writes landing on databases that repeat one already made (retry or redelivery without idempotency, AD-142). */
  duplicateWritePct?: number;
  /** Per node that writes a database: its repeated writes (percent, per second) and the gateways or queues repeating them. */
  duplicateWrites?: Record<string, { pct: number; rps: number; sources: string[] }>;
}


function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** Observability off the request path (AD-150): past capacity it samples or drops what it receives; nobody waits on it. */
function isObservability(node: ComponentNode): boolean {
  return node.type === 'monitoring' || node.type === 'logging';
}

function pressureOf(node: ComponentNode, flow: NodeFlow, legacy: boolean): PressureLevel {
  if (roleOf(node) === 'source') return 'ok';
  if (!legacy && isObservability(node)) return flow.utilization >= 0.7 ? 'warn' : 'ok';
  if (waitsAtLimit(node) !== null && flow.backlogGrowthRps > 0) return 'warn';
  if (flow.pacedByQueue) return 'warn';
  if (roleOf(node) === 'queue') {
    if (flow.backlogGrowthRps > 0 || flow.utilization >= 1) return 'hot';
    return flow.utilization >= 0.7 ? 'warn' : 'ok';
  }
  if (flow.utilization >= 1) return 'hot';
  if (flow.utilization >= 0.7) return 'warn';
  return 'ok';
}

function avgCacheHit(graph: ArchitectureGraph): number | null {
  const caches = graph.nodes.filter((n) => n.type === 'cache_redis' || n.type === 'cdn');
  if (caches.length === 0) return null;
  return caches.reduce((s, c) => s + (c.config?.kind === 'cache' || c.config?.kind === 'cdn' ? c.config.hitRate : 90), 0) / caches.length;
}

function reasonFor(ctx: FlowContext, node: ComponentNode, level: PressureLevel, flow: NodeFlow, cacheHit: number | null, legacy = false): EngineReason | undefined {
  if (level === 'ok') return undefined;
  const c = node.config;
  const isDb = node.type === 'sql_db' || node.type === 'nosql_db';
  const writeShare = flow.offered.w / Math.max(flow.offered.r + flow.offered.w, 1e-9);

  if (waitsAtLimit(node) !== null && flow.backlogGrowthRps > 0) {
    return { code: 'waiting-room' };
  }
  if (roleOf(node) === 'queue' && flow.backlogGrowthRps > 0) {
    return { code: 'queue-lag' };
  }
  if (isObservability(node) && level === 'warn') {
    return { code: 'observability-sampled' };
  }
  if (flow.pacedByQueue && roleOf(node) === 'store') {
    return { code: 'store-paced' };
  }
  if (flow.pacedBy) {
    return { code: 'consumer-waits-store' };
  }
  if (flow.pacedByQueue) {
    return consumerParallelism(ctx, node) < Math.max(1, node.replicas ?? 1) ? { code: 'consumer-partitions' } : { code: 'consumer-paced' };
  }
  if (isDb && cacheHit !== null && cacheHit < 70 && writeShare < 0.5) {
    return { code: 'db-cache-miss' };
  }
  if (c?.kind === 'sql_db' && level === 'hot' && writeShare >= 0.5) {
    return { code: 'sql-write-primary' };
  }
  if (c?.kind === 'sql_db' && (c.keySkew >= 40 || c.shardCount <= 1) && level === 'hot') {
    return { code: 'sql-shards' };
  }
  if (roleOf(node) === 'consumer' && level === 'hot' && consumerParallelism(ctx, node) < Math.max(1, node.replicas ?? 1)) {
    return { code: 'consumer-partitions' };
  }
  if ((c?.kind === 'mq' || c?.kind === 'kafka') && c.durability === 'memory') {
    return { code: 'queue-in-memory' };
  }
  if (c?.kind === 'rate_limiter' && level === 'hot') {
    return { code: 'rate-limit-below-traffic' };
  }
  if (c?.kind === 'worker' && !c.dlq && level === 'hot') {
    return { code: 'worker-no-dlq' };
  }
  if (c?.kind === 'cdn' && c.ttlSeconds < 300) {
    return { code: 'cdn-low-ttl' };
  }
  // AD-153: more replicas do nothing for serverless; the account's concurrency limit is what runs out
  if (node.type === 'serverless' && !legacy) {
    return { code: 'serverless-concurrency', pct: Math.round(flow.utilization * 100) };
  }
  // AD-165: what runs out on a game server is CPU per tick, not requests
  if (node.type === 'game_server') {
    return { code: 'game-tick-cpu', pct: Math.round(flow.utilization * 100) };
  }
  const reps = node.replicas ?? 1;
  if (reps <= 2 && flow.utilization >= 0.7) {
    return level === 'hot' ? { code: 'few-replicas-over', pct: Math.round(flow.utilization * 100) } : { code: 'few-replicas-high' };
  }
  if (level === 'hot') return { code: 'over-capacity', pct: Math.round(flow.utilization * 100) };
  return { code: 'near-capacity' };
}

/** Two independent ways an input fails on one node: 1 − (1 − a)(1 − b). */
function withMisroutes(chaos: Record<string, number>, misroutes: Record<string, number>): Record<string, number> {
  const out = { ...chaos };
  for (const [id, share] of Object.entries(misroutes)) out[id] = 1 - (1 - (out[id] ?? 0)) * (1 - share);
  return out;
}

function applyChaosToGraph(graph: ArchitectureGraph, effects: ChaosEffects): ArchitectureGraph {
  const normalized = normalizeGraph(graph);
  const sim = { ...(normalized.simulation as SimulationSettings) };
  if (effects.ingressMultiplier !== 1) {
    const m = effects.ingressMultiplier;
    const base = resolveIngressRps(normalized.simulation as SimulationSettings);
    if (sim.readRps != null && sim.readRps > 0) sim.readRps *= m;
    if (sim.writeRps != null && sim.writeRps > 0) sim.writeRps *= m;
    sim.rps = base * m;
    if (sim.concurrentUsers != null && sim.concurrentUsers > 0) sim.concurrentUsers *= m;
    if (effects.surgeIsExcess && m > 1) sim.excessShare = Math.min(0.99, ((sim.excessShare ?? 0) + (m - 1)) / m);
  }
  const nodes = normalized.nodes.map((node) => {
    if (effects.hitRateOverride != null && (node.config?.kind === 'cache' || node.config?.kind === 'cdn')) {
      return { ...node, config: withHitRate(node.config, effects.hitRateOverride) };
    }
    return { ...node };
  });
  return { nodes, edges: normalized.edges.map((e) => ({ ...e })), simulation: sim };
}

function namedFlowShares(sim: SimulationSettings): { share: number; readRatio: number; entry: ComponentType[] }[] {
  const flows = sim.flows ?? [];
  const sum = flows.reduce((s, f) => s + f.share, 0);
  return sum > 0 ? flows.map((f) => ({ share: f.share / sum, readRatio: f.readRatio, entry: f.entry })) : [];
}

function ingressSplit(sim: SimulationSettings): { r: number; w: number } {
  const total = resolveIngressRps(sim);
  const named = namedFlowShares(sim);
  if (named.length > 0) {
    const r = named.reduce((s, f) => s + total * f.share * (f.readRatio / 100), 0);
    return { r, w: total - r };
  }
  const read = sim.readRps ?? 0;
  const write = sim.writeRps ?? 0;
  if (read + write > 0 && Math.abs(read + write - total) <= total * 1e-6) return { r: read, w: write };
  const frac = sim.readRatio / 100;
  return { r: total * frac, w: total * (1 - frac) };
}

/** Plain iteration settles most drawings in one or two steps; past this the curve is too flat and a bracketed secant (Illinois) takes over. */
const RETRY_PLAIN_ITERATIONS = 3;
const RETRY_SECANT_ITERATIONS = 24;

/** Most attempts per request each retrying gateway may send: 1 + its retry budget. */
function retryCeilings(graph: ArchitectureGraph): Record<string, number> {
  const out: Record<string, number> = {};
  for (const node of graph.nodes) {
    const c = node.config;
    if (c?.kind === 'api_gateway' && c.retryMax > 0) out[node.id] = 1 + (c.retryBudgetPct ?? DEFAULT_RETRY_BUDGET_PCT) / 100;
  }
  return out;
}

/** Attempts per request each gateway would send given how often one attempt succeeds, held to its retry budget. */
function retryAttempts(ctx: FlowContext, flows: Record<string, NodeFlow>, paths: ReturnType<typeof createPathEvaluator>): Record<string, number> {
  const attempts: Record<string, number> = {};
  for (const node of ctx.nodes.values()) {
    const c = node.config;
    if (c?.kind !== 'api_gateway' || c.retryMax <= 0) continue;
    const flow = flows[node.id]!;
    const total = flow.served.r + flow.served.w;
    if (total <= 0) continue;
    const wanted =
      (flow.served.r * attemptsPerRequest(paths.attemptSuccess(node.id, 'read'), c.retryMax) +
        flow.served.w * attemptsPerRequest(paths.attemptSuccess(node.id, 'write'), c.retryMax)) /
      total;
    const budget = 1 + (c.retryBudgetPct ?? DEFAULT_RETRY_BUDGET_PCT) / 100;
    const value = Math.min(wanted, budget);
    if (value > 1 + RETRY_ATTEMPTS_TOLERANCE) attempts[node.id] = value;
  }
  return attempts;
}

/**
 * Copies of each write a retrying gateway sends (AD-142): the attempts its writes need at the chance one attempt
 * succeeds, held to the retry budget. Unlike `retryAttempts` there is no tolerance: 0.05 % of retried writes is
 * noise for capacity but a real double charge.
 */
function writeAttemptsOf(graph: ArchitectureGraph, paths: ReturnType<typeof createPathEvaluator>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const node of graph.nodes) {
    const c = node.config;
    if (c?.kind !== 'api_gateway' || c.retryMax <= 0) continue;
    const budget = 1 + (c.retryBudgetPct ?? DEFAULT_RETRY_BUDGET_PCT) / 100;
    out[node.id] = Math.min(budget, attemptsPerRequest(paths.attemptSuccess(node.id, 'write'), c.retryMax));
  }
  return out;
}

function amplificationOf(ctx: FlowContext, attempts: Record<string, number>): Record<string, number> {
  const amp: Record<string, number> = {};
  for (const [id, value] of Object.entries(attempts)) {
    for (const e of forwardEdges(ctx, id)) amp[e.to] = Math.max(amp[e.to] ?? 1, value);
  }
  return amp;
}

function settled(a: Record<string, number>, b: Record<string, number>): boolean {
  const ids = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const id of ids) {
    const x = a[id] ?? 1;
    const y = b[id] ?? 1;
    if (Math.abs(x - y) > RETRY_ATTEMPTS_TOLERANCE * Math.max(x, y)) return false;
  }
  return true;
}

/** Edge multipliers from the workload's fan-out rules (BALANCEAMENTO §10 item 12). */
export function fanOutFactors(graph: ArchitectureGraph): Record<string, number> {
  const rules = graph.simulation?.fanOut ?? [];
  if (rules.length === 0) return {};
  const typeOf = new Map(graph.nodes.map((n) => [n.id, n.type]));
  const factors: Record<string, number> = {};
  for (const e of graph.edges) {
    const rule = rules.find((r) => r.from === typeOf.get(e.from) && r.to === typeOf.get(e.to));
    if (!rule) continue;
    const target = graph.nodes.find((n) => n.id === e.to)?.config;
    factors[e.id] = target?.kind === 'ws' ? Math.min(rule.factor, Math.max(1, target.fanOutLimit)) : rule.factor;
  }
  return factors;
}

/**
 * celebrity_post: the post's messages land on the fan-out connections within the event window. A
 * read path marked `celebrity` keeps giant accounts out of fan-out, so the post adds nothing there.
 */
export function celebrityBurst(graph: ArchitectureGraph, edgeFactor: Record<string, number>, messages: number): Record<string, number> {
  if (graph.edges.some((e) => e.intent === 'celebrity')) return {};
  const queues = new Set(graph.nodes.filter((n) => roleOf(n) === 'queue').map((n) => n.id));
  const consumers = new Set(graph.nodes.filter((n) => roleOf(n) === 'consumer').map((n) => n.id));
  const ruled = Object.keys(edgeFactor);
  const targets = ruled.length > 0 ? ruled : graph.edges.filter((e) => queues.has(e.from) && consumers.has(e.to)).map((e) => e.id);
  if (targets.length === 0) return {};
  const perEdge = messages / CELEBRITY_WINDOW_SECONDS / targets.length;
  return Object.fromEntries(targets.map((id) => [id, perEdge]));
}

function monthlyCost(graph: ArchitectureGraph, flows: Record<string, NodeFlow>): { total: number; byNode: Record<string, number> } {
  let total = 0;
  const byNode: Record<string, number> = {};
  for (const node of graph.nodes) {
    const p = profileOf(node.type);
    const c = node.config;
    let units = Math.max(1, node.replicas ?? 1);
    if (c?.kind === 'sql_db') units *= Math.max(1, c.shardCount) * Math.max(1, c.replicationFactor);
    if (c?.kind === 'nosql_db' || c?.kind === 'search') units *= Math.max(1, c.shardCount);
    if (c?.kind === 'kafka') units *= Math.max(1, Math.ceil(c.replicationFactor));
    const f = flows[node.id]!;
    const requests = (f.served.r + f.served.w) * SECONDS_PER_MONTH;
    const unitUsd = unitMonthlyCostUsd(node);
    const cost = unitUsd * units + (requests / 1_000_000) * p.costPerMillionRequestsUsd;
    byNode[node.id] = Math.round(cost * 100) / 100;
    total += cost;
  }
  return { total: Math.round(total), byNode };
}

function staleReadPct(graph: ArchitectureGraph, flows: Record<string, NodeFlow>, rates: Record<string, number>, readsOffered: number): number {
  if (readsOffered <= 0) return 0;
  let stale = 0;
  for (const node of graph.nodes) {
    const rate = rates[node.id] ?? 0;
    if (rate > 0) stale += flows[node.id]!.served.r * Math.min(1, rate);
  }
  return Math.round(Math.min(1, stale / readsOffered) * 10_000) / 100;
}

function isResolvedEffects(chaos: ChaosContext | ChaosEffects): chaos is ChaosEffects {
  return 'capacityMultiplierByNode' in chaos;
}

function latencyOf(dist: LatencyDistribution): PathLatency {
  return {
    p50: round1(percentileOf(dist, 50)),
    p95: round1(percentileOf(dist, 95)),
    p99: round1(percentileOf(dist, 99)),
  };
}

/**
 * Parts of the engine the landing stage (AD-061) never uses, passed in so its entry chunk does not carry them:
 * resolving a chaos context (catalog of failures) and counting duplicate writes (AD-142).
 */
export interface EngineParts {
  resolveChaos?: typeof resolveChaosEffects;
  duplicateWrites?: typeof duplicateWrites;
}

/**
 * Core of the deterministic request-flow simulation (`evaluateSimulation` in `evaluate-simulation.ts` passes every
 * part): role-aware routing, cache-aside reads, queueing delay, load shedding, retries, path availability and cost.
 * Speed is visual-only and never read here. With only the parts given: without `resolveChaos` a chaos context (not yet resolved) is ignored, without
 * `duplicateWrites` the result has no `duplicateWritePct`. Same numbers otherwise. For the landing stage; use
 * `evaluateSimulation` everywhere else.
 */
export function evaluateSimulationWith(graph: ArchitectureGraph, chaos: ChaosContext | ChaosEffects | null | undefined, parts: EngineParts): SimulationEvaluation {
  const baseNormalized = normalizeGraph(graph);
  const resolved = chaos && baseNormalized.nodes.length > 0 ? (isResolvedEffects(chaos) ? chaos : parts.resolveChaos?.(baseNormalized, chaos)) : null;
  const effects = resolved ?? null;
  const normalized = applyGatewayBreakers(normalizeGraph(effects ? applyChaosToGraph(baseNormalized, effects) : baseNormalized));
  const sim = normalized.simulation as SimulationSettings;
  const ingress = ingressSplit(sim);
  const growth = hasAbsoluteWorkload(sim) && sim.growthFactor && sim.growthFactor > 1 ? sim.growthFactor : 1;
  const offered = { r: ingress.r * growth, w: ingress.w * growth };
  const capMult = effects?.capacityMultiplierByNode ?? {};

  const edgeFactor = fanOutFactors(normalized);
  const total = offered.r + offered.w;
  const flowOptions = {
    edgeFactor,
    excessShare: sim.excessShare ?? 0,
    sourceFlows: namedFlowShares(sim).map((f) => ({
      r: total * f.share * (f.readRatio / 100),
      w: total * f.share * (1 - f.readRatio / 100),
      entry: new Set(f.entry),
    })),
    connections: sim.concurrentUsers ?? 0,
    edgeExtra: effects?.fanOutBurstMessages ? celebrityBurst(normalized, edgeFactor, effects.fanOutBurstMessages) : {},
    boundedQueues: effects?.boundedQueues ?? false,
    queuesPush: sim.engineRules === 'v3',
    dnsCached: sim.engineRules !== 'v3',
    authChecks: sim.engineRules !== 'v3',
    legacyServerless: sim.engineRules === 'v3',
  };
  const noFailover = blindLoadBalancerTargets(normalized);
  const nodeErrors = withMisroutes(effects?.errorRateByNode ?? {}, sessionMisrouteErrors(normalized));
  const inputsFor = (flow: FlowResult, attempts: Record<string, number>) => ({
    ctx: flow.ctx,
    flows: flow.flows,
    sim,
    failoverEnabled: true,
    noFailover,
    serviceMultiplier: effects?.serviceMultiplierByNode ?? {},
    errorRate: nodeErrors,
    writeErrorRate: effects?.writeErrorRateByNode ?? {},
    extraRttMs: effects?.extraRttMs ?? 0,
    hopLossRate: effects?.hopLossRate ?? 0,
    edgeLoad: flow.edgeLoad,
    attempts,
    queuesPush: flowOptions.queuesPush,
    dnsCached: flowOptions.dnsCached,
    authChecks: flowOptions.authChecks,
    mobileRadio: sim.engineRules !== 'v3',
    waitingRoomWait: sim.engineRules !== 'v3',
    legacyServerless: flowOptions.legacyServerless,
  });
  const evaluatePaths = (flow: FlowResult, attempts: Record<string, number>) => {
    const evaluator = createPathEvaluator(inputsFor(flow, attempts));
    for (const id of flow.ctx.sources) {
      evaluator.path(id, 'read');
      evaluator.path(id, 'write');
    }
    return evaluator;
  };

  let attempts: Record<string, number> = {};
  let flow = propagate(normalized, offered, capMult, {}, flowOptions);
  let paths = evaluatePaths(flow, attempts);
  const retrying = normalized.nodes.some((n) => n.config?.kind === 'api_gateway' && n.config.retryMax > 0);
  const runWith = (next: Record<string, number>) => {
    attempts = next;
    flow = propagate(normalized, offered, capMult, amplificationOf(flow.ctx, attempts), flowOptions);
    paths = evaluatePaths(flow, attempts);
  };
  let converged = !retrying;
  for (let i = 0; retrying && i < RETRY_PLAIN_ITERATIONS; i++) {
    const next = retryAttempts(flow.ctx, flow.flows, paths);
    if (settled(attempts, next)) {
      converged = true;
      break;
    }
    runWith(next);
  }
  if (!converged) {
    const ceiling = retryCeilings(normalized);
    const ids = Object.keys(ceiling);
    const gap = (x: Record<string, number>, fx: Record<string, number>) => Object.fromEntries(ids.map((id) => [id, (fx[id] ?? 1) - (x[id] ?? 1)]));
    let lo = { ...attempts };
    let gLo = gap(lo, retryAttempts(flow.ctx, flow.flows, paths));
    const hi: Record<string, number> = { ...ceiling };
    runWith(hi);
    let gHi = gap(hi, retryAttempts(flow.ctx, flow.flows, paths));
    let side: Record<string, number> = {};
    for (let i = 0; i < RETRY_SECANT_ITERATIONS; i++) {
      const guess: Record<string, number> = {};
      for (const id of ids) {
        const l = lo[id] ?? 1;
        const h = hi[id]!;
        const gl = gLo[id]!;
        const gh = gHi[id]!;
        guess[id] = gl <= 0 ? l : gh >= 0 ? h : l + (gl * (h - l)) / (gl - gh);
      }
      runWith(guess);
      const g = gap(guess, retryAttempts(flow.ctx, flow.flows, paths));
      let done = true;
      const nextSide: Record<string, number> = {};
      for (const id of ids) {
        if (Math.abs(g[id]!) > RETRY_ATTEMPTS_TOLERANCE * guess[id]!) done = false;
        if (g[id]! > 0) {
          lo = { ...lo, [id]: guess[id]! };
          gLo = { ...gLo, [id]: g[id]! };
          nextSide[id] = 1;
          if (side[id] === 1) gHi = { ...gHi, [id]: gHi[id]! / 2 };
        } else {
          hi[id] = guess[id]!;
          gHi = { ...gHi, [id]: g[id]! };
          nextSide[id] = -1;
          if (side[id] === -1) gLo = { ...gLo, [id]: gLo[id]! / 2 };
        }
      }
      side = nextSide;
      if (done) break;
    }
  }
  const { ctx, flows, edgeRps } = flow;
  const inputs = inputsFor(flow, attempts);

  const cacheHit = avgCacheHit(normalized);
  const readFrac = (offered.r) / Math.max(offered.r + offered.w, 1e-9);
  const nodes: Record<string, PressureLevel> = {};
  const latencyMs: Record<string, number> = {};
  const reasons: Record<string, string> = {};
  const reasonCodes: Record<string, EngineReason> = {};
  const runtime: Record<string, NodeRuntime> = {};
  let hotReadPath = false;

  for (const node of normalized.nodes) {
    const flow = flows[node.id]!;
    const level = pressureOf(node, flow, sim.engineRules === 'v3');
    nodes[node.id] = level;
    const kind = flow.offered.w > flow.offered.r ? 'write' : 'read';
    latencyMs[node.id] = round1(nodeOwnMeanMs(inputs, node, kind));
    let reason = reasonFor(ctx, node, level, flow, cacheHit, sim.engineRules === 'v3');
    if (!reason && effects && level !== 'ok' && ((capMult[node.id] ?? 1) < 1 || effects.serviceMultiplierByNode[node.id])) {
      reason = { code: 'event', eventPt: effects.reasonPt, eventEn: effects.reasonEn };
    }
    if (effects && (capMult[node.id] ?? 1) <= 0 && roleOf(node) !== 'source') {
      nodes[node.id] = 'hot';
      reason = { code: 'event-down', eventPt: effects.reasonPt, eventEn: effects.reasonEn };
    }
    if (reason) {
      reasonCodes[node.id] = reason;
      reasons[node.id] = engineReasonText(reason, 'pt-BR');
    }
    runtime[node.id] = {
      utilization: round1(flow.utilization * 100) / 100,
      servedRps: Math.round(waitsAtLimit(node) !== null && flow.drainRps !== undefined ? flow.drainRps : flow.served.r + flow.served.w),
      droppedRps: Math.round(flow.droppedRps),
      capacityRps: Number.isFinite(flow.capacityRps) ? Math.round(flow.capacityRps) : -1,
      queueLagSeconds: round1(queueLagSecondsOf(flow)),
      ...(waitsAtLimit(node) !== null && flow.backlogGrowthRps > 0 ? { waitingRps: Math.round(flow.backlogGrowthRps) } : {}),
    };
    if (
      level === 'hot' &&
      readFrac >= 0.7 &&
      ['cache_redis', 'sql_db', 'app_server', 'cdn'].includes(node.type)
    ) {
      hotReadPath = true;
    }
  }

  const backingUp: string[] = [];
  const level = { ...nodes };
  for (const node of normalized.nodes) {
    const flow = flows[node.id]!;
    if (waitsAtLimit(node) !== null && flow.backlogGrowthRps > 0) {
      backingUp.push(node.id);
      continue;
    }
    if (roleOf(node) !== 'queue' || flow.backlogGrowthRps <= 0 || flow.utilization >= 1 || level[node.id] !== 'hot') continue;
    if ((capMult[node.id] ?? 1) <= 0) continue;
    const fed = (ctx.out.get(node.id) ?? []).map((e) => e.to);
    if (!fed.some((id) => level[id] === 'hot' || flows[id]!.pacedByQueue)) continue;
    nodes[node.id] = 'warn';
    backingUp.push(node.id);
  }

  const sources = ctx.sources;
  const readDist = mixture(sources.map((id) => ({ weight: 1 / sources.length, dist: paths.path(id, 'read') })));
  const writeDist = mixture(sources.map((id) => ({ weight: 1 / sources.length, dist: paths.path(id, 'write') })));
  const combined = mixture([
    { weight: readFrac, dist: readDist },
    { weight: 1 - readFrac, dist: writeDist },
  ]);

  const success = normalized.nodes.length === 0 ? 1 : readFrac * massOf(readDist) + (1 - readFrac) * massOf(writeDist);
  const errorRate = 1 - success;
  const availability = success * 100;

  const cost = monthlyCost(normalized, flows);
  const duplicates = parts.duplicateWrites?.(ctx, flow.edgeLoad, writeAttemptsOf(normalized, paths), effects?.errorRateByNode ?? {});
  const servedAtSources = sources.reduce((s, id) => s + flows[id]!.served.r + flows[id]!.served.w, 0);

  const atPace = normalized.nodes.filter((n) => flows[n.id]!.pacedByQueue && nodes[n.id] === 'warn').map((n) => n.id);
  const pacedBy = Object.fromEntries(normalized.nodes.flatMap((n) => (flows[n.id]!.pacedBy && nodes[n.id] === 'warn' ? [[n.id, flows[n.id]!.pacedBy!]] : [])));

  return {
    nodes,
    backingUp,
    ...(atPace.length > 0 ? { atPace } : {}),
    ...(Object.keys(pacedBy).length > 0 ? { pacedBy } : {}),
    latencyMs,
    reasons,
    reasonCodes,
    hotReadPath,
    ingressRps: Math.round(offered.r + offered.w),
    errorRate: clamp(errorRate, 0, 1),
    availability: clamp(Math.round(availability * 1000) / 1000, 0, 100),
    avgLatencyMs: round1(meanOf(combined)),
    p95LatencyMs: round1(percentileOf(combined, 95)),
    p99LatencyMs: round1(percentileOf(combined, 99)),
    runtime,
    readLatency: latencyOf(readDist),
    writeLatency: latencyOf(writeDist),
    servedRps: Math.round(servedAtSources * Math.max(0, success)),
    monthlyCostUsd: cost.total,
    edgeRps: Object.fromEntries(Object.entries(edgeRps).map(([id, rps]) => [id, Math.round(rps)])),
    excessRejectedRps: Math.round(
      normalized.nodes.reduce((sum, n) => sum + (shedsExcessPerKey(n) ? flows[n.id]!.excessOffered - flows[n.id]!.excessServed : 0), 0),
    ),
    costByNode: cost.byNode,
    backpressureRejectedRps: Math.round(normalized.nodes.reduce((sum, n) => sum + (flows[n.id]!.rejectedRps ?? 0), 0)),
    staleReadPct: staleReadPct(normalized, flows, effects?.staleReadRateByNode ?? {}, offered.r),
    ...(duplicates ? { duplicateWritePct: duplicates.pct, duplicateWrites: duplicates.byWriter } : {}),
  };
}

