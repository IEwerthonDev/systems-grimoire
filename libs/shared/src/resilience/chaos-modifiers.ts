import type { ArchitectureGraph, ComponentNode, PressureLevel } from '../schema/architecture-graph';
import { blindLoadBalancerTargets, normalizeGraph } from '../schema/normalize-graph';
import { getChaosEvent } from './failure-catalog';
import { getMissionEvent, type DisasterId } from './mission-events';

export interface ChaosContext {
  eventId: DisasterId;
  targetNodeId?: string;
  /**
   * Strength of a scalable event: ingress multiplier of traffic_surge (default 5) and bot_swarm (4),
   * messages of celebrity_post (10M), seconds without writes of primary_failover (20).
   */
  magnitude?: number;
}

export interface ChaosEffects {
  /** 0 = node unreachable, 0.5 = half the fleet gone. */
  capacityMultiplierByNode: Record<string, number>;
  /** Service time multiplier (slow disk, CPU starvation, degraded instance). */
  serviceMultiplierByNode: Record<string, number>;
  /** Fraction of requests failing at the node itself. */
  errorRateByNode: Record<string, number>;
  ingressMultiplier: number;
  hitRateOverride: number | null;
  /** Extra round trip added to every client and origin hop. */
  extraRttMs: number;
  /** Packet loss per network hop; lost packets pay a TCP retransmission timeout. */
  hopLossRate: number;
  /** Whole region offline: only global edge services keep answering. */
  regionOutage: boolean;
  /** The extra ingress of the surge is excess traffic from a few keys (bot_swarm). */
  surgeIsExcess: boolean;
  /** Messages a single post adds to the fan-out connections (celebrity_post). */
  fanOutBurstMessages: number;
  /** Fraction of writes failing at the node (primary_failover); reads are untouched. */
  writeErrorRateByNode: Record<string, number>;
  /** Fraction of the reads served at the node that return data older than the last write (consistency, not availability). */
  staleReadRateByNode: Record<string, number>;
  /** Queues hold a depth limit: what the consumers cannot take goes back to the producer as 429 instead of piling up (backpressure). */
  boundedQueues: boolean;
  /** How long the outage lasts, in simulated seconds (primary_failover). */
  outageSeconds: number;
  targetNodeId: string | null;
  reasonEn: string;
  reasonPt: string;
}

const CLIENT_TYPES = new Set(['client_web', 'client_mobile']);

export function pickChaosTarget(
  graph: ArchitectureGraph,
  preferredId: string | undefined,
  pressure?: Record<string, PressureLevel>,
): string | null {
  const normalized = normalizeGraph(graph);
  if (normalized.nodes.length === 0) {
    return null;
  }
  if (preferredId && normalized.nodes.some((n) => n.id === preferredId)) {
    return preferredId;
  }
  if (pressure) {
    const hot = normalized.nodes.find((n) => pressure[n.id] === 'hot' && !CLIENT_TYPES.has(n.type));
    if (hot) {
      return hot.id;
    }
    const warn = normalized.nodes.find((n) => pressure[n.id] === 'warn' && !CLIENT_TYPES.has(n.type));
    if (warn) {
      return warn.id;
    }
  }
  const eligible = normalized.nodes.find((n) => !CLIENT_TYPES.has(n.type));
  return eligible?.id ?? normalized.nodes[0]?.id ?? null;
}

const MANAGED_MULTI_AZ = new Set([
  'dns',
  'cdn',
  'object_storage',
  'load_balancer',
  'api_gateway',
  'pub_sub',
  'serverless',
  'monitoring',
  'logging',
  'notification',
  'nosql_db',
  'waf',
]);

const REGION_SURVIVORS = new Set(['dns', 'cdn']);

function crashMultiplier(node: ComponentNode): number {
  const reps = Math.max(1, node.replicas ?? 1);
  if (reps <= 1) {
    return 0;
  }
  return (reps - 1) / reps;
}


function zoneLoss(node: ComponentNode): number {
  if (MANAGED_MULTI_AZ.has(node.type) || CLIENT_TYPES.has(node.type)) return 1;
  const c = node.config;
  if (c?.kind === 'sql_db') return c.replicationFactor > 1 ? (c.replicationFactor - 1) / c.replicationFactor : 0;
  if (c?.kind === 'kafka') return c.replicationFactor > 1 ? 1 - 1 / Math.min(3, c.replicationFactor) : 0;
  const reps = Math.max(1, node.replicas ?? 1);
  if (reps <= 1) return 0;
  return 1 - Math.ceil(reps / 3) / reps;
}

export const CORRUPTION_ERROR_UNPROTECTED = 0.08;
export const CORRUPTION_ERROR_PROTECTED = 0.001;

/**
 * Corruption is caught by checksums and undone from a backup with point-in-time recovery. Replicas copy the
 * corrupted data, so replication does not count; managed object storage checks every object on its own.
 */
export function corruptionProtected(node: ComponentNode): boolean {
  const c = node.config;
  if (c?.kind === 'sql_db' || c?.kind === 'nosql_db') return c.backupPitr === true;
  return node.type === 'object_storage';
}

function magnitudeOr(ctx: ChaosContext, fallback: number): number {
  return ctx.magnitude != null && ctx.magnitude > 0 ? ctx.magnitude : fallback;
}

function emptyEffects(reasonEn: string, reasonPt: string): ChaosEffects {
  return {
    capacityMultiplierByNode: {},
    serviceMultiplierByNode: {},
    errorRateByNode: {},
    ingressMultiplier: 1,
    hitRateOverride: null,
    extraRttMs: 0,
    hopLossRate: 0,
    regionOutage: false,
    surgeIsExcess: false,
    fanOutBurstMessages: 0,
    writeErrorRateByNode: {},
    staleReadRateByNode: {},
    boundedQueues: false,
    outageSeconds: 0,
    targetNodeId: null,
    reasonEn,
    reasonPt,
  };
}

export function resolveChaosEffects(
  graph: ArchitectureGraph,
  ctx: ChaosContext,
  pressure?: Record<string, PressureLevel>,
): ChaosEffects {
  const def = getChaosEvent(ctx.eventId) ?? getMissionEvent(ctx.eventId);
  if (!def) {
    return emptyEffects('Unknown failure', 'Falha desconhecida');
  }

  const normalized = normalizeGraph(graph);
  if (normalized.nodes.length === 0) {
    return emptyEffects('Empty graph', 'Grafo vazio');
  }

  const primary = normalized.nodes.find(
    (n) => (n.config?.kind === 'sql_db' || n.config?.kind === 'nosql_db') && n.config.topologyRole !== 'replica' && n.config.accessPattern !== 'read',
  );
  const targetId =
    def.scope !== 'targeted'
      ? null
      : ctx.eventId === 'primary_failover' && !ctx.targetNodeId
        ? primary?.id ?? null
        : pickChaosTarget(graph, ctx.targetNodeId, pressure);

  const target = targetId ? normalized.nodes.find((n) => n.id === targetId) : undefined;
  const fx = emptyEffects(def.descriptionEn, def.descriptionPt);
  fx.targetNodeId = targetId;
  const cap = fx.capacityMultiplierByNode;
  const slow = fx.serviceMultiplierByNode;
  const err = fx.errorRateByNode;
  const replicasOf = (n: ComponentNode) => Math.max(1, n.replicas ?? 1);
  const redundantData = (n: ComponentNode) =>
    (n.config?.kind === 'sql_db' && n.config.replicationFactor > 1) ||
    (n.config?.kind === 'kafka' && n.config.replicationFactor > 1) ||
    n.type === 'nosql_db' ||
    n.type === 'object_storage';

  switch (ctx.eventId) {
    case 'cpu_spike':
    case 'vm_cpu':
      if (target) {
        cap[target.id] = 0.5;
        slow[target.id] = 2;
      }
      break;
    case 'network_partition':
      if (target) {
        if (redundantData(target) || replicasOf(target) > 1) {
          cap[target.id] = target.config?.kind === 'sql_db' ? 1 : crashMultiplier(target);
          err[target.id] = target.config?.kind === 'sql_db' ? 0.005 : 0;
        } else {
          cap[target.id] = 0;
        }
      }
      break;
    case 'high_latency':
      fx.extraRttMs = 200;
      break;
    case 'connection_flap':
      if (target) err[target.id] = 0.2;
      break;
    case 'instance_crash':
    case 'host_hardware':
      if (target) {
        cap[target.id] = target.config?.kind === 'sql_db' && redundantData(target) ? 1 : crashMultiplier(target);
        if (target.config?.kind === 'sql_db' && redundantData(target)) err[target.id] = 0.005;
        if (replicasOf(target) > 1 && blindLoadBalancerTargets(normalized).has(target.id)) {
          err[target.id] = 1 / replicasOf(target);
        }
        // AD-165: the matches live in the memory of the replica that fell; a health check sends new matches elsewhere, never those
        if (target.type === 'game_server' && replicasOf(target) > 1) err[target.id] = 1 / replicasOf(target);
      }
      break;
    case 'cache_stampede':
      fx.hitRateOverride = 0;
      break;
    case 'traffic_surge':
      fx.ingressMultiplier = magnitudeOr(ctx, 5);
      break;
    case 'az_failure':
      for (const n of normalized.nodes) {
        const keep = zoneLoss(n);
        if (keep < 1) cap[n.id] = keep;
      }
      break;
    case 'dc_failure':
      fx.regionOutage = true;
      for (const n of normalized.nodes) {
        if (CLIENT_TYPES.has(n.type) || REGION_SURVIVORS.has(n.type)) continue;
        if (n.config?.kind === 'object_storage' && n.config.replication === 'multi_region') continue;
        cap[n.id] = 0;
      }
      break;
    case 'instance_slow':
      if (target) {
        const reps = replicasOf(target);
        const leastConn = normalized.nodes.some((n) => n.config?.kind === 'lb' && n.config.algorithm === 'least_conn');
        slow[target.id] = reps <= 1 ? 5 : leastConn ? 1 + 4 / (reps * 4) : 1 + 4 / reps;
        cap[target.id] = reps <= 1 ? 0.2 : 1 - 0.8 / reps;
      }
      break;
    case 'disk_failure':
      if (target) {
        if (redundantData(target) || replicasOf(target) > 1) {
          cap[target.id] = target.config?.kind === 'sql_db' ? 1 : crashMultiplier(target) || 0.5;
          err[target.id] = 0.002;
        } else {
          cap[target.id] = 0;
        }
      }
      break;
    case 'disk_corruption':
      if (target) err[target.id] = corruptionProtected(target) ? CORRUPTION_ERROR_PROTECTED : CORRUPTION_ERROR_UNPROTECTED;
      break;
    case 'storage_iops':
      if (target) {
        cap[target.id] = 0.35;
        slow[target.id] = 3;
      }
      break;
    case 'filesystem':
      if (target) {
        slow[target.id] = 2.5;
        err[target.id] = replicasOf(target) > 1 ? 0.05 / replicasOf(target) : 0.05;
      }
      break;
    case 'cross_region_loss':
      fx.extraRttMs = 120;
      fx.hopLossRate = 0.02;
      break;
    case 'packet_loss':
      fx.hopLossRate = 0.03;
      break;
    case 'celebrity_post':
      fx.fanOutBurstMessages = magnitudeOr(ctx, 10_000_000);
      break;
    case 'bot_swarm':
      fx.ingressMultiplier = Math.max(1, magnitudeOr(ctx, 4));
      fx.surgeIsExcess = true;
      break;
    case 'primary_failover':
      if (target) fx.writeErrorRateByNode[target.id] = 1;
      fx.outageSeconds = magnitudeOr(ctx, 20);
      break;
    default:
      break;
  }
  return fx;
}

/** Effects that change nothing: the identity of `composeChaosEffects`. */
export function neutralChaosEffects(): ChaosEffects {
  return emptyEffects('', '');
}

function mergeProduct(target: Record<string, number>, source: Record<string, number>): void {
  for (const [id, v] of Object.entries(source)) target[id] = (target[id] ?? 1) * v;
}

function mergeFailure(target: Record<string, number>, source: Record<string, number>): void {
  for (const [id, v] of Object.entries(source)) target[id] = 1 - (1 - (target[id] ?? 0)) * (1 - Math.min(1, Math.max(0, v)));
}

/** Several failures at once (AD-057): capacity and service multiply, failure rates combine as independent. */
export function composeChaosEffects(list: readonly ChaosEffects[]): ChaosEffects {
  if (list.length === 0) return neutralChaosEffects();
  if (list.length === 1) return list[0]!;
  const out = neutralChaosEffects();
  const hit: number[] = [];
  const en: string[] = [];
  const pt: string[] = [];
  for (const fx of list) {
    mergeProduct(out.capacityMultiplierByNode, fx.capacityMultiplierByNode);
    mergeProduct(out.serviceMultiplierByNode, fx.serviceMultiplierByNode);
    mergeFailure(out.errorRateByNode, fx.errorRateByNode);
    mergeFailure(out.writeErrorRateByNode, fx.writeErrorRateByNode);
    mergeFailure(out.staleReadRateByNode, fx.staleReadRateByNode);
    out.ingressMultiplier *= fx.ingressMultiplier;
    out.extraRttMs += fx.extraRttMs;
    out.hopLossRate = 1 - (1 - out.hopLossRate) * (1 - fx.hopLossRate);
    if (fx.hitRateOverride != null) hit.push(fx.hitRateOverride);
    out.regionOutage ||= fx.regionOutage;
    out.surgeIsExcess ||= fx.surgeIsExcess;
    out.boundedQueues ||= fx.boundedQueues;
    out.fanOutBurstMessages += fx.fanOutBurstMessages;
    out.outageSeconds = Math.max(out.outageSeconds, fx.outageSeconds);
    out.targetNodeId ??= fx.targetNodeId;
    if (fx.reasonEn) en.push(fx.reasonEn);
    if (fx.reasonPt) pt.push(fx.reasonPt);
  }
  out.hitRateOverride = hit.length > 0 ? Math.min(...hit) : null;
  out.reasonEn = en.join(' + ');
  out.reasonPt = pt.join(' + ');
  return out;
}

function scaleEach(source: Record<string, number>, f: (v: number) => number): Record<string, number> {
  return Object.fromEntries(Object.entries(source).map(([id, v]) => [id, f(v)]));
}

/** The same failure at intensity k (curse tiers: I = 0.5, II = 1, III = 1.5); k = 1 is the identity. */
export function scaleChaosEffects(fx: ChaosEffects, k: number): ChaosEffects {
  if (k === 1) return fx;
  return {
    ...fx,
    capacityMultiplierByNode: scaleEach(fx.capacityMultiplierByNode, (c) => Math.max(0, 1 - (1 - c) * k)),
    serviceMultiplierByNode: scaleEach(fx.serviceMultiplierByNode, (s) => Math.max(0, 1 + (s - 1) * k)),
    errorRateByNode: scaleEach(fx.errorRateByNode, (e) => Math.min(1, e * k)),
    writeErrorRateByNode: scaleEach(fx.writeErrorRateByNode, (e) => Math.min(1, e * k)),
    staleReadRateByNode: scaleEach(fx.staleReadRateByNode, (e) => Math.min(1, e * k)),
    ingressMultiplier: Math.max(0, 1 + (fx.ingressMultiplier - 1) * k),
    extraRttMs: fx.extraRttMs * k,
    hopLossRate: Math.min(1, fx.hopLossRate * k),
  };
}
