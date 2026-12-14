import { componentDisplayName } from '../catalog/component-catalog';
import type {
  ArchitectureFinding,
  ArchitectureGraph,
  ComponentNode,
  FindingCode,
} from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { normalizeGraph, resolveIngressRps, resolveWorkload } from '../schema/normalize-graph';
import { NOSQL_REPLICATION_FACTOR, profileOf } from './component-profiles';
import type { SimulationEvaluation } from './evaluate-simulation';
import { evaluateSimulation } from './evaluate-simulation';
import { buildFlowContext, forwardEdges, hasOtherWriteOut, roleOf } from './traffic-flow';
import { runeAvailableIn } from '../missions/rune-unlocks';
import { duplicateWritesMatterIn } from './idempotency';
import { sessionMisroutes } from './game-server';

const CRITICAL_SPOF_TYPES: ReadonlySet<ComponentType> = new Set([
  'sql_db',
  'nosql_db',
  'cache_redis',
  'load_balancer',
  'app_server',
  'api_gateway',
]);
/**
 * Pieces you run yourself (one instance down ~3.6 h a month) that the engine already counts as a lone copy: one
 * replica of them takes the path down just like a lone app server (AD-154). Ruleset v3 of the Ultimato keeps the old list.
 */
const SELF_RUN_SPOF_TYPES: ReadonlySet<ComponentType> = new Set(['microservice', 'auth_service', 'websocket_gateway', 'reverse_proxy', 'game_server']);
/**
 * Managed pieces the provider already runs over several zones (99.99 % in the engine, replicas add nothing): one unit
 * in the drawing is not a single point of failure (AD-158). Ruleset v3 still flags the load balancer.
 */
const MANAGED_NOT_SPOF: ReadonlySet<ComponentType> = new Set(['load_balancer']);

function finding(
  code: FindingCode,
  severity: ArchitectureFinding['severity'],
  nodeIds: string[],
  reasonPt: string,
  reasonEn: string,
): ArchitectureFinding {
  return { code, severity, nodeIds, reasonPt, reasonEn };
}

function hasType(nodes: ComponentNode[], ...types: ComponentType[]): boolean {
  const set = new Set(types);
  return nodes.some((n) => set.has(n.type));
}

function nodesOf(nodes: ComponentNode[], ...types: ComponentType[]): ComponentNode[] {
  const set = new Set(types);
  return nodes.filter((n) => set.has(n.type));
}

const nameOf = (node: ComponentNode): string => node.label || componentDisplayName(node.type);

function buildAdj(graph: ArchitectureGraph): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const n of graph.nodes) {
    adj.set(n.id, []);
  }
  for (const e of graph.edges) {
    const list = adj.get(e.from) ?? [];
    list.push(e.to);
    adj.set(e.from, list);
  }
  return adj;
}

function reachable(adj: Map<string, string[]>, startIds: string[]): Set<string> {
  const seen = new Set<string>();
  const q = [...startIds];
  while (q.length > 0) {
    const id = q.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const next of adj.get(id) ?? []) {
      if (!seen.has(next)) q.push(next);
    }
  }
  return seen;
}

/** Nodes that consult a cache themselves before going to storage (cache-aside: app→cache and app→db). */
function cacheAsideNodes(graph: ArchitectureGraph, adj: Map<string, string[]>): Set<string> {
  const typeById = new Map(graph.nodes.map((n) => [n.id, n.type]));
  const result = new Set<string>();
  for (const [from, targets] of adj) {
    if (targets.some((to) => typeById.get(to) === 'cache_redis')) {
      result.add(from);
    }
  }
  return result;
}

function pathsHaveCacheBeforeDb(graph: ArchitectureGraph): boolean {
  const typeById = new Map(graph.nodes.map((n) => [n.id, n.type]));
  const adj = buildAdj(graph);
  const aside = cacheAsideNodes(graph, adj);
  const clients = graph.nodes
    .filter((n) => n.type === 'client_web' || n.type === 'client_mobile')
    .map((n) => n.id);
  if (clients.length === 0) {
    return hasType(graph.nodes, 'cache_redis', 'cdn');
  }

  // BFS tracking whether cache/cdn seen on path
  type State = { id: string; seenCache: boolean };
  const q: State[] = clients.map((id) => ({ id, seenCache: false }));
  const visited = new Set<string>();
  let reachedDbWithoutCache = false;
  let reachedDbWithCache = false;

  while (q.length > 0) {
    const { id, seenCache } = q.shift()!;
    const key = `${id}:${seenCache ? 1 : 0}`;
    if (visited.has(key)) continue;
    visited.add(key);

    const t = typeById.get(id);
    const nextCache =
      seenCache || t === 'cache_redis' || t === 'cdn' || aside.has(id);
    if (t === 'sql_db' || t === 'nosql_db') {
      if (nextCache) reachedDbWithCache = true;
      else reachedDbWithoutCache = true;
    }
    for (const next of adj.get(id) ?? []) {
      q.push({ id: next, seenCache: nextCache });
    }
  }

  if (!reachedDbWithoutCache && !reachedDbWithCache) {
    return hasType(graph.nodes, 'cache_redis', 'cdn');
  }
  return reachedDbWithCache && !reachedDbWithoutCache;
}

function cacheOnAnyClientDbPath(graph: ArchitectureGraph): boolean {
  const typeById = new Map(graph.nodes.map((n) => [n.id, n.type]));
  const adj = buildAdj(graph);
  const aside = cacheAsideNodes(graph, adj);
  const clients = graph.nodes
    .filter((n) => n.type === 'client_web' || n.type === 'client_mobile')
    .map((n) => n.id);
  const q = clients.map((id) => ({ id, seenCache: false }));
  const visited = new Set<string>();
  while (q.length > 0) {
    const { id, seenCache } = q.shift()!;
    const key = `${id}:${seenCache ? 1 : 0}`;
    if (visited.has(key)) continue;
    visited.add(key);
    const t = typeById.get(id);
    const nextCache = seenCache || t === 'cache_redis' || t === 'cdn' || aside.has(id);
    if ((t === 'sql_db' || t === 'nosql_db') && nextCache) {
      return true;
    }
    for (const next of adj.get(id) ?? []) {
      q.push({ id: next, seenCache: nextCache });
    }
  }
  return false;
}

const CLIENT_TYPES: ReadonlySet<ComponentType> = new Set(['client_web', 'client_mobile']);
/** Where data lives or is handed off for later: a client that reaches none of these keeps nothing. */
const DATA_ROLES: ReadonlySet<string> = new Set(['store', 'cache', 'queue']);

/** Copies of the data a store keeps: SQL replication factor, NoSQL's fixed factor, or replicas. */
function dataCopies(node: ComponentNode): number {
  const reps = node.replicas ?? 1;
  if (node.config?.kind === 'sql_db') return Math.max(reps, node.config.replicationFactor);
  if (node.type === 'nosql_db') return Math.max(reps, NOSQL_REPLICATION_FACTOR);
  return reps;
}

/**
 * Path-only findings, independent of the load (AD-130): nodes no client reaches (UNREACHABLE, major) and
 * clients that reach no storage at all (NO_SINK, blocker). Both need a client on the drawing.
 */
export function analyzePaths(graph: ArchitectureGraph): ArchitectureFinding[] {
  const clients = graph.nodes.filter((n) => CLIENT_TYPES.has(n.type));
  if (clients.length === 0 || graph.nodes.length < 2) return [];
  const ids = new Set(graph.nodes.map((n) => n.id));
  const adj = new Map<string, string[]>();
  const add = (a: string, b: string) => (adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
  for (const e of graph.edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) continue;
    add(e.from, e.to);
    if (e.direction === 'bidirectional') add(e.to, e.from);
  }
  const seen = reachable(adj, clients.map((c) => c.id));
  const findings: ArchitectureFinding[] = [];
  const orphans = graph.nodes.filter((n) => !CLIENT_TYPES.has(n.type) && !seen.has(n.id));
  if (orphans.length > 0) {
    const names = orphans.map(nameOf).join(', ');
    findings.push(
      finding(
        'UNREACHABLE',
        'major',
        orphans.map((n) => n.id),
        `Nenhum cliente chega a ${names} seguindo as setas: ${orphans.length} peça(s) paga(s) que não recebe(m) tráfego.`,
        `No client reaches ${names} by following the arrows: ${orphans.length} paid ${orphans.length === 1 ? 'piece that gets' : 'pieces that get'} no traffic.`,
      ),
    );
  }
  const data = graph.nodes.filter((n) => DATA_ROLES.has(profileOf(n.type)?.role ?? ''));
  // Fires when storage exists but no client reaches it, or when the clients send nothing anywhere; a design
  // with no storage on purpose (a media relay) and arrows that flow is left alone.
  const clientsSilent = clients.every((c) => (adj.get(c.id)?.length ?? 0) === 0);
  if ((data.length > 0 && !data.some((n) => seen.has(n.id))) || clientsSilent) {
    findings.push(
      finding(
        'NO_SINK',
        'blocker',
        clients.map((c) => c.id),
        `O cliente não chega a nenhum banco, cache ou fila seguindo as setas (${data.length} no canvas): nenhum pedido é guardado nem respondido com dados.`,
        `The client reaches no database, cache or queue by following the arrows (${data.length} on the canvas): no request is stored or answered with data.`,
      ),
    );
  }
  findings.push(...readReplicaWrites(graph));
  return findings;
}

function acceptsWrites(node: ComponentNode): boolean {
  const c = node.config;
  if (c?.kind !== 'sql_db' && c?.kind !== 'nosql_db') return true;
  return c.accessPattern !== 'read' && c.topologyRole !== 'replica';
}

/** Services that write only into read-only replicas: the engine fails those writes (AD-130). */
function readReplicaWrites(graph: ArchitectureGraph): ArchitectureFinding[] {
  if (graph.nodes.some((n) => !profileOf(n.type))) return [];
  const ctx = buildFlowContext(graph);
  const out: ArchitectureFinding[] = [];
  for (const node of graph.nodes) {
    if (roleOf(node) !== 'compute') continue;
    const edges = forwardEdges(ctx, node.id);
    const stores = edges.filter((e) => {
      const t = ctx.nodes.get(e.to);
      return t?.type === 'sql_db' || t?.type === 'nosql_db';
    });
    if (stores.length === 0) continue;
    if (stores.some((e) => acceptsWrites(ctx.nodes.get(e.to)!))) continue;
    if (hasOtherWriteOut(ctx, edges.filter((e) => !stores.includes(e)))) continue;
    const dbs = stores.map((e) => ctx.nodes.get(e.to)!);
    const names = dbs.map(nameOf).join(', ');
    out.push(
      finding(
        'WRITE_TO_READ_REPLICA',
        'blocker',
        [node.id, ...dbs.map((d) => d.id)],
        `${nameOf(node)} só grava em ${names}, que é réplica só de leitura: toda escrita que chega a ele falha.`,
        `${nameOf(node)} writes only to ${names}, a read-only replica: every write it receives fails.`,
      ),
    );
  }
  return out;
}

const MESSAGING_QUEUES: ReadonlySet<ComponentType> = new Set(['message_queue', 'kafka', 'pub_sub']);

/**
 * Dual write (AD-138): a service or worker that writes a database and publishes to a queue itself, in two
 * steps. When one of them fails the event is lost or published for an order that never existed. A relay
 * that reads the database (outbox / CDC) is the fix, so a service that only writes the database is fine.
 */
/** AD-165: a distributor that spreads a game server's inputs without knowing the match sends most of them to the wrong replica. */
function analyzeSessionMisroutes(graph: ArchitectureGraph): ArchitectureFinding[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  return sessionMisroutes(graph).map((m) => {
    const server = byId.get(m.gameServerId)!;
    const front = m.distributorIds.map((id) => nameOf(byId.get(id)!)).join(', ');
    const pct = Math.round(m.share * 100);
    return finding(
      'GAME_SESSION_MISROUTE',
      'major',
      [...m.distributorIds, server.id],
      `${front} espalha as entradas de ${nameOf(server)} sem saber a partida: com ${server.replicas} réplicas, ${pct}\u00a0% caem num servidor que não tem a partida e falham.`,
      `${front} spreads the inputs of ${nameOf(server)} without knowing the match: with ${server.replicas} replicas, ${pct}% land on a server that does not hold the match and fail.`,
    );
  });
}

export function analyzeDualWrites(graph: ArchitectureGraph, evaluation: SimulationEvaluation): ArchitectureFinding[] {
  if (graph.nodes.some((n) => !profileOf(n.type))) return [];
  const ctx = buildFlowContext(graph);
  const writes = (edgeId: string) => (evaluation.edgeRps[edgeId] ?? 0) > 0;
  const out: ArchitectureFinding[] = [];
  for (const node of graph.nodes) {
    const role = roleOf(node);
    if (role !== 'compute' && role !== 'consumer') continue;
    const edges = forwardEdges(ctx, node.id);
    const stores = edges.filter((e) => {
      const t = ctx.nodes.get(e.to)!;
      return (t.type === 'sql_db' || t.type === 'nosql_db') && acceptsWrites(t) && writes(e.id);
    });
    const queues = edges.filter((e) => MESSAGING_QUEUES.has(ctx.nodes.get(e.to)!.type) && writes(e.id));
    if (stores.length === 0 || queues.length === 0) continue;
    const db = ctx.nodes.get(stores[0]!.to)!;
    const queue = ctx.nodes.get(queues[0]!.to)!;
    out.push(
      finding(
        'DUAL_WRITE',
        'minor',
        [node.id, ...queues.map((e) => e.to)],
        `${nameOf(node)} grava em ${nameOf(db)} e publica em ${nameOf(queue)} em dois passos: se um falhar, o evento some ou sai um evento de algo que não foi gravado.`,
        `${nameOf(node)} writes ${nameOf(db)} and publishes to ${nameOf(queue)} in two steps: if one fails, the event is lost or an event goes out for something never stored.`,
      ),
    );
  }
  return out;
}

/**
 * Duplicate writes (AD-142): a service or worker that writes a database and gets the same write more than once
 * (a gateway retry, a queue redelivery) with no idempotency writes it again. Names the writer and who repeats.
 */
export function analyzeDuplicateWrites(graph: ArchitectureGraph, evaluation: SimulationEvaluation): ArchitectureFinding[] {
  const out: ArchitectureFinding[] = [];
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  for (const [id, dup] of Object.entries(evaluation.duplicateWrites ?? {})) {
    const node = byId.get(id);
    if (!node || dup.pct <= 0) continue;
    const repeaters = dup.sources.map((s) => byId.get(s)).filter((n): n is ComponentNode => n !== undefined);
    const who = repeaters.map(nameOf).join(', ');
    const perMinute = Math.max(1, Math.round(dup.rps * 60));
    const pct = dup.pct.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    const pctEn = dup.pct.toLocaleString('en-US', { maximumFractionDigits: 2 });
    out.push(
      finding(
        'DUPLICATE_WRITES',
        'minor',
        [node.id, ...repeaters.map((n) => n.id)],
        `${nameOf(node)} grava de novo o que ${who} repete: ${pct}\u00a0% das escritas saem em dobro (~${perMinute.toLocaleString('pt-BR')} por minuto). Sem idempotência, cada repetição vira uma escrita nova (num pagamento, uma cobrança a mais).`,
        `${nameOf(node)} writes again what ${who} repeats: ${pctEn}% of its writes happen twice (~${perMinute.toLocaleString('en-US')} a minute). With no idempotency, every repeat is a new write (in a payment, one more charge).`,
      ),
    );
  }
  return out;
}

const fmtSeconds = (s: number, locale: 'pt-BR' | 'en-US') => Math.max(1, Math.round(s)).toLocaleString(locale);

/**
 * AD-147: a queue whose lag grows at the simulated load. Nothing is refused (the consumers pull at their pace), but
 * every message waits longer each second: at a steady load the design does not keep up.
 */
export function analyzeQueueLag(graph: ArchitectureGraph, evaluation: SimulationEvaluation): ArchitectureFinding[] {
  if (graph.nodes.some((n) => !profileOf(n.type))) return [];
  const ctx = buildFlowContext(graph);
  const out: ArchitectureFinding[] = [];
  for (const id of evaluation.backingUp ?? []) {
    const queue = ctx.nodes.get(id);
    if (!queue || roleOf(queue) !== 'queue') continue;
    const all = forwardEdges(ctx, id).map((e) => ctx.nodes.get(e.to)!).filter((n) => roleOf(n) !== 'sink' && roleOf(n) !== 'queue');
    // the ones falling behind: held at full pace, over capacity or down (a fast subscriber of a topic is not to blame)
    const behind = all.filter((n) => evaluation.atPace?.includes(n.id) || evaluation.nodes[n.id] === 'hot');
    const consumers = behind.length > 0 ? behind : all;
    const lag = evaluation.runtime[id]?.queueLagSeconds ?? 0;
    const names = consumers.length > 0 ? consumers.map(nameOf).join(', ') : '';
    const partitioned = queue.type === 'kafka' && consumers.some((c) => (evaluation.reasonCodes[c.id]?.code ?? '') === 'consumer-partitions');
    const stores = [...new Set(consumers.flatMap((c) => (evaluation.pacedBy?.[c.id] ? [evaluation.pacedBy[c.id]!] : [])))].map((s) => ctx.nodes.get(s)!);
    const storeNames = stores.map(nameOf).join(', ');
    const fixPt = stores.length > 0
      ? `Quem segura é ${storeNames}, no limite de escrita: dê capacidade a ele (shards, partições); mais consumidores não drenam mais rápido.`
      : partitioned ? 'Dê mais partições ao tópico (cada partição é lida por um consumidor do grupo).' : 'Dê réplicas ou concorrência aos consumidores.';
    const fixEn = stores.length > 0
      ? `What holds them back is ${storeNames}, at its write limit: give it capacity (shards, partitions); more consumers will not drain faster.`
      : partitioned ? 'Give the topic more partitions (each partition is read by one consumer of the group).' : 'Give the consumers more replicas or concurrency.';
    out.push(
      finding(
        'QUEUE_LAG',
        'major',
        [id, ...consumers.map((c) => c.id), ...stores.map((s) => s.id)],
        `${nameOf(queue)} acumula: chega mais do que ${names || 'os consumidores'} consegue(m) puxar no ritmo máximo. Nada é recusado, mas o lag passa de ${fmtSeconds(lag, 'pt-BR')} s em 1 minuto e não para de crescer. ${fixPt}`,
        `${nameOf(queue)} is backing up: more arrives than ${names || 'the consumers'} can pull at full pace. Nothing is refused, but the lag goes past ${fmtSeconds(lag, 'en-US')} s within a minute and keeps growing. ${fixEn}`,
      ),
    );
  }
  return out;
}

/**
 * AD-147: reads (requests that wait for an answer) going into a queue. A queue is for work that may finish later;
 * whoever asks waits for the backlog and the consumer, so the read path should reach a service or a cache directly.
 */
export function analyzeSyncThroughQueue(graph: ArchitectureGraph, evaluation: SimulationEvaluation): ArchitectureFinding[] {
  if (graph.nodes.some((n) => !profileOf(n.type)) || (graph.simulation?.readRatio ?? 0) <= 0) return [];
  const ctx = buildFlowContext(graph);
  const out: ArchitectureFinding[] = [];
  for (const queue of graph.nodes) {
    if (roleOf(queue) !== 'queue' || queue.type === 'outbox_relay') continue;
    const feeders = (ctx.incoming.get(queue.id) ?? []).filter((e) => !ctx.backEdges.has(e.id)).map((e) => ctx.nodes.get(e.from)!);
    const syncFeeders = feeders.filter((f) => ['source', 'distributor', 'edge_cache'].includes(roleOf(f)));
    if (syncFeeders.length === 0 || (evaluation.runtime[queue.id]?.servedRps ?? 0) <= 0) continue;
    const lag = evaluation.runtime[queue.id]?.queueLagSeconds ?? 0;
    const waitPt = lag > 0 ? ` (hoje ~${fmtSeconds(lag, 'pt-BR')} s de lag)` : '';
    const waitEn = lag > 0 ? ` (~${fmtSeconds(lag, 'en-US')} s of lag right now)` : '';
    out.push(
      finding(
        'SYNC_THROUGH_QUEUE',
        'major',
        [queue.id, ...syncFeeders.map((f) => f.id)],
        `As leituras que passam por ${syncFeeders.map(nameOf).join(', ')} entram em ${nameOf(queue)}: quem espera uma resposta espera a fila andar${waitPt} e o consumidor processar. Fila é para trabalho que pode terminar depois; leve as leituras direto a um serviço ou cache.`,
        `Reads going through ${syncFeeders.map(nameOf).join(', ')} enter ${nameOf(queue)}: whoever waits for an answer waits for the queue to move${waitEn} and for the consumer to process it. A queue is for work that may finish later; send reads straight to a service or a cache.`,
      ),
    );
  }
  return out;
}

/**
 * Deterministic topology / workload findings (AD-031). Educational rules, not CAP simulation.
 */
export function analyzeTopology(
  graph: ArchitectureGraph,
  evaluation?: SimulationEvaluation,
  options: { problemId?: string } = {},
): ArchitectureFinding[] {
  const normalized = normalizeGraph(graph);
  const sim = normalized.simulation!;
  const evalResult = evaluation ?? evaluateSimulation(normalized);
  const findings: ArchitectureFinding[] = [];
  const readFrac = sim.readRatio / 100;
  const writeFrac = 1 - readFrac;
  const ingress = resolveIngressRps(sim);
  const writeRps = resolveWorkload(sim).writeRps;
  const targetAvail = sim.targetAvailability ?? 99.0;
  const legacyRules = sim.engineRules === 'v3';

  // BOTTLENECK from pressure
  for (const node of normalized.nodes) {
    if (evalResult.nodes[node.id] === 'hot') {
      findings.push(
        finding(
          'BOTTLENECK',
          'blocker',
          [node.id],
          `${nameOf(node)} está acima da capacidade sob a carga simulada.`,
          `${nameOf(node)} is over capacity under the simulated load.`,
        ),
      );
    }
  }

  // QUEUE_BACKLOG — warn pressure teaches interview "queueing" before hard bottleneck
  // AD-147: a queue backing up and the consumers it holds at full pace get QUEUE_LAG instead
  const backingUp = new Set([...(evalResult.backingUp ?? []), ...(evalResult.atPace ?? [])]);
  for (const node of normalized.nodes) {
    // AD-150: monitoring and logging past capacity only sample; no request queues on them
    const sampling = evalResult.reasonCodes?.[node.id]?.code === 'observability-sampled';
    if (evalResult.nodes[node.id] === 'warn' && !backingUp.has(node.id) && !sampling) {
      findings.push(
        finding(
          'QUEUE_BACKLOG',
          'major',
          [node.id],
          `${nameOf(node)} está perto da capacidade (queueing) — latência sobe antes do colapso.`,
          `${nameOf(node)} is near capacity (queueing) — latency rises before collapse.`,
        ),
      );
    }
  }

  // HOT_PARTITION — SQL key skew under hot pressure
  for (const node of normalized.nodes) {
    if (evalResult.nodes[node.id] !== 'hot') continue;
    if (node.config?.kind !== 'sql_db') continue;
    if ((node.config.keySkew ?? 0) < 40) continue;
    findings.push(
      finding(
        'HOT_PARTITION',
        'major',
        [node.id],
        `${nameOf(node)} com keySkew=${node.config.keySkew}% sob carga — partição quente (celebrity key).`,
        `${nameOf(node)} with keySkew=${node.config.keySkew}% under load — hot partition (celebrity key).`,
      ),
    );
  }

  // SPOF: critical types with one copy and no peer of same type (AD-130: a database counts its replication factor)
  for (const node of normalized.nodes) {
    if (!CRITICAL_SPOF_TYPES.has(node.type) && (legacyRules || !SELF_RUN_SPOF_TYPES.has(node.type))) continue;
    if (!legacyRules && MANAGED_NOT_SPOF.has(node.type)) continue;
    const reps = dataCopies(node);
    const peers = normalized.nodes.filter((n) => n.type === node.type && n.id !== node.id);
    if (reps <= 1 && peers.length === 0) {
      findings.push(
        finding(
          'SPOF',
          'major',
          [node.id],
          `${nameOf(node)} com 1 réplica é um single point of failure.`,
          `${nameOf(node)} with 1 replica is a single point of failure.`,
        ),
      );
    }
  }

  // MISSING_CACHE
  const hasDb = hasType(normalized.nodes, 'sql_db', 'nosql_db');
  const hasCache = hasType(normalized.nodes, 'cache_redis', 'cdn');
  if (readFrac >= 0.7 && hasDb && !hasCache) {
    const dbs = nodesOf(normalized.nodes, 'sql_db', 'nosql_db');
    findings.push(
      finding(
        'MISSING_CACHE',
        'major',
        dbs.map((d) => d.id),
        'Carga majoritariamente de leitura sem cache/CDN no caminho até o banco.',
        'Read-heavy workload with no cache/CDN on the path to the database.',
      ),
    );
  } else if (readFrac >= 0.7 && hasDb && hasCache && !pathsHaveCacheBeforeDb(normalized)) {
    const dbs = nodesOf(normalized.nodes, 'sql_db', 'nosql_db');
    findings.push(
      finding(
        'MISSING_CACHE',
        'major',
        dbs.map((d) => d.id),
        'Há caminho client→DB sem passar por cache/CDN (leituras batem no banco).',
        'A client→DB path bypasses cache/CDN (reads hit the database).',
      ),
    );
  }

  // CACHE_OFF_PATH
  if (hasCache && hasDb && !cacheOnAnyClientDbPath(normalized)) {
    const caches = nodesOf(normalized.nodes, 'cache_redis', 'cdn');
    findings.push(
      finding(
        'CACHE_OFF_PATH',
        'major',
        caches.map((c) => c.id),
        'Cache/CDN existe mas não está em nenhum caminho client→DB.',
        'Cache/CDN exists but is not on any client→DB path.',
      ),
    );
  }

  // MISSING_MQ
  const hasMq = hasType(normalized.nodes, 'message_queue', 'kafka', 'pub_sub', 'worker');
  const hasSyncAppDb = normalized.edges.some((e) => {
    const from = normalized.nodes.find((n) => n.id === e.from);
    const to = normalized.nodes.find((n) => n.id === e.to);
    return (
      !!from &&
      !!to &&
      (from.type === 'app_server' || from.type === 'microservice') &&
      (to.type === 'sql_db' || to.type === 'nosql_db')
    );
  });
  // AD-130: only when a store written synchronously is under pressure — 1,160 sync writes/s into a store
  // that keeps up (the shortener) is the right design, not a missing queue.
  const syncWrittenStores = normalized.edges.flatMap((e) => {
    const from = normalized.nodes.find((n) => n.id === e.from);
    const to = normalized.nodes.find((n) => n.id === e.to);
    return from && to && (from.type === 'app_server' || from.type === 'microservice') && (to.type === 'sql_db' || to.type === 'nosql_db') ? [to.id] : [];
  });
  const writesHurt = syncWrittenStores.some((id) => evalResult.nodes[id] === 'warn' || evalResult.nodes[id] === 'hot');
  if ((writeFrac >= 0.4 || writeRps >= 500) && hasSyncAppDb && !hasMq && writesHurt) {
    findings.push(
      finding(
        'MISSING_MQ',
        'major',
        nodesOf(normalized.nodes, 'sql_db', 'nosql_db').map((d) => d.id),
        'Muitas escritas síncronas app→DB sem fila/worker — risco de gargalo e acoplamento.',
        'Heavy synchronous app→DB writes with no queue/worker — bottleneck and coupling risk.',
      ),
    );
  }

  // NO_LB
  const apps = nodesOf(normalized.nodes, 'app_server', 'microservice');
  const totalAppReps = apps.reduce((s, a) => s + (a.replicas ?? 1), 0);
  const hasLb = hasType(normalized.nodes, 'load_balancer', 'api_gateway');
  if (totalAppReps >= 2 && !hasLb) {
    findings.push(
      finding(
        'NO_LB',
        'major',
        apps.map((a) => a.id),
        'Várias réplicas de app sem Load Balancer / API Gateway.',
        'Multiple app replicas without a Load Balancer / API Gateway.',
      ),
    );
  }

  // SINGLE_PRIMARY
  if (targetAvail >= 99.9) {
    for (const node of normalized.nodes) {
      if (node.type !== 'sql_db' && node.type !== 'nosql_db') continue;
      const role =
        node.config?.kind === 'sql_db' || node.config?.kind === 'nosql_db'
          ? node.config.topologyRole
          : 'primary';
      const rf = node.config?.kind === 'sql_db' ? node.config.replicationFactor : node.config?.kind === 'nosql_db' ? NOSQL_REPLICATION_FACTOR : 1;
      if ((role === 'primary' || role === 'standalone') && rf <= 1 && (node.replicas ?? 1) <= 1) {
        findings.push(
          finding(
            'SINGLE_PRIMARY',
            'major',
            [node.id],
            `Disponibilidade alvo ${targetAvail}% com primary único (RF=1) — falha = downtime.`,
            `Target availability ${targetAvail}% with a single primary (RF=1) — failure means downtime.`,
          ),
        );
      }
    }
  }

  // CONSISTENCY_RISK
  for (const node of normalized.nodes) {
    if (node.config?.kind === 'nosql_db' && node.config.consistency === 'one' && targetAvail >= 99.9) {
      findings.push(
        finding(
          'CONSISTENCY_RISK',
          'minor',
          [node.id],
          'NoSQL consistency=one com meta de alta disponibilidade — risco de ler dados stale/perdidos.',
          'NoSQL consistency=one with a high-availability target — stale/lost-read risk.',
        ),
      );
    }
    if (
      node.config?.kind === 'sql_db' &&
      node.config.consistency === 'strong' &&
      node.config.replicationFactor > 1 &&
      targetAvail >= 99.99
    ) {
      findings.push(
        finding(
          'CONSISTENCY_RISK',
          'minor',
          [node.id],
          'Strong consistency + várias réplicas sob disponibilidade muito alta — latência de sync pode sofrer.',
          'Strong consistency + multiple replicas under very high availability — sync latency may suffer.',
        ),
      );
    }
  }

  // OVERPROVISION
  const expensive = nodesOf(normalized.nodes, 'cdn', 'search_engine', 'kafka');
  if (ingress < 100 && expensive.length >= 3) {
    findings.push(
      finding(
        'OVERPROVISION',
        'minor',
        expensive.map((n) => n.id),
        'Carga baixa com CDN + Search + Event Log — possível over-engineering / custo alto.',
        'Low load with CDN + Search + Event Log — possible over-engineering / high cost.',
      ),
    );
  }

  // AD-138: dual write points at the Outbox Relay, so it is only named where the player already has that rune.
  if (runeAvailableIn('outbox_relay', options.problemId)) findings.push(...analyzeDualWrites(normalized, evalResult));
  // AD-142: duplicates only where the problem asks for exactly-once writes, and in the Laboratório.
  if (duplicateWritesMatterIn(options.problemId)) findings.push(...analyzeDuplicateWrites(normalized, evalResult));
  findings.push(...analyzeSessionMisroutes(normalized));
  findings.push(...analyzeQueueLag(normalized, evalResult));
  findings.push(...analyzeSyncThroughQueue(normalized, evalResult));
  findings.push(...analyzePaths(normalized));

  // Deduplicate by code+nodeIds
  const seen = new Set<string>();
  return findings.filter((f) => {
    const key = `${f.code}:${f.nodeIds.slice().sort().join(',')}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export type { FindingCode };
