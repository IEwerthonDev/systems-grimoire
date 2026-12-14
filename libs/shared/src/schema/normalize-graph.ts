import {
  computeRpsPerReplica,
  DEFAULT_CLIENT_RTT_MS,
  DEFAULT_GAME_TICK_RATE,
  DEFAULT_PLAYERS_PER_MATCH,
  DEFAULT_VCPU,
  GAME_TICK_RATES,
  MAX_PLAYERS_PER_MATCH,
  MIN_PLAYERS_PER_MATCH,
  profileOf,
  TRAFFIC_TIER_RPS,
  VCPU_SIZES,
} from '../simulation/component-profiles';
import { MAX_CONFIG_RATE, MAX_INGRESS_RPS, MAX_REPLICAS } from '../simulation/traffic-scale';
import { MAX_WORKER_CONCURRENCY } from '../simulation/node-capacity';
import {
  cacheHitRate,
  cdnHitRate,
  DEFAULT_CACHE_TTL_SECONDS,
  percent1,
  type CacheWorkload,
} from '../simulation/cache-hit-rate';
import type { ComponentType } from './component-types';
import type {
  AccessPattern,
  ArchitectureGraph,
  CacheConfig,
  CacheEviction,
  CdnConfig,
  ComponentConfig,
  ComponentNode,
  ConnectionEdge,
  ConsistencyMode,
  EdgeIntent,
  DbTopologyRole,
  DeliveryGuarantee,
  FanOutRule,
  LbAlgorithm,
  MqDurability,
  NamedFlow,
  NosqlConsistency,
  NosqlModel,
  NotificationChannel,
  OutboxMode,
  RateLimitAlgorithm,
  RateLimitOverflow,
  RateLimitScope,
  SessionStore,
  SimulationSettings,
  StorageClass,
  StorageReplication,
} from './architecture-graph';
import { EDGE_INTENTS } from './architecture-graph';

export const DEFAULT_SIMULATION: SimulationSettings = {
  running: false,
  speed: 1,
  traffic: 1,
  readRatio: 80,
};

/** Maps traffic=1 → this many RPS when absolute workload fields are set. */
export const BASE_RPS = 200;

export const SANDBOX_PROBLEM_ID = '__sandbox__';

export function hasAbsoluteWorkload(sim: SimulationSettings): boolean {
  return (
    (sim.rps != null && sim.rps > 0) ||
    (sim.readRps != null && sim.readRps > 0) ||
    (sim.writeRps != null && sim.writeRps > 0)
  );
}

export function resolveIngressRps(sim: SimulationSettings): number {
  if (sim.rps != null && sim.rps > 0) {
    return sim.rps;
  }
  const read = sim.readRps ?? 0;
  const write = sim.writeRps ?? 0;
  if (read + write > 0) {
    return read + write;
  }
  return TRAFFIC_TIER_RPS[Math.round(sim.traffic)] ?? BASE_RPS * sim.traffic;
}

export interface ResolvedWorkload {
  rps: number;
  readRps: number;
  writeRps: number;
}

/** Total ingress and its read/write split, as the engine sees them. */
export function resolveWorkload(simulation: SimulationSettings): ResolvedWorkload {
  const sim = normalizeSimulation(simulation);
  const rps = resolveIngressRps(sim);
  if (hasAbsoluteWorkload(sim) && sim.readRps != null && sim.writeRps != null) {
    return { rps, readRps: sim.readRps, writeRps: sim.writeRps };
  }
  const readRps = Math.round((rps * sim.readRatio) / 100);
  return { rps, readRps, writeRps: rps - readRps };
}

export const DEFAULT_TARGET_AVAILABILITY = 99.9;

export interface EffectiveWorkload extends ResolvedWorkload {
  networkLatencyMs: number;
  targetAvailability: number;
  growthFactor: number;
}

/** The workload the engine runs with, filling unset fields with the engine defaults. */
export function resolveEffectiveWorkload(simulation: SimulationSettings): EffectiveWorkload {
  const sim = normalizeSimulation(simulation);
  return {
    ...resolveWorkload(sim),
    networkLatencyMs: sim.networkLatencyMs ?? DEFAULT_CLIENT_RTT_MS,
    targetAvailability: sim.targetAvailability ?? DEFAULT_TARGET_AVAILABILITY,
    growthFactor: sim.growthFactor ?? 1,
  };
}

/** Nearest traffic tier (1–5) for an ingress, on a log scale. */
export function trafficTierForRps(rps: number): number {
  let best = 1;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const [tier, tierRps] of Object.entries(TRAFFIC_TIER_RPS)) {
    const distance = Math.abs(Math.log(Math.max(rps, 1)) - Math.log(tierRps));
    if (distance < bestDistance) {
      bestDistance = distance;
      best = Number(tier);
    }
  }
  return best;
}

/**
 * Applies one control change (traffic slider, Reads vs Writes slider, RPS or Reads/s / Writes/s
 * fields) keeping total RPS and read ratio as the single source of truth.
 */
export function applySimulationChange(
  current: SimulationSettings | undefined,
  partial: Partial<SimulationSettings>,
): SimulationSettings {
  const base = normalizeSimulation(current);
  const next: SimulationSettings = { ...base, ...partial };
  const touchesSplit = partial.rps == null && (partial.readRps != null || partial.writeRps != null);

  if (touchesSplit) {
    const derived = resolveWorkload(base);
    const read = Math.max(0, partial.readRps ?? derived.readRps);
    const write = Math.max(0, partial.writeRps ?? derived.writeRps);
    const total = read + write;
    if (total > 0) {
      next.rps = total;
      next.readRps = read;
      next.writeRps = write;
      next.traffic = trafficTierForRps(total);
    }
    return normalizeSimulation(next);
  }

  let rps: number | undefined;
  if (partial.rps != null && partial.rps > 0) {
    rps = partial.rps;
  } else if (partial.traffic != null) {
    rps = TRAFFIC_TIER_RPS[clamp(Math.round(partial.traffic), 1, 5)];
  } else if (hasAbsoluteWorkload(base)) {
    rps = resolveIngressRps(base);
  }
  if (rps == null) {
    return normalizeSimulation(next);
  }
  next.rps = rps;
  delete next.readRps;
  delete next.writeRps;
  if (partial.traffic == null) {
    next.traffic = trafficTierForRps(rps);
  }
  return normalizeSimulation(next);
}

export const DEFAULT_CDN_TTL_SECONDS = 3600;
export const DEFAULT_MQ_PARTITION_COUNT = 3;
export const MAX_KAFKA_PARTITIONS = 1024;
export const DEFAULT_WS_FAN_OUT = 10_000;
export const DEFAULT_WS_CONNECTIONS_PER_REPLICA = 100_000;
export const MAX_WS_CONNECTIONS_PER_REPLICA = 1_000_000;
export const DEFAULT_CACHE_MEMORY_GB = 4;
export const MAX_CACHE_MEMORY_GB = 1024;
export const MAX_CACHE_TTL_SECONDS = 86_400;
const MAX_HIT_RATE_SCALE = 100;

function hitRateScaleOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value !== 1 ? Math.min(MAX_HIT_RATE_SCALE, value) : undefined;
}

function scaledPercent(rate: number, scale: number | undefined): number {
  return percent1(rate * (scale ?? 1));
}

/** A cache or CDN config with its hit rate set to `targetPct` through the runtime scale, so normalizing again keeps it. */
export function withHitRate<T extends CacheConfig | CdnConfig>(config: T, targetPct: number): T {
  const target = clamp(targetPct, 0, 100);
  if (config.hitRate <= 0) return config;
  return { ...config, hitRate: target, hitRateScale: ((config.hitRateScale ?? 1) * target) / config.hitRate };
}
export const DEFAULT_RETRY_BUDGET_PCT = 20;
export const MAX_RETRY_BUDGET_PCT = 1000;
export const DEFAULT_KAFKA_RETENTION_HOURS = 168;
export const DEFAULT_OUTBOX_POLL_MS = 500;
export const MIN_OUTBOX_POLL_MS = 50;
export const MAX_OUTBOX_POLL_MS = 60_000;

const LB_ALGORITHMS: readonly LbAlgorithm[] = ['round_robin', 'least_conn', 'ip_hash', 'session'];
const MQ_DURABILITIES: readonly MqDurability[] = ['memory', 'disk'];
const ACCESS_PATTERNS: readonly AccessPattern[] = ['read', 'write', 'read_write'];
const DB_TOPOLOGY_ROLES: readonly DbTopologyRole[] = ['primary', 'replica', 'standalone'];
const CACHE_EVICTIONS: readonly CacheEviction[] = ['lru', 'lfu', 'ttl'];
const CONSISTENCY_MODES: readonly ConsistencyMode[] = ['strong', 'eventual'];
const NOSQL_MODELS: readonly NosqlModel[] = ['document', 'kv', 'wide_column'];
const NOSQL_CONSISTENCY: readonly NosqlConsistency[] = ['one', 'quorum', 'all'];
const DELIVERIES: readonly DeliveryGuarantee[] = [
  'at_most_once',
  'at_least_once',
  'exactly_once',
];
const RATE_ALGOS: readonly RateLimitAlgorithm[] = [
  'token_bucket',
  'sliding_window',
  'fixed_window',
];
const RATE_SCOPES: readonly RateLimitScope[] = ['ip', 'user', 'global'];
const RATE_OVERFLOWS: readonly RateLimitOverflow[] = ['reject', 'wait'];
const STORAGE_CLASSES: readonly StorageClass[] = ['hot', 'cold'];
const STORAGE_REPLICATION: readonly StorageReplication[] = ['single_region', 'multi_region'];
const SESSION_STORES: readonly SessionStore[] = ['jwt', 'redis', 'sticky'];
const NOTIF_CHANNELS: readonly NotificationChannel[] = ['push', 'email', 'sms'];
const OUTBOX_MODES: readonly OutboxMode[] = ['log_tailing', 'polling'];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function resolveAccessPattern(value: unknown): AccessPattern {
  return pick(value, ACCESS_PATTERNS, 'read_write');
}

function resolveTopologyRole(value: unknown): DbTopologyRole {
  return pick(value, DB_TOPOLOGY_ROLES, 'primary');
}

function asRecord(config: ComponentConfig): Record<string, unknown> {
  return config as unknown as Record<string, unknown>;
}

function normalizeChannels(value: unknown): NotificationChannel[] {
  if (!Array.isArray(value) || value.length === 0) {
    return ['push'];
  }
  const next = value.filter(
    (c): c is NotificationChannel =>
      typeof c === 'string' && (NOTIF_CHANNELS as readonly string[]).includes(c),
  );
  return next.length > 0 ? next : ['push'];
}

export function defaultConfigForType(type: ComponentType, workload: CacheWorkload = {}): ComponentConfig | undefined {
  if (type === 'cache_redis') {
    return {
      kind: 'cache',
      hitRate: percent1(cacheHitRate({ maxMemoryGb: DEFAULT_CACHE_MEMORY_GB, ttlSeconds: DEFAULT_CACHE_TTL_SECONDS }, workload).hitRate),
      eviction: 'lru',
      maxMemoryGb: DEFAULT_CACHE_MEMORY_GB,
      ttlSeconds: DEFAULT_CACHE_TTL_SECONDS,
    };
  }
  if (type === 'cdn') {
    return {
      kind: 'cdn',
      hitRate: percent1(cdnHitRate(DEFAULT_CDN_TTL_SECONDS)),
      ttlSeconds: DEFAULT_CDN_TTL_SECONDS,
      edgeRegions: 8,
    };
  }
  if (type === 'sql_db') {
    return {
      kind: 'sql_db',
      shardCount: 1,
      partitioningStrategy: 'hash',
      keySkew: 0,
      accessPattern: 'read_write',
      topologyRole: 'primary',
      replicationFactor: 1,
      consistency: 'strong',
    };
  }
  if (type === 'nosql_db') {
    return {
      kind: 'nosql_db',
      accessPattern: 'read_write',
      topologyRole: 'primary',
      model: 'document',
      shardCount: 1,
      consistency: 'quorum',
    };
  }
  if (type === 'kafka') {
    return {
      kind: 'kafka',
      durability: 'disk',
      partitionCount: DEFAULT_MQ_PARTITION_COUNT,
      retentionHours: DEFAULT_KAFKA_RETENTION_HOURS,
      replicationFactor: 3,
    };
  }
  if (type === 'message_queue' || type === 'pub_sub') {
    return {
      kind: 'mq',
      durability: 'disk',
      partitionCount: DEFAULT_MQ_PARTITION_COUNT,
      delivery: 'at_least_once',
    };
  }
  if (type === 'websocket_gateway') {
    return { kind: 'ws', fanOutLimit: DEFAULT_WS_FAN_OUT, stickySessions: true };
  }
  if (type === 'load_balancer') {
    return { kind: 'lb', algorithm: 'round_robin', healthCheck: true };
  }
  if (type === 'rate_limiter') {
    return {
      kind: 'rate_limiter',
      algorithm: 'token_bucket',
      limitPerSec: 100,
      scope: 'user',
    };
  }
  if (type === 'api_gateway') {
    return {
      kind: 'api_gateway',
      authRequired: true,
      timeoutMs: 3000,
      retryMax: 1,
      retryBudgetPct: DEFAULT_RETRY_BUDGET_PCT,
    };
  }
  if (type === 'object_storage') {
    return {
      kind: 'object_storage',
      storageClass: 'hot',
      replication: 'multi_region',
    };
  }
  if (type === 'search_engine') {
    return {
      kind: 'search',
      shardCount: 3,
      replicaCount: 1,
      refreshIntervalSec: 1,
    };
  }
  if (type === 'auth_service') {
    return {
      kind: 'auth',
      tokenTtlSec: 3600,
      mfa: false,
      sessionStore: 'jwt',
    };
  }
  if (type === 'app_server' || type === 'microservice') {
    return {
      kind: 'compute',
      stateless: true,
      vcpu: DEFAULT_VCPU,
      maxRpsPerReplica: Math.round(computeRpsPerReplica(type, DEFAULT_VCPU) ?? profileOf(type).readCapacityRps),
    };
  }
  if (type === 'worker') {
    return { kind: 'worker', concurrency: 4, dlq: true };
  }
  if (type === 'notification') {
    return {
      kind: 'notification',
      channels: ['push', 'email'],
      dedupeWindowSec: 60,
    };
  }
  if (type === 'outbox_relay') {
    return { kind: 'outbox', mode: 'log_tailing', pollIntervalMs: DEFAULT_OUTBOX_POLL_MS };
  }
  if (type === 'game_server') {
    return { kind: 'game_server', tickRate: DEFAULT_GAME_TICK_RATE, playersPerMatch: DEFAULT_PLAYERS_PER_MATCH, vcpu: DEFAULT_VCPU };
  }
  return undefined;
}

function normalizeConfig(node: ComponentNode, workload: CacheWorkload): ComponentConfig | undefined {
  const fallback = defaultConfigForType(node.type, workload);
  const raw = node.config;
  if (!raw) {
    return fallback;
  }

  // Migrate legacy kafka nodes that still carry mq kind
  if (node.type === 'kafka' && raw.kind === 'mq') {
    const mq = raw;
    return {
      kind: 'kafka',
      durability: pick(mq.durability, MQ_DURABILITIES, 'disk'),
      partitionCount: clamp(Math.round(mq.partitionCount), 1, 256),
      retentionHours: DEFAULT_KAFKA_RETENTION_HOURS,
      replicationFactor: 3,
    };
  }

  if (raw.kind === 'cache') {
    const r = asRecord(raw);
    const maxMemoryGb = clamp(Math.round(typeof r.maxMemoryGb === 'number' ? r.maxMemoryGb : DEFAULT_CACHE_MEMORY_GB), 1, MAX_CACHE_MEMORY_GB);
    const ttlSeconds = clamp(Math.round(typeof r.ttlSeconds === 'number' ? r.ttlSeconds : DEFAULT_CACHE_TTL_SECONDS), 1, MAX_CACHE_TTL_SECONDS);
    const hitRateScale = hitRateScaleOf(r.hitRateScale);
    return {
      kind: 'cache',
      hitRate: scaledPercent(cacheHitRate({ maxMemoryGb, ttlSeconds }, workload).hitRate, hitRateScale),
      eviction: pick(r.eviction, CACHE_EVICTIONS, 'lru'),
      maxMemoryGb,
      ttlSeconds,
      ...(r.geoIndex === true ? { geoIndex: true } : {}),
      ...(hitRateScale != null ? { hitRateScale } : {}),
    };
  }

  if (raw.kind === 'cdn') {
    const r = asRecord(raw);
    const ttlRaw =
      typeof r.ttlSeconds === 'number' ? r.ttlSeconds : DEFAULT_CDN_TTL_SECONDS;
    const ttlSeconds = clamp(Math.round(ttlRaw), 1, 86_400);
    const hitRateScale = hitRateScaleOf(r.hitRateScale);
    return {
      kind: 'cdn',
      hitRate: scaledPercent(cdnHitRate(ttlSeconds), hitRateScale),
      ttlSeconds,
      edgeRegions: clamp(
        Math.round(typeof r.edgeRegions === 'number' ? r.edgeRegions : 8),
        1,
        200,
      ),
      ...(hitRateScale != null ? { hitRateScale } : {}),
    };
  }

  if (raw.kind === 'sql_db') {
    const r = asRecord(raw);
    return {
      kind: 'sql_db',
      shardCount: clamp(Math.round(raw.shardCount), 1, 256),
      partitioningStrategy: raw.partitioningStrategy,
      partitionKey: raw.partitionKey,
      keySkew: clamp(raw.keySkew, 0, 100),
      accessPattern: resolveAccessPattern(r.accessPattern),
      topologyRole: resolveTopologyRole(r.topologyRole),
      replicationFactor: clamp(
        Math.round(typeof r.replicationFactor === 'number' ? r.replicationFactor : 1),
        1,
        9,
      ),
      consistency: pick(r.consistency, CONSISTENCY_MODES, 'strong'),
      ...(r.backupPitr === true ? { backupPitr: true } : {}),
      ...(r.readYourWrites === true ? { readYourWrites: true } : {}),
    };
  }

  if (raw.kind === 'nosql_db') {
    const r = asRecord(raw);
    return {
      kind: 'nosql_db',
      accessPattern: resolveAccessPattern(r.accessPattern),
      topologyRole: resolveTopologyRole(r.topologyRole),
      model: pick(r.model, NOSQL_MODELS, 'document'),
      shardCount: clamp(Math.round(typeof r.shardCount === 'number' ? r.shardCount : 1), 1, 256),
      consistency: pick(r.consistency, NOSQL_CONSISTENCY, 'quorum'),
      ...(r.backupPitr === true ? { backupPitr: true } : {}),
    };
  }

  if (raw.kind === 'mq') {
    const r = asRecord(raw);
    return {
      kind: 'mq',
      durability: pick(raw.durability, MQ_DURABILITIES, 'disk'),
      partitionCount: clamp(Math.round(raw.partitionCount), 1, 256),
      delivery: pick(r.delivery, DELIVERIES, 'at_least_once'),
    };
  }

  if (raw.kind === 'kafka') {
    return {
      kind: 'kafka',
      durability: pick(raw.durability, MQ_DURABILITIES, 'disk'),
      partitionCount: clamp(Math.round(raw.partitionCount), 1, MAX_KAFKA_PARTITIONS),
      retentionHours: clamp(Math.round(raw.retentionHours), 1, 8760),
      replicationFactor: clamp(Math.round(raw.replicationFactor), 1, 9),
    };
  }

  if (raw.kind === 'ws') {
    const r = asRecord(raw);
    return {
      kind: 'ws',
      fanOutLimit: clamp(Math.round(raw.fanOutLimit), 1, MAX_CONFIG_RATE),
      stickySessions: typeof r.stickySessions === 'boolean' ? r.stickySessions : true,
      ...(Number.isFinite(Number(r.connectionsPerReplica)) && Number(r.connectionsPerReplica) > 0
        ? { connectionsPerReplica: clamp(Math.round(Number(r.connectionsPerReplica)), 1_000, MAX_WS_CONNECTIONS_PER_REPLICA) }
        : {}),
      ...(r.reconnectBackoff === true ? { reconnectBackoff: true } : {}),
    };
  }

  if (raw.kind === 'lb') {
    const r = asRecord(raw);
    return {
      kind: 'lb',
      algorithm: pick(raw.algorithm, LB_ALGORITHMS, 'round_robin'),
      healthCheck: typeof r.healthCheck === 'boolean' ? r.healthCheck : true,
    };
  }

  if (raw.kind === 'rate_limiter') {
    return {
      kind: 'rate_limiter',
      algorithm: pick(raw.algorithm, RATE_ALGOS, 'token_bucket'),
      limitPerSec: clamp(Math.round(raw.limitPerSec), 1, MAX_CONFIG_RATE),
      scope: pick(raw.scope, RATE_SCOPES, 'user'),
      ...(pick(raw.overflow, RATE_OVERFLOWS, 'reject') === 'wait' ? { overflow: 'wait' as const } : {}),
    };
  }

  if (raw.kind === 'api_gateway') {
    return {
      kind: 'api_gateway',
      authRequired: Boolean(raw.authRequired),
      timeoutMs: clamp(Math.round(raw.timeoutMs), 50, 120_000),
      retryMax: clamp(Math.round(raw.retryMax), 0, 10),
      retryBudgetPct: clamp(Math.round(typeof raw.retryBudgetPct === 'number' && Number.isFinite(raw.retryBudgetPct) ? raw.retryBudgetPct : DEFAULT_RETRY_BUDGET_PCT), 0, MAX_RETRY_BUDGET_PCT),
      ...(raw.circuitBreaker === true ? { circuitBreaker: true } : {}),
    };
  }

  if (raw.kind === 'object_storage') {
    return {
      kind: 'object_storage',
      storageClass: pick(raw.storageClass, STORAGE_CLASSES, 'hot'),
      replication: pick(raw.replication, STORAGE_REPLICATION, 'multi_region'),
    };
  }

  if (raw.kind === 'search') {
    return {
      kind: 'search',
      shardCount: clamp(Math.round(raw.shardCount), 1, 256),
      replicaCount: clamp(Math.round(raw.replicaCount), 0, 9),
      refreshIntervalSec: clamp(Math.round(raw.refreshIntervalSec), 1, 3600),
    };
  }

  if (raw.kind === 'auth') {
    return {
      kind: 'auth',
      tokenTtlSec: clamp(Math.round(raw.tokenTtlSec), 60, 604_800),
      mfa: Boolean(raw.mfa),
      sessionStore: pick(raw.sessionStore, SESSION_STORES, 'jwt'),
    };
  }

  if (raw.kind === 'compute') {
    const typedVcpu = Number(raw.vcpu);
    const wanted = Number.isFinite(typedVcpu) && typedVcpu > 0 ? typedVcpu : DEFAULT_VCPU;
    const vcpu = VCPU_SIZES.find((size) => size >= wanted) ?? VCPU_SIZES[VCPU_SIZES.length - 1]!;
    return {
      kind: 'compute',
      stateless: Boolean(raw.stateless),
      vcpu,
      maxRpsPerReplica: Math.round(computeRpsPerReplica(node.type, vcpu) ?? profileOf(node.type).readCapacityRps),
      ...(raw.memoryLimit === true ? { memoryLimit: true } : {}),
      ...(raw.livenessProbe === true ? { livenessProbe: true } : {}),
      ...(raw.idempotency === true ? { idempotency: true } : {}),
    };
  }

  if (raw.kind === 'worker') {
    return {
      kind: 'worker',
      concurrency: clamp(Math.round(raw.concurrency), 1, MAX_WORKER_CONCURRENCY),
      dlq: Boolean(raw.dlq),
      ...(raw.idempotency === true ? { idempotency: true } : {}),
    };
  }

  if (raw.kind === 'notification') {
    return {
      kind: 'notification',
      channels: normalizeChannels(raw.channels),
      dedupeWindowSec: clamp(Math.round(raw.dedupeWindowSec), 0, 86_400),
    };
  }

  if (raw.kind === 'outbox') {
    const poll = Number(raw.pollIntervalMs);
    return {
      kind: 'outbox',
      mode: pick(raw.mode, OUTBOX_MODES, 'log_tailing'),
      pollIntervalMs: clamp(Math.round(Number.isFinite(poll) && poll > 0 ? poll : DEFAULT_OUTBOX_POLL_MS), MIN_OUTBOX_POLL_MS, MAX_OUTBOX_POLL_MS),
    };
  }

  if (raw.kind === 'game_server') {
    const tick = Number(raw.tickRate);
    const players = Number(raw.playersPerMatch);
    const typedVcpu = Number(raw.vcpu);
    const wanted = Number.isFinite(typedVcpu) && typedVcpu > 0 ? typedVcpu : DEFAULT_VCPU;
    return {
      kind: 'game_server',
      tickRate: GAME_TICK_RATES.includes(tick) ? tick : DEFAULT_GAME_TICK_RATE,
      playersPerMatch: clamp(Math.round(Number.isFinite(players) ? players : DEFAULT_PLAYERS_PER_MATCH), MIN_PLAYERS_PER_MATCH, MAX_PLAYERS_PER_MATCH),
      vcpu: VCPU_SIZES.find((size) => size >= wanted) ?? VCPU_SIZES[VCPU_SIZES.length - 1]!,
    };
  }

  return fallback;
}

/** `workload` feeds the derived fields (cache hit rate); without it the engine defaults apply. */
export function normalizeNode(node: ComponentNode, workload?: CacheWorkload | number): ComponentNode {
  const notes = node.implementationNotes ?? node.note;
  const config = normalizeConfig(node, typeof workload === 'object' && workload ? workload : {});
  const normalized: ComponentNode = {
    id: node.id,
    type: node.type,
    label: node.label,
    replicas: clamp(Math.round(node.replicas ?? 1), 1, MAX_REPLICAS),
    position: {
      x: node.position.x,
      y: node.position.y,
      ...(node.position.z !== undefined ? { z: node.position.z } : {}),
    },
  };

  if (notes !== undefined && notes.length > 0) {
    normalized.implementationNotes = notes;
  }
  if (config) {
    normalized.config = config;
  }

  return normalized;
}

function optionalPositive(value: unknown, max: number): number | undefined {
  if (value == null || value === '') {
    return undefined;
  }
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) {
    return undefined;
  }
  return clamp(n, 0, max);
}

export const MAX_FAN_OUT = 100_000_000;

function normalizeFanOut(raw: unknown): FanOutRule[] {
  if (!Array.isArray(raw)) return [];
  const rules: FanOutRule[] = [];
  const known = (v: unknown): v is ComponentType => typeof v === 'string' && profileOf(v as ComponentType) !== undefined;
  for (const item of raw.slice(0, 16)) {
    const r = (item ?? {}) as Record<string, unknown>;
    const factor = Number(r.factor);
    if (!known(r.from) || !known(r.to) || !Number.isFinite(factor) || factor <= 0) continue;
    rules.push({ from: r.from, to: r.to, factor: clamp(factor, 1, MAX_FAN_OUT) });
  }
  return rules;
}

function normalizeFlows(raw: unknown): NamedFlow[] {
  if (!Array.isArray(raw)) return [];
  const flows: NamedFlow[] = [];
  const known = (v: unknown): v is ComponentType => typeof v === 'string' && profileOf(v as ComponentType) !== undefined;
  for (const item of raw.slice(0, 8)) {
    const r = (item ?? {}) as Record<string, unknown>;
    const share = Number(r.share);
    const readRatio = Number(r.readRatio);
    const entry = Array.isArray(r.entry) ? r.entry.filter(known).slice(0, 8) : [];
    if (typeof r.id !== 'string' || r.id.length === 0 || !Number.isFinite(share) || share <= 0 || entry.length === 0) continue;
    flows.push({
      id: r.id.slice(0, 32),
      share: clamp(share, 0, 1),
      readRatio: clamp(Number.isFinite(readRatio) ? readRatio : 50, 0, 100),
      entry,
    });
  }
  return flows;
}

export function normalizeSimulation(
  simulation?: Partial<SimulationSettings> | null,
): SimulationSettings {
  const readRpsIn = optionalPositive(simulation?.readRps, MAX_INGRESS_RPS);
  const writeRpsIn = optionalPositive(simulation?.writeRps, MAX_INGRESS_RPS);
  const rpsIn = optionalPositive(simulation?.rps, MAX_INGRESS_RPS);
  let readRatio = clamp(simulation?.readRatio ?? DEFAULT_SIMULATION.readRatio, 0, 100);
  const split = (readRpsIn ?? 0) + (writeRpsIn ?? 0);
  const splitMatchesTotal =
    split > 0 && (rpsIn == null || rpsIn === 0 || Math.abs(rpsIn - split) <= split * 1e-6);

  let rps = rpsIn;
  let readRps = readRpsIn;
  let writeRps = writeRpsIn;
  if (splitMatchesTotal) {
    if (rpsIn != null) rps = split;
    readRatio = clamp(Math.round((100 * (readRpsIn ?? 0)) / split), 0, 100);
  } else if (rpsIn != null && rpsIn > 0) {
    readRps = Math.round((rpsIn * readRatio) / 100);
    writeRps = rpsIn - readRps;
  }

  const result: SimulationSettings = {
    running: Boolean(simulation?.running),
    speed: clamp(simulation?.speed ?? DEFAULT_SIMULATION.speed, 1, 5),
    traffic: clamp(simulation?.traffic ?? DEFAULT_SIMULATION.traffic, 1, 5),
    readRatio,
  };

  if (rps != null) result.rps = rps;
  const concurrentUsers = optionalPositive(simulation?.concurrentUsers, 100_000_000);
  if (concurrentUsers != null) result.concurrentUsers = concurrentUsers;
  if (readRps != null) result.readRps = readRps;
  if (writeRps != null) result.writeRps = writeRps;
  const avgObjectKb = optionalPositive(simulation?.avgObjectKb, 1_000_000);
  if (avgObjectKb != null) result.avgObjectKb = avgObjectKb;
  const avgResponseKb = optionalPositive(simulation?.avgResponseKb, 1_000_000);
  if (avgResponseKb != null) result.avgResponseKb = avgResponseKb;
  const networkLatencyMs = optionalPositive(simulation?.networkLatencyMs, 60_000);
  if (networkLatencyMs != null) result.networkLatencyMs = networkLatencyMs;
  const bandwidthMbps = optionalPositive(simulation?.bandwidthMbps, 1_000_000);
  if (bandwidthMbps != null) result.bandwidthMbps = bandwidthMbps;
  const targetAvailability = optionalPositive(simulation?.targetAvailability, 100);
  if (targetAvailability != null) result.targetAvailability = targetAvailability;
  const growthFactor = optionalPositive(simulation?.growthFactor, 10_000);
  if (growthFactor != null) result.growthFactor = growthFactor;
  const dailyDataGb = optionalPositive(simulation?.dailyDataGb, 1_000_000);
  if (dailyDataGb != null) result.dailyDataGb = dailyDataGb;
  const workingSetKeys = optionalPositive(simulation?.workingSetKeys, 1_000_000_000_000);
  if (workingSetKeys != null && workingSetKeys >= 1) result.workingSetKeys = Math.round(workingSetKeys);
  const updatePct = optionalPositive(simulation?.updatePct, 100);
  if (updatePct != null && updatePct > 0) result.updatePct = updatePct;
  const excessShare = optionalPositive(simulation?.excessShare, 0.99);
  if (excessShare != null && excessShare > 0) result.excessShare = excessShare;
  const fanOut = normalizeFanOut(simulation?.fanOut);
  if (fanOut.length > 0) result.fanOut = fanOut;
  const flows = normalizeFlows(simulation?.flows);
  if (flows.length > 0) result.flows = flows;
  if (simulation?.engineRules === 'v3') result.engineRules = 'v3';

  return result;
}

export function normalizeEdge(edge: ConnectionEdge): ConnectionEdge {
  const { intent, ...rest } = edge;
  return EDGE_INTENTS.includes(intent as EdgeIntent) ? { ...rest, intent } : { ...rest };
}

/**
 * Nodes a Load Balancer without health check sends traffic to (AD-149): it keeps routing to a dead replica, so their
 * copies do not cover for each other. Nothing else loses failover (a database promotes its replica on its own).
 * The Ultimato ruleset v3 (`engineRules: 'v3'`) knew one switch for the whole drawing: then every node is listed.
 */
export function blindLoadBalancerTargets(graph: ArchitectureGraph): Set<string> {
  const blind = graph.nodes.filter((n) => n.config?.kind === 'lb' && !n.config.healthCheck).map((n) => n.id);
  if (blind.length === 0) return new Set();
  if (graph.simulation?.engineRules === 'v3') return new Set(graph.nodes.map((n) => n.id));
  return new Set(graph.edges.filter((e) => blind.includes(e.from)).map((e) => e.to));
}

/**
 * A cache that writes through to a store (it fronts a store that takes writes and nobody feeding it writes that store
 * directly): writes update its entries in place instead of deleting them.
 */
function cacheWritesThrough(graph: ArchitectureGraph, cacheId: string): boolean {
  const takesWrites = (id: string) => {
    const n = graph.nodes.find((x) => x.id === id);
    if (n?.type !== 'sql_db' && n?.type !== 'nosql_db') return false;
    const c = n.config as { accessPattern?: string; topologyRole?: string } | undefined;
    return c?.accessPattern !== 'read' && c?.topologyRole !== 'replica';
  };
  const feeders = graph.edges.filter((e) => e.to === cacheId).map((e) => e.from);
  return graph.edges.some((e) => e.from === cacheId && takesWrites(e.to) && !feeders.some((f) => graph.edges.some((fe) => fe.from === f && fe.to === e.to)));
}

/**
 * The workload one cache sees (AD-156): updates of keys the reads use delete its entries, unless it writes through.
 * The Ultimato ruleset v3 knows no invalidation.
 */
export function cacheWorkloadFor(graph: ArchitectureGraph, nodeId: string): CacheWorkload {
  const simulation = normalizeSimulation(graph.simulation);
  const workload: CacheWorkload = { workingSetKeys: simulation.workingSetKeys, avgObjectKb: simulation.avgObjectKb };
  const node = graph.nodes.find((n) => n.id === nodeId);
  const updates = (simulation.updatePct ?? 0) / 100;
  if (node?.type !== 'cache_redis' || updates <= 0 || simulation.engineRules === 'v3' || cacheWritesThrough(graph, nodeId)) return workload;
  const { readRps, writeRps } = resolveWorkload(simulation);
  return { ...workload, invalidationsPerRead: readRps > 0 ? (updates * writeRps) / readRps : 0 };
}

/** Fill defaults for legacy graphs missing replicas / simulation / notes. */
export function normalizeGraph(graph: ArchitectureGraph): ArchitectureGraph {
  const simulation = normalizeSimulation(graph.simulation);
  const workload: CacheWorkload = { workingSetKeys: simulation.workingSetKeys, avgObjectKb: simulation.avgObjectKb };
  return {
    nodes: graph.nodes.map((node) => normalizeNode(node, node.type === 'cache_redis' ? cacheWorkloadFor(graph, node.id) : workload)),
    edges: graph.edges.map(normalizeEdge),
    simulation,
  };
}
