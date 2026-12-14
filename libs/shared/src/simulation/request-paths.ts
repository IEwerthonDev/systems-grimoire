import type { ConnectionEdge, ComponentNode, SimulationSettings } from '../schema/architecture-graph';
import {
  CDN_EDGE_RTT_MS,
  CLIENT_TIMEOUT_MS,
  DEFAULT_CLIENT_RTT_MS,
  gameTickWaitMs,
  INTRA_DC_HOP_MS,
  MOBILE_RADIO_RTT_MS,
  NOSQL_REPLICATION_FACTOR,
  profileOf,
  REDUNDANCY_CEILING,
} from './component-profiles';
import {
  massOf,
  meanOf,
  mixture,
  point,
  scale,
  sequence,
  truncateAt,
  type LatencyDistribution,
} from './latency-distribution';
import { serversOf } from './node-capacity';
import { meanWaitMs, nodeTimeDistribution, redundantAvailability } from './queueing';
import {
  asideCache,
  cacheFronting,
  dnsLookupShare,
  forwardEdges,
  isAuthLookup,
  lookupShare,
  sideAuthShare,
  fronts,
  hasOtherWriteOut,
  hitRateOf,
  isCounterStore,
  isIdempotentWriter,
  legitServedFraction,
  roleOf,
  waitsAtLimit,
  writeThroughStores,
  type FlowContext,
  type NodeFlow,
  type Rw,
} from './traffic-flow';

export type OpKind = 'read' | 'write';

export interface PathInputs {
  ctx: FlowContext;
  flows: Record<string, NodeFlow>;
  sim: SimulationSettings;
  failoverEnabled: boolean;
  /** Nodes behind a Load Balancer without health check: their copies do not fail over (AD-149). */
  noFailover?: ReadonlySet<string>;
  serviceMultiplier: Record<string, number>;
  errorRate: Record<string, number>;
  /** Fraction of writes failing at a node (reads untouched). */
  writeErrorRate?: Record<string, number>;
  extraRttMs: number;
  hopLossRate: number;
  /** Reads/writes per connection; weights the client's routes when named flows split the ingress. */
  edgeLoad?: Record<string, Rw>;
  /** Attempts per request each gateway actually sent downstream in the flow (1 = no retries). */
  attempts?: Record<string, number>;
  /** Only the steady-state availability of each node counts (no load shedding, errors, losses, timeouts or retries). */
  steadyOnly?: boolean;
  /** Ruleset v3 of the Ultimato (AD-083): a read that reaches a queue is answered there, as before AD-147. */
  queuesPush?: boolean;
  /** Clients cache DNS answers (AD-152): only the lookups pay the DNS time. Off in ruleset v3. */
  dnsCached?: boolean;
  /** Ruleset v3 of the Ultimato: serverless replicas still count as copies (before AD-153). */
  legacyServerless?: boolean;
  /** JWT is checked locally (AD-155): only login and refresh pay the Auth Service. Off in ruleset v3. */
  authChecks?: boolean;
  /** A Mobile App pays the radio leg on top of the client RTT (AD-157). Off in ruleset v3. */
  mobileRadio?: boolean;
  /** Waiting in a waiting room's line (AD-146) is latency for whoever goes through it (AD-161). Off in ruleset v3. */
  waitingRoomWait?: boolean;
}

/** Window over which a growing backlog is measured (the lag shown on the queue after one minute). */
export const BACKLOG_WINDOW_SECONDS = 60;

/** Seconds a message waits behind the backlog a queue built up over the window: backlog ÷ drain rate. */
export function queueLagSecondsOf(flow: NodeFlow): number {
  const drain = Math.max(1, flow.drainRps ?? flow.served.r + flow.served.w - flow.backlogGrowthRps);
  return (flow.backlogGrowthRps * BACKLOG_WINDOW_SECONDS) / drain;
}

/** Extra attempts per request too few to be worth another pass of the flow (0.1 % of the traffic). */
export const RETRY_ATTEMPTS_TOLERANCE = 1e-3;

/** Attempts per request when each one succeeds with probability `s` and up to `retries` retries follow a failure. */
export function attemptsPerRequest(s: number, retries: number): number {
  if (retries <= 0 || s >= 1) return 1;
  if (s <= 0) return retries + 1;
  return (1 - Math.pow(1 - s, retries + 1)) / s;
}

const TCP_MIN_RTO_MS = 200;

export function nodeServiceMs(node: ComponentNode, kind: OpKind): number {
  const profile = profileOf(node.type);
  let ms = kind === 'read' ? profile.readServiceMs : profile.writeServiceMs;
  const c = node.config;
  if (c?.kind === 'sql_db' && kind === 'write' && c.consistency === 'strong' && c.replicationFactor > 1) {
    ms += 1.5;
  }
  if (c?.kind === 'nosql_db') {
    ms += c.consistency === 'all' ? 3 : c.consistency === 'quorum' ? 1 : 0;
  }
  if (c?.kind === 'object_storage' && c.storageClass === 'cold' && kind === 'read') {
    ms += 120;
  }
  if (c?.kind === 'outbox' && c.mode === 'polling') {
    ms = Math.max(ms, c.pollIntervalMs / 2);
  }
  if (c?.kind === 'game_server') ms = gameTickWaitMs(c.tickRate);
  return ms;
}

/** Share of a lone primary's downtime left when a replica takes over on its own (minutes of failover, not hours of repair). */
export const PRIMARY_FAILOVER_DOWNTIME_SHARE = 0.1;

/**
 * Steady-state availability of a node from its redundancy (MTBF/MTTR, not disasters): one instance
 * falls in deploys and host failures; copies behind a health check hold, up to the zone ceiling.
 */
export function nodeAvailability(node: ComponentNode, kind: OpKind, failover: boolean): number {
  const a = profileOf(node.type).instanceAvailability;
  const c = node.config;
  if (c?.kind === 'sql_db') {
    if (kind === 'write') {
      return c.replicationFactor > 1 && failover ? Math.min(REDUNDANCY_CEILING, 1 - (1 - a) * PRIMARY_FAILOVER_DOWNTIME_SHARE) : a;
    }
    return redundantAvailability(a, Math.max(1, c.replicationFactor) * Math.max(1, node.replicas ?? 1), failover, REDUNDANCY_CEILING);
  }
  if (c?.kind === 'nosql_db') {
    if (c.consistency === 'all') return Math.pow(a, NOSQL_REPLICATION_FACTOR);
    if (c.consistency === 'quorum') return Math.min(REDUNDANCY_CEILING, 3 * a * a - 2 * a * a * a);
    return redundantAvailability(a, NOSQL_REPLICATION_FACTOR, true, REDUNDANCY_CEILING);
  }
  if (c?.kind === 'kafka') {
    return redundantAvailability(a, Math.max(node.replicas ?? 1, Math.ceil(c.replicationFactor)), true, REDUNDANCY_CEILING);
  }
  return redundantAvailability(a, Math.max(1, node.replicas ?? 1), failover, REDUNDANCY_CEILING);
}

/** The platform runs a serverless function over its own zones (AD-153): replicas the player sets add nothing. */
function availabilityNode(inputs: PathInputs, node: ComponentNode): ComponentNode {
  return node.type === 'serverless' && !inputs.legacyServerless ? { ...node, replicas: 1 } : node;
}

function failoverAt(inputs: PathInputs, node: ComponentNode): boolean {
  return inputs.failoverEnabled && !inputs.noFailover?.has(node.id);
}

function effectiveServiceMs(inputs: PathInputs, node: ComponentNode, kind: OpKind): number {
  return nodeServiceMs(node, kind) * (inputs.serviceMultiplier[node.id] ?? 1);
}

function queueWaitMs(node: ComponentNode, flow: NodeFlow, serviceMs: number): number {
  if (roleOf(node) === 'queue') return 0;
  return meanWaitMs(serviceMs, flow.utilization, serversOf(flow.capacityRps, serviceMs));
}

export function nodeOwnMeanMs(inputs: PathInputs, node: ComponentNode, kind: OpKind): number {
  const flow = inputs.flows[node.id]!;
  const service = effectiveServiceMs(inputs, node, kind);
  return service + queueWaitMs(node, flow, service);
}

/** `withServed` false leaves out the share the node failed to serve, for a caller that applies it to the whole path. */
function ownDistribution(inputs: PathInputs, node: ComponentNode, kind: OpKind, withServed = true): LatencyDistribution {
  if (roleOf(node) === 'source') return point(0);
  const flow = inputs.flows[node.id]!;
  const service = effectiveServiceMs(inputs, node, kind);
  const own = nodeTimeDistribution(service, queueWaitMs(node, flow, service));
  const lookups = dnsLookupShare(node, inputs.dnsCached === true);
  const dist = lookups < 1 ? mixture([{ weight: 1 - lookups, dist: point(0) }, { weight: lookups, dist: own }]) : own;
  if (inputs.steadyOnly) return scale(dist, nodeAvailability(availabilityNode(inputs, node), kind, failoverAt(inputs, node)));
  const servedFrac = roleOf(node) === 'queue' || !withServed ? 1 : legitServedFraction(flow);
  const writeFailing = kind === 'write' ? Math.min(1, inputs.writeErrorRate?.[node.id] ?? 0) : 0;
  const failing = (1 - Math.min(1, inputs.errorRate[node.id] ?? 0)) * (1 - writeFailing);
  return scale(dist, nodeAvailability(availabilityNode(inputs, node), kind, failoverAt(inputs, node)) * servedFrac * failing);
}

function transferMs(sim: SimulationSettings): number {
  const kb = sim.avgResponseKb ?? 0;
  const mbps = sim.bandwidthMbps ?? 0;
  return kb > 0 && mbps > 0 ? (kb * 8) / mbps : 0;
}

function hopMs(inputs: PathInputs, from: ComponentNode, to: ComponentNode): number {
  const rtt = (inputs.sim.networkLatencyMs ?? DEFAULT_CLIENT_RTT_MS) + inputs.extraRttMs;
  if (roleOf(from) === 'source') {
    const radio = from.type === 'client_mobile' && inputs.mobileRadio ? MOBILE_RADIO_RTT_MS : 0;
    return (to.type === 'cdn' ? Math.min(rtt, CDN_EDGE_RTT_MS) : rtt) + radio + transferMs(inputs.sim);
  }
  if (from.type === 'cdn') return rtt;
  // AD-152: the DNS only hands out the address; the client then talks to the next piece over the RTT it already paid
  if (from.type === 'dns' && inputs.dnsCached) return 0;
  return INTRA_DC_HOP_MS;
}

function hopDistribution(inputs: PathInputs, from: ComponentNode, to: ComponentNode): LatencyDistribution {
  const ms = hopMs(inputs, from, to);
  const loss = inputs.steadyOnly ? 0 : inputs.hopLossRate;
  if (loss <= 0) return point(ms);
  const rto = Math.max(TCP_MIN_RTO_MS, ms * 2);
  return [
    { p: 1 - loss, ms },
    { p: loss * (1 - loss), ms: ms + rto },
    { p: loss * loss, ms: ms + rto * 3 },
  ];
}

/**
 * Retries can only turn into successes the attempts that were really sent: mass ≤ per-attempt success ×
 * attempts per request. Below a saturated node that product is capacity ÷ offered, so goodput never
 * passes capacity.
 */
function withRetries(dist: LatencyDistribution, retries: number, timeoutMs: number, attempts: number): LatencyDistribution {
  const ok = massOf(dist);
  if (retries <= 0 || ok <= 0 || ok >= 1) return dist;
  const out: LatencyDistribution = [...dist];
  const retried: LatencyDistribution = [];
  let failed = 1 - ok;
  let penalty = timeoutMs > 0 ? Math.min(timeoutMs, meanOf(dist) * 2) : meanOf(dist) * 2;
  for (let attempt = 1; attempt <= retries; attempt++) {
    for (const b of dist) retried.push({ p: failed * b.p, ms: b.ms + penalty });
    failed *= 1 - ok;
    penalty += meanOf(dist);
  }
  const extra = massOf(retried);
  const allowed = Math.max(0, Math.min(extra, ok * Math.max(1, attempts) - ok));
  if (extra <= 0 || allowed <= 0) return out;
  const k = allowed / extra;
  for (const b of retried) out.push({ p: b.p * k, ms: b.ms });
  return out;
}

/**
 * A retry lands again on whatever is down for minutes or hours (deploy, dead host, lone primary): it only
 * brings back transient failures. `steadyUp` is the steady-state share of the path below.
 */
function retryTransient(dist: LatencyDistribution, steadyUp: number, retries: number, timeoutMs: number, attempts: number): LatencyDistribution {
  if (retries <= 0 || steadyUp <= 0) return dist;
  const up = Math.min(1, steadyUp);
  return scale(withRetries(scale(dist, 1 / up), retries, timeoutMs, attempts), up);
}

/**
 * Cache-aside read: a cache that answers serves hits and passes misses to the store; a cache that
 * is down, failing or unavailable is a miss, never an error (BALANCEAMENTO §10 item 9).
 * `cacheDist` carries mass `answers` (the chance the cache responds).
 */
function cacheOrStore(cacheDist: LatencyDistribution, answers: number, hitRate: number, storeRead: LatencyDistribution): LatencyDistribution {
  const a = Math.min(1, Math.max(0, answers));
  const unit = a > 0 ? scale(cacheDist, 1 / massOf(cacheDist)) : [];
  return mixture([
    { weight: a * hitRate, dist: unit },
    { weight: a * (1 - hitRate), dist: sequence(unit, storeRead) },
    { weight: 1 - a, dist: storeRead },
  ]);
}

/** A step whose failure the request survives (cache invalidation on write): it only adds time when it answers. */
function bestEffort(step: LatencyDistribution): LatencyDistribution {
  const a = Math.min(1, massOf(step));
  if (a <= 0) return point(0);
  return mixture([
    { weight: 1, dist: step },
    { weight: 1 - a, dist: point(0) },
  ]);
}

export function createPathEvaluator(inputs: PathInputs) {
  const memo = new Map<string, LatencyDistribution>();
  const attemptSuccess = new Map<string, number>();
  const { ctx } = inputs;
  const nodeOf = (id: string) => ctx.nodes.get(id)!;

  const via = (from: ComponentNode, edge: ConnectionEdge, kind: OpKind): LatencyDistribution =>
    sequence(hopDistribution(inputs, from, nodeOf(edge.to)), path(nodeOf(edge.to), kind));

  /**
   * AD-155: an Auth Service called on the side is only called for its share (login and refresh with JWT, every
   * request with a session on the server); the rest skip it, hop included, and do not fail when it is down.
   */
  const viaOrCheck = (from: ComponentNode, edge: ConnectionEdge, kind: OpKind): LatencyDistribution => {
    const share = sideAuthShare(ctx, nodeOf(edge.to), inputs.authChecks === true);
    if (share === null) return via(from, edge, kind);
    const call = via(from, edge, 'read');
    return share < 1 ? mixture([{ weight: 1 - share, dist: point(0) }, { weight: share, dist: call }]) : call;
  };

  const syncEdges = (id: string) => forwardEdges(ctx, id).filter((e) => roleOf(nodeOf(e.to)) !== 'sink');

  let steady: ReturnType<typeof createPathEvaluator> | null = null;
  /** Chance the path below a gateway is up in steady state: what a retry can never bring back. */
  const steadyBelow = (gateway: ComponentNode, kind: OpKind): number => {
    steady ??= createPathEvaluator({ ...inputs, steadyOnly: true });
    const own = nodeAvailability(gateway, kind, failoverAt(inputs, gateway));
    return own > 0 ? Math.min(1, massOf(steady.path(gateway.id, kind)) / own) : 0;
  };

  const routed = (from: ComponentNode, edges: ConnectionEdge[], kind: OpKind): LatencyDistribution => {
    if (edges.length === 0) return point(0);
    return mixture(edges.map((e) => ({ weight: 1 / edges.length, dist: via(from, e, kind) })));
  };

  const routedByLoad = (from: ComponentNode, edges: ConnectionEdge[], kind: OpKind): LatencyDistribution => {
    const load = inputs.edgeLoad;
    const weights = edges.map((e) => (load ? (kind === 'read' ? load[e.id]?.r : load[e.id]?.w) ?? 0 : 0));
    const sum = weights.reduce((a, b) => a + b, 0);
    if (sum <= 0) return routed(from, edges, kind);
    return mixture(edges.flatMap((e, i) => (weights[i]! > 0 ? [{ weight: weights[i]! / sum, dist: via(from, e, kind) }] : [])));
  };

  /** A rate limiter increments its shared counter on every request; a counter that fails lets the request through. */
  const distributorPath = (node: ComponentNode, kind: OpKind, own: LatencyDistribution): LatencyDistribution => {
    const edges = syncEdges(node.id);
    const counters = node.type === 'rate_limiter' ? edges.filter((e) => isCounterStore(ctx, e.to)) : [];
    let dist = own;
    for (const e of counters) dist = sequence(dist, bestEffort(via(node, e, 'write')));
    const others = edges.filter((e) => !counters.includes(e));
    const checks = others.filter((e) => sideAuthShare(ctx, nodeOf(e.to), inputs.authChecks === true) !== null);
    const forward = checks.length < others.length ? others.filter((e) => !checks.includes(e)) : others;
    if (forward !== others) for (const e of checks) dist = sequence(dist, viaOrCheck(node, e, kind));
    let below = routed(node, forward, kind);
    const cfg = node.config;
    if (cfg?.kind === 'api_gateway' && !inputs.steadyOnly) {
      if (cfg.timeoutMs > 0) below = truncateAt(below, cfg.timeoutMs);
      attemptSuccess.set(`${node.id}:${kind}`, Math.min(1, massOf(below)));
      const budget = 1 + (cfg.retryBudgetPct ?? 0) / 100;
      const sent = Math.min(budget, (inputs.attempts?.[node.id] ?? 1) + RETRY_ATTEMPTS_TOLERANCE);
      below = retryTransient(below, steadyBelow(node, kind), cfg.retryMax, cfg.timeoutMs, sent);
    }
    return sequence(dist, below);
  };

  function computePath(node: ComponentNode, kind: OpKind, own: LatencyDistribution, only?: (e: ConnectionEdge) => boolean): LatencyDistribution {
    const edges = only ? syncEdges(node.id).filter(only) : syncEdges(node.id);
    const isStoreType = (n: ComponentNode) => n.type === 'sql_db' || n.type === 'nosql_db';
    const stores = edges.filter((e) => isStoreType(nodeOf(e.to)));
    const accepts = (e: ConnectionEdge, k: OpKind) => {
      const c = nodeOf(e.to).config;
      if (c?.kind !== 'sql_db' && c?.kind !== 'nosql_db') return true;
      return k === 'read' ? c.accessPattern !== 'write' : c.accessPattern !== 'read' && c.topologyRole !== 'replica';
    };
    let dist = own;

    if (kind === 'read') {
      const aside = asideCache(ctx, node.id);
      const cache = aside && edges.some((e) => e.to === aside.id) ? aside : undefined;
      const fronted = cacheFronting(ctx, node.id);
      const readers = stores.filter((e) => accepts(e, 'read') && !fronted.has(e.to));
      const storeRead = readers.length > 0 ? routed(node, readers, 'read') : null;
      const seriesEdge = edges.find((e) => nodeOf(e.to).type === 'cache_redis' && ctx.down.has(e.to) && fronts(ctx, e.to));
      if (cache) {
        const cacheEdge = edges.find((e) => e.to === cache.id)!;
        if (storeRead && !fronts(ctx, cache.id)) {
          const answered = path(cache, 'read');
          dist = sequence(dist, cacheOrStore(sequence(hopDistribution(inputs, node, cache), answered), massOf(answered), hitRateOf(cache), storeRead));
        } else {
          dist = sequence(dist, via(node, cacheEdge, 'read'));
        }
      } else if (seriesEdge) {
        dist = sequence(dist, via(node, seriesEdge, 'read'));
        if (storeRead) dist = sequence(dist, storeRead);
      } else if (storeRead) {
        dist = sequence(dist, storeRead);
      }
    } else {
      const writers = stores.filter((e) => accepts(e, 'write'));
      // AD-130: a write whose only stores are read-only replicas has nowhere to land — it fails, unless
      // the node hands it to something else (a queue, a write-through cache, another service).
      // AD-142: an idempotent service reads the request's key in the store before writing.
      if (writers.length > 0 && isIdempotentWriter(node)) dist = sequence(dist, routed(node, writers, 'read'));
      if (writers.length > 0) dist = sequence(dist, routed(node, writers, 'write'));
      else if (stores.length > 0 && !hasOtherWriteOut(ctx, edges.filter((e) => !stores.includes(e)))) return [];
    }

    for (const e of edges) {
      if (stores.includes(e)) continue;
      const t = nodeOf(e.to);
      if (t.type === 'cache_redis') {
        if (kind === 'write' && writeThroughStores(ctx, t.id).size > 0) dist = sequence(dist, via(node, e, 'write'));
        else if (kind === 'write' && !ctx.down.has(t.id)) dist = sequence(dist, bestEffort(via(node, e, 'write')));
        continue;
      }
      const role = roleOf(t);
      if (role === 'queue') {
        if (kind === 'write') dist = sequence(dist, via(node, e, 'write'));
        continue;
      }
      if (t.type === 'search_engine' && kind === 'write') continue;
      if (t.type === 'cdn') continue;
      if (role === 'consumer') continue;
      dist = sequence(dist, viaOrCheck(node, e, kind));
    }
    return dist;
  }

  /**
   * AD-155: the Auth's own lookups (user database, session store) are reads made only by the share that calls it;
   * drawn in series, every request then goes on to the services behind it.
   */
  function authPath(node: ComponentNode, kind: OpKind): LatencyDistribution {
    const lookup = (e: ConnectionEdge) => isAuthLookup(ctx, e);
    const share = lookupShare(ctx, node, inputs);
    const check = computePath(node, 'read', ownDistribution(inputs, node, 'read', share >= 1), lookup);
    let dist = share < 1 ? mixture([{ weight: 1 - share, dist: point(0) }, { weight: share, dist: check }]) : check;
    if (share < 1 && !inputs.steadyOnly) dist = scale(dist, legitServedFraction(inputs.flows[node.id]!));
    return sequence(dist, computePath(node, kind, point(0), (e) => !lookup(e)));
  }

  function path(node: ComponentNode, kind: OpKind): LatencyDistribution {
    const key = `${node.id}:${kind}`;
    const cached = memo.get(key);
    if (cached) return cached;
    memo.set(key, point(0));

    const own = ownDistribution(inputs, node, kind);
    let dist: LatencyDistribution;
    switch (roleOf(node)) {
      case 'source': {
        // AD-130: a client with no connection reaches nobody; its requests fail instead of answering in 0 ms.
        const out = syncEdges(node.id);
        dist = out.length === 0 && ctx.nodes.size > 1 ? [] : sequence(own, routedByLoad(node, out, kind));
        break;
      }
      case 'distributor':
        dist = distributorPath(node, kind, own);
        break;
      case 'edge_cache': {
        const origin = routed(node, syncEdges(node.id), kind);
        if (kind === 'write') {
          dist = sequence(own, origin);
        } else {
          const h = hitRateOf(node);
          dist = mixture([
            { weight: h, dist: own },
            { weight: 1 - h, dist: sequence(own, origin) },
          ]);
        }
        break;
      }
      case 'cache': {
        const stores = syncEdges(node.id).filter((e) => roleOf(nodeOf(e.to)) === 'store');
        const through = kind === 'write' ? stores.filter((e) => writeThroughStores(ctx, node.id).has(e.to)) : [];
        if (kind === 'read' && stores.length > 0) {
          const answers = ctx.down.has(node.id) ? 0 : massOf(own);
          dist = cacheOrStore(own, answers, hitRateOf(node), routed(node, stores, 'read'));
        } else if (through.length > 0) {
          const answers = ctx.down.has(node.id) ? 0 : massOf(own);
          dist = cacheOrStore(own, answers, 0, routed(node, through, 'write'));
        } else {
          dist = own;
        }
        break;
      }
      case 'compute':
        dist = inputs.authChecks && node.type === 'auth_service' ? authPath(node, kind) : computePath(node, kind, own);
        break;
      case 'queue': {
        // AD-147: a read that goes into a queue waits for an answer: behind the backlog, then the consumer's work.
        const consumers = syncEdges(node.id);
        dist =
          kind === 'read' && !inputs.queuesPush && consumers.length > 0
            ? sequence(sequence(own, point(queueLagSecondsOf(inputs.flows[node.id]!) * 1000)), routed(node, consumers, 'read'))
            : own;
        break;
      }
      case 'consumer': {
        const data = syncEdges(node.id).filter((e) => roleOf(nodeOf(e.to)) === 'store' || roleOf(nodeOf(e.to)) === 'cache');
        dist = kind === 'read' && !inputs.queuesPush && data.length > 0 ? sequence(own, routed(node, data, 'read')) : own;
        break;
      }
      default:
        dist = own;
    }

    // AD-161: everyone who enters a waiting room with a line waits behind it (FIFO) before going on.
    if (inputs.waitingRoomWait && waitsAtLimit(node) !== null) {
      const flow = inputs.flows[node.id]!;
      if (flow.backlogGrowthRps > 0) dist = sequence(point(queueLagSecondsOf(flow) * 1000), dist);
    }

    if (roleOf(node) === 'source') {
      dist = truncateAt(dist, CLIENT_TIMEOUT_MS);
    }
    memo.set(key, dist);
    return dist;
  }

  return {
    path: (id: string, kind: OpKind) => path(nodeOf(id), kind),
    /** Chance one attempt below the gateway succeeds, once its paths were evaluated. */
    attemptSuccess: (gatewayId: string, kind: OpKind) => attemptSuccess.get(`${gatewayId}:${kind}`) ?? 1,
  };
}
