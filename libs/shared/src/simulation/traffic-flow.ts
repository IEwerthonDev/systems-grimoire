import type { ConnectionEdge, ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { DEFAULT_WS_CONNECTIONS_PER_REPLICA } from '../schema/normalize-graph';
import { DNS_LOOKUP_SHARE, gamePlayersPerReplica, jwtAuthShare, OUTBOX_WRITE_EXTRA, profileOf, type FlowRole } from './component-profiles';
import { blendedCapacity, capacityOf } from './node-capacity';

export interface Rw {
  r: number;
  w: number;
}

export interface NodeFlow {
  offered: Rw;
  served: Rw;
  capacityRps: number;
  utilization: number;
  droppedRps: number;
  /** Messages per second the consumers cannot keep up with (queues only). */
  backlogGrowthRps: number;
  /** Part of `offered` that is excess traffic (abusive keys), outside the availability SLI. */
  excessOffered: number;
  /** Part of `served` that is excess traffic. */
  excessServed: number;
  /** Messages per second the consumers take off the queue (queues only, in queue messages). */
  drainRps?: number;
  /** Messages per second a bounded queue hands back to the producer as 429 (backpressure). */
  rejectedRps?: number;
  /**
   * A queue held back what this node could not take (AD-147): it pulls at its full pace and the rest waits in the
   * queue as lag. Busy, not refusing.
   */
  pacedByQueue?: boolean;
  /** The store whose room held this consumer back (AD-151): it writes there, so it only takes what the store can take. */
  pacedBy?: string;
}

/** Share of the legitimate traffic a node served (excess shed with 429 does not count). */
export function legitServedFraction(flow: NodeFlow): number {
  const offered = flow.offered.r + flow.offered.w - flow.excessOffered;
  if (offered <= 1e-9) return 1;
  return Math.min(1, Math.max(0, (flow.served.r + flow.served.w - flow.excessServed) / offered));
}

/** A global rate limiter in waiting-room mode: it accepts everything, lets through at most its limit and holds the rest in line. */
export function waitsAtLimit(node: ComponentNode): number | null {
  const c = node.config;
  return node.type === 'rate_limiter' && c?.kind === 'rate_limiter' && c.scope === 'global' && c.overflow === 'wait' ? c.limitPerSec : null;
}

/** Share of the requests through a node that really ask it something: below 1 only for a DNS behind client caches (AD-152). */
export function dnsLookupShare(node: ComponentNode, dnsCached: boolean): number {
  return dnsCached && node.type === 'dns' ? DNS_LOOKUP_SHARE : 1;
}

/**
 * Share of the requests that really call this Auth Service (AD-155): with JWT the signature is checked locally and
 * only login and refresh get here; with a session kept on the server (cache or sticky) every request asks for it.
 * `authChecks` is off in ruleset v3.
 */
export function authCallShare(node: ComponentNode, authChecks: boolean): number {
  const c = node.config;
  return authChecks && node.type === 'auth_service' && c?.kind === 'auth' && c.sessionStore === 'jwt' ? jwtAuthShare(c.tokenTtlSec) : 1;
}

/** A connection an Auth Service uses for its own lookups (user database, session store), not to pass a request on. */
export function isAuthLookup(ctx: FlowContext, edge: ConnectionEdge): boolean {
  const t = ctx.nodes.get(edge.to)!;
  const role = roleOf(t);
  return isStore(t) || role === 'store' || role === 'cache' || role === 'sink';
}

/** An Auth Service drawn in the middle of the path (it passes requests on to a service); one called on the side only answers. */
export function authInSeries(ctx: FlowContext, node: ComponentNode): boolean {
  return node.type === 'auth_service' && forwardEdges(ctx, node.id).some((e) => !isAuthLookup(ctx, e));
}

/**
 * Share of the requests that reach an Auth Service called on the side (by a gateway or a service), or null when the
 * target is not one: the caller only calls it for that share, and the call is a lookup (a read) whatever the request.
 */
export function sideAuthShare(ctx: FlowContext, target: ComponentNode, authChecks: boolean): number | null {
  if (!authChecks || target.type !== 'auth_service' || authInSeries(ctx, target)) return null;
  return authCallShare(target, true);
}

/** Share of the requests through a node that do work there: DNS behind client caches (AD-152), an Auth in series with JWT (AD-155). */
export function lookupShare(ctx: FlowContext, node: ComponentNode, opts: { dnsCached?: boolean; authChecks?: boolean }): number {
  if (node.type === 'dns') return dnsLookupShare(node, opts.dnsCached === true);
  return authInSeries(ctx, node) ? authCallShare(node, opts.authChecks === true) : 1;
}

/** Rate limiters that count per key shed the excess traffic before it reaches anyone else. */
export function shedsExcessPerKey(node: ComponentNode): boolean {
  return node.type === 'rate_limiter' && (node.config?.kind !== 'rate_limiter' || node.config.scope !== 'global');
}

export interface FlowContext {
  nodes: Map<string, ComponentNode>;
  out: Map<string, ConnectionEdge[]>;
  incoming: Map<string, ConnectionEdge[]>;
  order: string[];
  backEdges: Set<string>;
  sources: string[];
  down: Set<string>;
}

export function roleOf(node: ComponentNode): FlowRole {
  return profileOf(node.type).role;
}

/** The derived hit rate normalizeGraph wrote on the node (memory, working set and TTL), 0–1. */
export function hitRateOf(node: ComponentNode): number {
  const c = node.config;
  if (c?.kind === 'cache' || c?.kind === 'cdn') return clamp01(c.hitRate / 100);
  return 0.9;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export function buildFlowContext(graph: ArchitectureGraph): FlowContext {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const out = new Map<string, ConnectionEdge[]>();
  const incoming = new Map<string, ConnectionEdge[]>();
  for (const e of graph.edges) {
    if (!nodes.has(e.from) || !nodes.has(e.to) || e.from === e.to) continue;
    (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push(e);
    (incoming.get(e.to) ?? incoming.set(e.to, []).get(e.to)!).push(e);
  }

  const clients = graph.nodes.filter((n) => roleOf(n) === 'source').map((n) => n.id);
  const roots = graph.nodes.filter((n) => !(incoming.get(n.id)?.length)).map((n) => n.id);
  const sources = clients.length > 0 ? clients : roots.length > 0 ? roots : graph.nodes.slice(0, 1).map((n) => n.id);

  const state = new Map<string, 'visiting' | 'done'>();
  const backEdges = new Set<string>();
  const post: string[] = [];
  const visit = (id: string): void => {
    state.set(id, 'visiting');
    for (const e of out.get(id) ?? []) {
      const s = state.get(e.to);
      if (s === 'visiting') {
        backEdges.add(e.id);
      } else if (!s) {
        visit(e.to);
      }
    }
    state.set(id, 'done');
    post.push(id);
  };
  for (const s of sources) if (!state.has(s)) visit(s);
  for (const n of graph.nodes) if (!state.has(n.id)) visit(n.id);

  return { nodes, out, incoming, order: post.reverse(), backEdges, sources, down: new Set() };
}

export function forwardEdges(ctx: FlowContext, id: string): ConnectionEdge[] {
  return (ctx.out.get(id) ?? []).filter((e) => !ctx.backEdges.has(e.id));
}

function isStore(node: ComponentNode | undefined): boolean {
  return node?.type === 'sql_db' || node?.type === 'nosql_db';
}

function storeAccepts(node: ComponentNode): { reads: boolean; writes: boolean } {
  const c = node.config;
  if (c?.kind === 'sql_db' || c?.kind === 'nosql_db') {
    const writes = c.accessPattern !== 'read' && c.topologyRole !== 'replica';
    const reads = c.accessPattern !== 'write';
    return { reads, writes };
  }
  return { reads: true, writes: true };
}

/**
 * What an Outbox Relay costs the database it reads: each event is an extra outbox row in the same
 * transaction, and a relay that polls the table also reads it once per event. Null when no relay reads it.
 */
export function outboxLoadOf(ctx: FlowContext, node: ComponentNode): { writeFactor: number; readsPerWrite: number } | null {
  if (!isStore(node)) return null;
  const relays = forwardEdges(ctx, node.id)
    .map((e) => ctx.nodes.get(e.to)!)
    .filter((t) => t.type === 'outbox_relay');
  if (relays.length === 0) return null;
  const polling = relays.some((r) => r.config?.kind === 'outbox' && r.config.mode === 'polling');
  return { writeFactor: 1 + OUTBOX_WRITE_EXTRA, readsPerWrite: polling ? 1 : 0 };
}

/**
 * A service or worker with idempotency on (AD-142): before each write it looks the request's key up in the
 * store it writes to, so every write it sends to a database costs one read more there.
 */
export function isIdempotentWriter(node: ComponentNode): boolean {
  const c = node.config;
  return (c?.kind === 'compute' || c?.kind === 'worker') && c.idempotency === true;
}

/** Cache this compute node reads through, keyed by the store it fronts. */
export function cacheFronting(ctx: FlowContext, computeId: string): Map<string, ComponentNode> {
  const fronted = new Map<string, ComponentNode>();
  for (const e of forwardEdges(ctx, computeId)) {
    const cache = ctx.nodes.get(e.to);
    if (cache?.type !== 'cache_redis' || ctx.down.has(cache.id)) continue;
    for (const ce of forwardEdges(ctx, cache.id)) {
      if (isStore(ctx.nodes.get(ce.to))) fronted.set(ce.to, cache);
    }
  }
  return fronted;
}

/** True when a cache sits in front of a store (reads go through it). */
export function fronts(ctx: FlowContext, cacheId: string): boolean {
  return forwardEdges(ctx, cacheId).some((e) => isStore(ctx.nodes.get(e.to)) || roleOf(ctx.nodes.get(e.to)!) === 'store');
}

/**
 * Stores a cache passes writes on to (write-through): those it fronts that accept writes and that no
 * node feeding the cache also writes to directly. When the app writes the store itself the cache is
 * write-around (only invalidated), so writes are never counted twice.
 */
export function writeThroughStores(ctx: FlowContext, cacheId: string): Set<string> {
  const through = new Set<string>();
  const cache = ctx.nodes.get(cacheId);
  if (cache?.type !== 'cache_redis') return through;
  const feeders = (ctx.incoming.get(cacheId) ?? []).filter((e) => !ctx.backEdges.has(e.id)).map((e) => e.from);
  for (const e of forwardEdges(ctx, cacheId)) {
    const store = ctx.nodes.get(e.to);
    if (!isStore(store) || !storeAccepts(store!).writes) continue;
    const direct = feeders.some((f) => forwardEdges(ctx, f).some((fe) => fe.to === e.to));
    if (!direct) through.add(e.to);
  }
  return through;
}

/**
 * True when a compute node passes writes to something besides its stores (a queue, a cache, another
 * service): then a node whose only stores are read replicas still has somewhere to send a write (AD-130).
 */
export function hasOtherWriteOut(ctx: FlowContext, edges: readonly ConnectionEdge[]): boolean {
  return edges.some((e) => {
    const t = ctx.nodes.get(e.to);
    if (!t || isStore(t)) return false;
    const role = roleOf(t);
    if (role === 'cache') return writeThroughStores(ctx, t.id).size > 0;
    return role !== 'sink' && role !== 'consumer' && role !== 'edge_cache' && t.type !== 'search_engine';
  });
}

export function asideCache(ctx: FlowContext, computeId: string): ComponentNode | undefined {
  for (const e of forwardEdges(ctx, computeId)) {
    const n = ctx.nodes.get(e.to);
    if (n?.type === 'cache_redis' && !ctx.down.has(n.id)) return n;
  }
  return undefined;
}

/** A cache next to a rate limiter that fronts no store: the shared counter every request increments. */
export function isCounterStore(ctx: FlowContext, id: string): boolean {
  const n = ctx.nodes.get(id);
  return n?.type === 'cache_redis' && !fronts(ctx, id);
}

export interface EdgeLoad {
  edge: ConnectionEdge;
  load: Rw;
}

/** How a node turns the traffic it served into traffic on each outgoing edge. */
export function emit(ctx: FlowContext, node: ComponentNode, served: Rw, authChecks = false): EdgeLoad[] {
  const edges = forwardEdges(ctx, node.id);
  if (edges.length === 0) return [];
  const role = roleOf(node);
  const target = (e: ConnectionEdge) => ctx.nodes.get(e.to)!;
  const sinks = edges.filter((e) => roleOf(target(e)) === 'sink');
  const rest = edges.filter((e) => roleOf(target(e)) !== 'sink');
  const loads: EdgeLoad[] = sinks.map((edge) => ({ edge, load: { r: served.r, w: served.w } }));

  const split = (list: ConnectionEdge[], r: number, w: number) => {
    if (list.length === 0) return;
    for (const edge of list) loads.push({ edge, load: { r: r / list.length, w: w / list.length } });
  };

  switch (role) {
    case 'source':
      split(rest, served.r, served.w);
      break;
    case 'distributor': {
      const counters = node.type === 'rate_limiter' ? rest.filter((e) => isCounterStore(ctx, e.to)) : [];
      for (const edge of counters) loads.push({ edge, load: { r: 0, w: served.r + served.w } });
      // AD-155: a gateway checks the request with the Auth on the side and forwards it to the services; it does not split between them
      const others = rest.filter((e) => !counters.includes(e));
      const checks = others.filter((e) => sideAuthShare(ctx, target(e), authChecks) !== null);
      const forward = checks.length < others.length ? others.filter((e) => !checks.includes(e)) : others;
      if (forward !== others) for (const edge of checks) loads.push({ edge, load: { r: (served.r + served.w) * sideAuthShare(ctx, target(edge), authChecks)!, w: 0 } });
      split(forward, served.r, served.w);
      break;
    }
    case 'edge_cache':
      split(rest, served.r * (1 - hitRateOf(node)), served.w);
      break;
    case 'cache': {
      const hit = ctx.down.has(node.id) ? 0 : hitRateOf(node);
      const through = writeThroughStores(ctx, node.id);
      for (const edge of rest) {
        const t = target(edge);
        const w = through.has(t.id) ? served.w : 0;
        loads.push({ edge, load: isStore(t) || roleOf(t) === 'store' ? { r: served.r * (1 - hit), w } : { r: 0, w: 0 } });
      }
      break;
    }
    case 'store': {
      const business = served.w / (outboxLoadOf(ctx, node)?.writeFactor ?? 1);
      for (const edge of rest) loads.push({ edge, load: { r: 0, w: business } });
      break;
    }
    case 'queue': {
      const consumers = rest;
      const msgs = served.r + served.w;
      if (node.type === 'message_queue') {
        split(consumers, 0, msgs);
      } else {
        for (const edge of consumers) loads.push({ edge, load: { r: 0, w: msgs } });
      }
      break;
    }
    case 'consumer': {
      const keyLookup = isIdempotentWriter(node);
      for (const edge of rest) {
        const w = served.r + served.w;
        loads.push({ edge, load: { r: keyLookup && isStore(target(edge)) ? w : 0, w } });
      }
      break;
    }
    case 'compute':
      if (authChecks && node.type === 'auth_service') {
        // AD-155: its own lookups (user database, session store) are reads, made only for the share that calls it
        const lookups = rest.filter((e) => isAuthLookup(ctx, e));
        const share = lookupShare(ctx, node, { authChecks });
        loads.push(...emitCompute(ctx, node, { r: (served.r + served.w) * share, w: 0 }, lookups, authChecks));
        loads.push(...emitCompute(ctx, node, served, rest.filter((e) => !lookups.includes(e)), authChecks));
      } else {
        loads.push(...emitCompute(ctx, node, served, rest, authChecks));
      }
      break;
    default:
      break;
  }
  return loads;
}

function emitCompute(ctx: FlowContext, node: ComponentNode, served: Rw, edges: ConnectionEdge[], authChecks = false): EdgeLoad[] {
  const loads: EdgeLoad[] = [];
  const fronted = cacheFronting(ctx, node.id);
  const aside = asideCache(ctx, node.id);
  const missRate = aside ? 1 - hitRateOf(aside) : 1;
  const keyLookup = isIdempotentWriter(node);

  const stores = edges.filter((e) => isStore(ctx.nodes.get(e.to)));
  const readers = stores.filter((e) => storeAccepts(ctx.nodes.get(e.to)!).reads);
  const writers = stores.filter((e) => storeAccepts(ctx.nodes.get(e.to)!).writes);
  // AD-130: writes never land on a read-only replica; with no writable store they are lost (the path fails).
  const writeTargets = writers;

  for (const edge of stores) {
    const store = ctx.nodes.get(edge.to)!;
    const readsHere = readers.includes(edge) ? 1 / readers.length : 0;
    const readLoad = fronted.has(store.id) ? 0 : served.r * missRate * readsHere;
    const writeLoad = writeTargets.includes(edge) ? served.w / writeTargets.length : 0;
    loads.push({ edge, load: { r: readLoad + (keyLookup ? writeLoad : 0), w: writeLoad } });
  }

  for (const edge of edges) {
    if (stores.includes(edge)) continue;
    const t = ctx.nodes.get(edge.to)!;
    switch (t.type) {
      case 'cache_redis':
        if (!ctx.down.has(t.id)) loads.push({ edge, load: { r: served.r, w: served.w } });
        else if (fronts(ctx, t.id)) loads.push({ edge, load: { r: served.r, w: writeThroughStores(ctx, t.id).size > 0 ? served.w : 0 } });
        break;
      case 'search_engine':
        loads.push({ edge, load: { r: served.r, w: 0 } });
        break;
      case 'message_queue':
      case 'kafka':
      case 'pub_sub':
        loads.push({ edge, load: { r: 0, w: served.w } });
        break;
      case 'cdn':
        loads.push({ edge, load: { r: 0, w: served.w } });
        break;
      default: {
        const share = sideAuthShare(ctx, t, authChecks);
        loads.push({ edge, load: share === null ? { r: served.r, w: served.w } : { r: (served.r + served.w) * share, w: 0 } });
      }
    }
  }
  return loads;
}

export interface FlowResult {
  ctx: FlowContext;
  flows: Record<string, NodeFlow>;
  edgeRps: Record<string, number>;
  /** Reads and writes per second on each connection, after fan-out. */
  edgeLoad: Record<string, Rw>;
}

/** Ingress of one named flow, already in reads/writes per second. */
export interface SourceFlow {
  r: number;
  w: number;
  entry: ReadonlySet<ComponentType>;
}

/** A client's share of each named flow goes only to connections whose target is one of its entry types. */
function sourceLoads(ctx: FlowContext, node: ComponentNode, flows: readonly SourceFlow[], frac: number): EdgeLoad[] {
  const edges = forwardEdges(ctx, node.id);
  const loads = new Map<string, EdgeLoad>(edges.map((edge) => [edge.id, { edge, load: { r: 0, w: 0 } }]));
  const share = 1 / Math.max(1, ctx.sources.length);
  for (const flow of flows) {
    const matching = edges.filter((e) => flow.entry.has(ctx.nodes.get(e.to)!.type));
    const targets = matching.length > 0 ? matching : edges;
    for (const edge of targets) {
      const l = loads.get(edge.id)!.load;
      l.r += (flow.r * share * frac) / targets.length;
      l.w += (flow.w * share * frac) / targets.length;
    }
  }
  return [...loads.values()];
}

/**
 * Open connections a WebSocket Gateway holds, or players a game server keeps in its matches (AD-165), spread evenly
 * over the pieces of that type that receive traffic.
 */
function connectionUtilization(node: ComponentNode, connections: number, gateways: number, multiplier: number): number {
  if (node.config?.kind === 'game_server') {
    if (connections <= 0 || gateways <= 0) return 0;
    const capacity = gamePlayersPerReplica(node.config) * Math.max(1, node.replicas ?? 1) * multiplier;
    return capacity <= 0 ? Number.POSITIVE_INFINITY : connections / gateways / capacity;
  }
  if (node.type !== 'websocket_gateway' || connections <= 0 || gateways <= 0) return 0;
  const perReplica = node.config?.kind === 'ws' ? node.config.connectionsPerReplica ?? DEFAULT_WS_CONNECTIONS_PER_REPLICA : DEFAULT_WS_CONNECTIONS_PER_REPLICA;
  const capacity = perReplica * Math.max(1, node.replicas ?? 1) * multiplier;
  return capacity <= 0 ? Number.POSITIVE_INFINITY : connections / gateways / capacity;
}

/**
 * A partition is read by one consumer of a group at a time, so a group of workers on a topic works
 * min(consumers, partitions) wide; the rest of the replicas sit idle. Queues without partitions have no such limit.
 */
export function consumerParallelism(ctx: FlowContext, node: ComponentNode): number {
  const replicas = Math.max(1, node.replicas ?? 1);
  if (roleOf(node) !== 'consumer') return replicas;
  let partitions = 0;
  for (const e of ctx.incoming.get(node.id) ?? []) {
    if (ctx.backEdges.has(e.id)) continue;
    const from = ctx.nodes.get(e.from);
    if (from?.type !== 'kafka') return replicas;
    partitions += from.config?.kind === 'kafka' ? Math.max(1, from.config.partitionCount) : 1;
  }
  return partitions > 0 ? Math.min(replicas, partitions) : replicas;
}

export interface PropagateOptions {
  /** Messages each request becomes on a connection (fan-out), by edge id. */
  edgeFactor?: Record<string, number>;
  /** Fraction of the ingress that is excess traffic (0–1). */
  excessShare?: number;
  /** Extra messages per second injected on a connection after fan-out, by edge id (celebrity_post). */
  edgeExtra?: Record<string, number>;
  /** Named flows at the clients; replaces the even split of the ingress over the client's connections. */
  sourceFlows?: readonly SourceFlow[];
  /** Open connections held by the WebSocket Gateways (concurrent users). */
  connections?: number;
  /** Queues with a depth limit: the excess over what consumers drain is rejected, never queued (backpressure). */
  boundedQueues?: boolean;
  /** Ruleset v3 of the Ultimato (AD-083): queues push every message on and consumers go over capacity (before AD-147). */
  queuesPush?: boolean;
  /** Clients cache DNS answers (AD-152): only `DNS_LOOKUP_SHARE` of the requests load a DNS node. Off in ruleset v3. */
  dnsCached?: boolean;
  /** JWT is checked locally (AD-155): only login and refresh call the Auth Service. Off in ruleset v3. */
  authChecks?: boolean;
  /** Ruleset v3 of the Ultimato: a serverless function has a fixed capacity per replica (before AD-153). */
  legacyServerless?: boolean;
  /**
   * Internal second pass (AD-151): what reaches each store from everyone but the consumers, as the first pass ended.
   * A synchronous path that reaches the store only after the queue (through a node the queue also feeds) is counted
   * before the consumers take the room.
   */
  anticipated?: Record<string, Rw>;
}

/**
 * AD-147: a queue hands each consumer at most what it can take; the rest stays in the queue as lag. A work queue
 * (Message Queue) splits the messages among competing consumers, each pulling at its pace (a consumer that is down
 * pulls nothing); a log or a topic (Event Log, Pub/Sub, and any observability sink) gives every subscriber its own
 * copy, read at that subscriber's pace. Loads come back before the connection's fan-out factor, burst included.
 */
function paceQueueDelivery(
  ctx: FlowContext,
  node: ComponentNode,
  loads: EdgeLoad[],
  roomOf: (target: ComponentNode) => number,
  edgeFactor: Record<string, number>,
  edgeExtra: Record<string, number>,
): { loads: EdgeLoad[]; paced: string[] } {
  const factor = (e: ConnectionEdge) => edgeFactor[e.id] ?? 1;
  const wanted = (l: EdgeLoad) => l.load.r + l.load.w + (edgeExtra[l.edge.id] ?? 0) / factor(l.edge);
  const room = (l: EdgeLoad) => roomOf(ctx.nodes.get(l.edge.to)!) / factor(l.edge);
  const pushed = loads.filter((l) => roleOf(ctx.nodes.get(l.edge.to)!) === 'queue');
  const pulled = loads.filter((l) => !pushed.includes(l));
  const shared = node.type === 'message_queue' ? pulled.filter((l) => roleOf(ctx.nodes.get(l.edge.to)!) !== 'sink') : [];
  const copies = pulled.filter((l) => !shared.includes(l));
  const out: EdgeLoad[] = pushed.map((l) => ({ edge: l.edge, load: { ...l.load } }));
  const paced: string[] = [];
  for (const l of copies) {
    const want = wanted(l);
    const can = room(l);
    out.push({ edge: l.edge, load: { r: 0, w: Math.min(want, can) } });
    if (can > 1e-12 && can < want - 1e-9) paced.push(l.edge.to);
  }
  if (shared.length > 0) {
    const rooms = shared.map(room);
    const got = shared.map(() => 0);
    let left = shared.reduce((s, l) => s + wanted(l), 0);
    let open = shared.map((_, i) => i).filter((i) => rooms[i]! > 1e-12);
    while (left > 1e-9 && open.length > 0) {
      const each = left / open.length;
      for (const i of open) {
        const take = Math.min(each, rooms[i]! - got[i]!);
        got[i]! += take;
        left -= take;
      }
      open = open.filter((i) => rooms[i]! - got[i]! > 1e-12);
    }
    shared.forEach((l, i) => {
      out.push({ edge: l.edge, load: { r: 0, w: got[i]! } });
      if (left > 1e-9 && rooms[i]! > 1e-12) paced.push(l.edge.to);
    });
  }
  return { loads: out, paced };
}

/**
 * A topological order that leaves each queue for as late as it can (AD-151): by the time a queue hands messages on,
 * every synchronous request has already reached the stores its consumers write, so the room it sees is the real one.
 */
function queuesLast(ctx: FlowContext): string[] {
  const rank = new Map(ctx.order.map((id, i) => [id, i]));
  const indegree = new Map(ctx.order.map((id) => [id, 0]));
  for (const id of ctx.order) for (const e of forwardEdges(ctx, id)) indegree.set(e.to, indegree.get(e.to)! + 1);
  const ready = ctx.order.filter((id) => indegree.get(id) === 0);
  const out: string[] = [];
  while (ready.length > 0) {
    ready.sort((a, b) => Number(roleOf(ctx.nodes.get(a)!) === 'queue') - Number(roleOf(ctx.nodes.get(b)!) === 'queue') || rank.get(a)! - rank.get(b)!);
    const id = ready.shift()!;
    out.push(id);
    for (const e of forwardEdges(ctx, id)) {
      const left = indegree.get(e.to)! - 1;
      indegree.set(e.to, left);
      if (left === 0) ready.push(e.to);
    }
  }
  return out.length === ctx.order.length ? out : ctx.order;
}

export function propagate(
  graph: ArchitectureGraph,
  ingress: Rw,
  capacityMultiplier: Record<string, number>,
  amplification: Record<string, number> = {},
  options: PropagateOptions = {},
): FlowResult {
  const edgeFactor = options.edgeFactor ?? {};
  const edgeExtra = options.edgeExtra ?? {};
  const excessShare = Math.min(1, Math.max(0, options.excessShare ?? 0));
  const ctx = buildFlowContext(graph);
  for (const [id, m] of Object.entries(capacityMultiplier)) {
    if (m <= 0) ctx.down.add(id);
  }
  const offered: Record<string, Rw> = {};
  const excess: Record<string, number> = {};
  for (const n of graph.nodes) {
    offered[n.id] = { r: 0, w: 0 };
    excess[n.id] = 0;
  }
  for (const s of ctx.sources) {
    offered[s]!.r += ingress.r / ctx.sources.length;
    offered[s]!.w += ingress.w / ctx.sources.length;
    excess[s]! += ((ingress.r + ingress.w) * excessShare) / ctx.sources.length;
  }

  const flows: Record<string, NodeFlow> = {};
  const edgeRps: Record<string, number> = {};
  const edgeLoad: Record<string, Rw> = {};
  const sourceFlows = options.sourceFlows && options.sourceFlows.length > 0 ? options.sourceFlows : null;
  const connections = Math.max(0, options.connections ?? 0);
  const fed = (type: ComponentType) => graph.nodes.filter((n) => n.type === type && (ctx.incoming.get(n.id)?.length ?? 0) > 0).length;
  const gateways = fed('websocket_gateway');
  const gameServers = fed('game_server');
  const pull = !options.queuesPush;
  const paced = new Set<string>();
  const pacedBy = new Map<string, string>();
  /** Load each node got from consumers (role consumer), to tell it apart from the rest in the second pass. */
  const consumerIn: Record<string, Rw> = {};
  /** What a node can still take, in requests before its own retry amplification: capacity minus what already reached it. */
  const ownRoom = (target: ComponentNode): number => {
    if (ctx.down.has(target.id)) return 0;
    const amp = amplification[target.id] ?? 1;
    const idle = consumerParallelism(ctx, target) / Math.max(1, target.replicas ?? 1);
    const now = offered[target.id]!;
    const ahead = options.anticipated?.[target.id];
    const fromConsumers = consumerIn[target.id] ?? { r: 0, w: 0 };
    const so = ahead ? { r: Math.max(now.r, ahead.r + fromConsumers.r), w: Math.max(now.w, ahead.w + fromConsumers.w) } : now;
    // messages arrive as writes: the share of time reads and writes already use leaves (1 − busy) × write capacity
    const cap = capacityOf(target, (capacityMultiplier[target.id] ?? 1) * idle, options.legacyServerless);
    if (!Number.isFinite(cap.writeRps)) return Number.POSITIVE_INFINITY;
    const busy = (Number.isFinite(cap.readRps) ? (so.r * amp) / Math.max(cap.readRps, 1e-9) : 0) + (so.w * amp) / Math.max(cap.writeRps, 1e-9);
    return Math.max(0, ((1 - busy) * cap.writeRps) / amp);
  };
  /**
   * AD-151: a consumer finishes a message only when its writes land, so it takes no more than its own room nor more
   * than what each store it writes can still take (an outbox row or a fan-out factor makes one message cost more).
   */
  const limitedBy = new Map<string, string>();
  const roomOf = (target: ComponentNode): number => {
    let room = ownRoom(target);
    limitedBy.delete(target.id);
    if (roleOf(target) !== 'consumer') return room;
    for (const e of forwardEdges(ctx, target.id)) {
      const store = ctx.nodes.get(e.to)!;
      if (roleOf(store) !== 'store') continue;
      // an idempotent consumer also reads the key before each write (AD-142): in write time, capW ÷ capR more
      const cap = capacityOf(store, capacityMultiplier[store.id] ?? 1, options.legacyServerless);
      const keyRead = isIdempotentWriter(target) && isStore(store) && Number.isFinite(cap.readRps) ? cap.writeRps / Math.max(cap.readRps, 1e-9) : 0;
      const perMessage = ((outboxLoadOf(ctx, store)?.writeFactor ?? 1) + keyRead) * (edgeFactor[e.id] ?? 1);
      const storeRoom = ownRoom(store) / perMessage;
      if (storeRoom < room) {
        room = storeRoom;
        limitedBy.set(target.id, store.id);
      }
    }
    return room;
  };

  for (const id of pull ? queuesLast(ctx) : ctx.order) {
    const node = ctx.nodes.get(id)!;
    const amp = amplification[id] ?? 1;
    const outbox = outboxLoadOf(ctx, node);
    const base = { r: offered[id]!.r * amp, w: offered[id]!.w * amp };
    const off = outbox ? { r: base.r + base.w * outbox.readsPerWrite, w: base.w * outbox.writeFactor } : base;
    const idle = consumerParallelism(ctx, node) / Math.max(1, node.replicas ?? 1);
    const cap = capacityOf(node, (capacityMultiplier[id] ?? 1) * idle, options.legacyServerless);
    const capacity = blendedCapacity(cap, off.r, off.w);
    const total = off.r + off.w;
    const excessIn = Math.min(total, excess[id]! * amp);
    const shed = shedsExcessPerKey(node) && excessIn > 0;
    const kept = shed ? total - excessIn : total;
    const passThrough = roleOf(node) === 'cache' && ctx.down.has(id);
    // AD-152: a cached answer never reaches the DNS; when even the lookups overflow it, only they fail.
    // AD-155: an Auth in series with JWT only works for login and refresh; down, it fails only those (tokens keep working)
    const lookups = lookupShare(ctx, node, options);
    const rhoRps = passThrough || !Number.isFinite(capacity) ? 0 : (kept * lookups) / Math.max(capacity, 1e-9);
    const rhoConn = total > 0 ? connectionUtilization(node, connections, node.type === 'game_server' ? gameServers : gateways, capacityMultiplier[id] ?? 1) : 0;
    const rho = Math.max(rhoRps, rhoConn);
    const onlyLookupsFail = lookups < 1 && (!ctx.down.has(id) || node.type === 'auth_service');
    const overflowServed = rho > 1 ? (onlyLookupsFail ? 1 - lookups * (1 - 1 / rho) : 1 / rho) : 1;
    const servedFrac = (shed ? kept / Math.max(total, 1e-9) : 1) * overflowServed;
    const served = { r: off.r * servedFrac, w: off.w * servedFrac };
    const servedTotal = served.r + served.w;
    const excessServed = shed ? 0 : excessIn * servedFrac;
    flows[id] = {
      offered: off,
      served,
      capacityRps: capacity,
      utilization: rho,
      droppedRps: total - servedTotal,
      backlogGrowthRps: 0,
      excessOffered: excessIn,
      excessServed,
    };
    const excessFrac = servedTotal > 0 ? excessServed / servedTotal : 0;
    const waitLimit = waitsAtLimit(node);
    let emitted = served;
    if (waitLimit !== null && servedTotal > waitLimit) {
      const k = waitLimit / servedTotal;
      emitted = { r: served.r * k, w: served.w * k };
      flows[id]!.backlogGrowthRps = servedTotal - waitLimit;
      flows[id]!.drainRps = waitLimit;
    }
    let out = sourceFlows && roleOf(node) === 'source' ? sourceLoads(ctx, node, sourceFlows, total > 0 ? servedTotal / total : 1) : emit(ctx, node, emitted, options.authChecks === true);
    const pacing = pull && roleOf(node) === 'queue';
    if (pacing) {
      const delivery = paceQueueDelivery(ctx, node, out, roomOf, edgeFactor, edgeExtra);
      out = delivery.loads;
      for (const id of delivery.paced) {
        paced.add(id);
        const store = limitedBy.get(id);
        if (store) {
          paced.add(store);
          pacedBy.set(id, store);
        }
      }
    }
    for (const { edge, load } of out) {
      const f = edgeFactor[edge.id] ?? 1;
      const r = load.r * f;
      const w = load.w * f;
      const el = edgeLoad[edge.id] ?? (edgeLoad[edge.id] = { r: 0, w: 0 });
      el.r += r;
      el.w += w;
      offered[edge.to]!.r += r;
      offered[edge.to]!.w += w;
      if (roleOf(node) === 'consumer') {
        const ci = consumerIn[edge.to] ?? (consumerIn[edge.to] = { r: 0, w: 0 });
        ci.r += r;
        ci.w += w;
      }
      excess[edge.to]! += (r + w) * excessFrac;
      edgeRps[edge.id] = (edgeRps[edge.id] ?? 0) + r + w;
    }
    for (const edge of forwardEdges(ctx, id)) {
      const extra = edgeExtra[edge.id] ?? 0;
      if (extra <= 0 || (pacing && roleOf(ctx.nodes.get(edge.to)!) !== 'queue')) continue;
      offered[edge.to]!.w += extra;
      edgeRps[edge.id] = (edgeRps[edge.id] ?? 0) + extra;
      (edgeLoad[edge.id] ?? (edgeLoad[edge.id] = { r: 0, w: 0 })).w += extra;
    }
  }

  for (const id of ctx.order) {
    const node = ctx.nodes.get(id)!;
    if (roleOf(node) !== 'queue') continue;
    const consumerEdges = forwardEdges(ctx, id);
    const burst = consumerEdges.reduce((sum, e) => sum + (edgeExtra[e.id] ?? 0) / (edgeFactor[e.id] ?? 1), 0);
    const accepted = flows[id]!.served.r + flows[id]!.served.w + burst;
    if (consumerEdges.length === 0) {
      const delivery = (ctx.out.get(id) ?? []).filter((e) => ctx.backEdges.has(e.id));
      const spare = delivery.reduce((sum, e) => {
        const f = flows[e.to]!;
        const room = Number.isFinite(f.capacityRps) ? Math.max(0, f.capacityRps - f.offered.r - f.offered.w) : accepted;
        return sum + room / (edgeFactor[e.id] ?? 1);
      }, 0);
      flows[id]!.backlogGrowthRps = Math.max(0, accepted - spare);
      if (delivery.length > 0) flows[id]!.drainRps = Math.min(accepted, spare);
      continue;
    }
    const drainOf = (e: ConnectionEdge) => {
      if (ctx.down.has(e.to)) return 0;
      const f = flows[e.to]!;
      return Math.min(f.offered.r + f.offered.w, f.capacityRps) / (edgeFactor[e.id] ?? 1);
    };
    const drained =
      node.type === 'message_queue'
        ? consumerEdges.reduce((s, e) => s + drainOf(e), 0)
        : Math.min(...consumerEdges.map(drainOf));
    const growth = Math.max(0, accepted - drained);
    flows[id]!.drainRps = Math.min(accepted, drained);
    if (!pull) {
      for (const e of consumerEdges) {
        flows[e.to]!.droppedRps = 0;
      }
    }
    if (options.boundedQueues && growth > 0) {
      flows[id]!.rejectedRps = growth;
      flows[id]!.backlogGrowthRps = 0;
      if (!pull) for (const e of consumerEdges) flows[e.to]!.utilization = Math.min(1, flows[e.to]!.utilization);
    } else {
      flows[id]!.backlogGrowthRps = growth;
    }
  }

  if (pull && pacedBy.size > 0 && !options.anticipated) {
    const anticipated: Record<string, Rw> = {};
    for (const store of new Set(pacedBy.values())) {
      const ci = consumerIn[store] ?? { r: 0, w: 0 };
      anticipated[store] = { r: Math.max(0, offered[store]!.r - ci.r), w: Math.max(0, offered[store]!.w - ci.w) };
    }
    return propagate(graph, ingress, capacityMultiplier, amplification, { ...options, anticipated });
  }

  for (const id of paced) {
    const f = flows[id]!;
    if (f.utilization <= 1 + 1e-6) f.pacedByQueue = true;
    const store = pacedBy.get(id);
    if (store && f.pacedByQueue) f.pacedBy = store;
  }

  return { ctx, flows, edgeRps, edgeLoad };
}
