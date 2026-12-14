import type { ComponentType } from './component-types';

export interface Vec2 {
  x: number;
  y: number;
}

export type PartitioningStrategy = 'hash' | 'range' | 'geographic' | 'list';

export type PressureLevel = 'ok' | 'warn' | 'hot';

export type CacheEviction = 'lru' | 'lfu' | 'ttl';

export interface CacheConfig {
  kind: 'cache';
  /** Percent. Derived by normalizeGraph from memory, working set and TTL; never an input. */
  hitRate: number;
  /** Eviction policy — interview signal for cache design */
  eviction: CacheEviction;
  /** Memory per node in GB: decides how many keys fit, and the bill. */
  maxMemoryGb: number;
  /** Entry lifetime in seconds. Default 3600 via normalize. */
  ttlSeconds?: number;
  /** Geospatial index (cells / geohash) for proximity queries. */
  geoIndex?: boolean;
  /** Multiplier on the derived hit rate while something empties or warms the cache (curses, boons, chaos). */
  hitRateScale?: number;
}

export interface CdnConfig {
  kind: 'cdn';
  /** Percent. Derived by normalizeGraph from the TTL; never an input. */
  hitRate: number;
  /** Cache TTL at the edge (seconds). Default 3600 via normalize. */
  ttlSeconds: number;
  /** Approximate edge PoP / region count */
  edgeRegions: number;
  /** Multiplier on the derived hit rate while something empties the edge (curses, chaos). */
  hitRateScale?: number;
}

/** How the store is used in the design (CQRS / read replicas). */
export type AccessPattern = 'read' | 'write' | 'read_write';

/** Primary vs replica vs undifferentiated store. */
export type DbTopologyRole = 'primary' | 'replica' | 'standalone';

export type ConsistencyMode = 'strong' | 'eventual';

export interface SqlDbConfig {
  kind: 'sql_db';
  shardCount: number;
  partitioningStrategy: PartitioningStrategy;
  partitionKey?: string;
  keySkew: number;
  /** Defaults to read_write via normalizeGraph */
  accessPattern: AccessPattern;
  /** Defaults to primary via normalizeGraph */
  topologyRole: DbTopologyRole;
  /** Replica count for HA / read scale (1 = no extra replicas) */
  replicationFactor: number;
  consistency: ConsistencyMode;
  /** Page checksums plus backups with point-in-time recovery: what stops data corruption (replication copies it). */
  backupPitr?: boolean;
  /** Reads that follow a write of the same session go to the primary: no stale reads, more load on the primary. */
  readYourWrites?: boolean;
}

export type NosqlModel = 'document' | 'kv' | 'wide_column';
export type NosqlConsistency = 'one' | 'quorum' | 'all';

export interface NosqlDbConfig {
  kind: 'nosql_db';
  accessPattern: AccessPattern;
  topologyRole: DbTopologyRole;
  model: NosqlModel;
  shardCount: number;
  consistency: NosqlConsistency;
  /** Page checksums plus backups with point-in-time recovery: what stops data corruption (replication copies it). */
  backupPitr?: boolean;
}

export type MqDurability = 'memory' | 'disk';
export type DeliveryGuarantee = 'at_most_once' | 'at_least_once' | 'exactly_once';

export interface MqConfig {
  kind: 'mq';
  durability: MqDurability;
  partitionCount: number;
  delivery: DeliveryGuarantee;
}

export interface KafkaConfig {
  kind: 'kafka';
  durability: MqDurability;
  partitionCount: number;
  retentionHours: number;
  replicationFactor: number;
}

export interface WsConfig {
  kind: 'ws';
  fanOutLimit: number;
  stickySessions: boolean;
  /** Open connections one replica holds (BALANCEAMENTO §10 item 13); default 100,000. */
  connectionsPerReplica?: number;
  /** Clients reconnect with exponential backoff and jitter, and the gateway caps handshakes per second. */
  reconnectBackoff?: boolean;
}

/** `session`: routes each request by the match the matchmaker assigned, so a whole match lands on one game server (AD-165). */
export type LbAlgorithm = 'round_robin' | 'least_conn' | 'ip_hash' | 'session';

export interface LbConfig {
  kind: 'lb';
  algorithm: LbAlgorithm;
  healthCheck: boolean;
}

export type RateLimitAlgorithm = 'token_bucket' | 'sliding_window' | 'fixed_window';
export type RateLimitScope = 'ip' | 'user' | 'global';
/** What the limiter does with traffic above the limit: refuse with 429, or hold it in a waiting room and let it through at the limit. */
export type RateLimitOverflow = 'reject' | 'wait';

export interface RateLimiterConfig {
  kind: 'rate_limiter';
  algorithm: RateLimitAlgorithm;
  limitPerSec: number;
  scope: RateLimitScope;
  overflow?: RateLimitOverflow;
}

export interface ApiGatewayConfig {
  kind: 'api_gateway';
  authRequired: boolean;
  timeoutMs: number;
  retryMax: number;
  /** Retry budget: extra attempts allowed, in percent of the original traffic. Default 20 via normalize. */
  retryBudgetPct?: number;
  /** Circuit breaker: fails fast, at most 1 retry within a 10 % budget. Absent = off. */
  circuitBreaker?: boolean;
}

export type StorageClass = 'hot' | 'cold';
export type StorageReplication = 'single_region' | 'multi_region';

export interface ObjectStorageConfig {
  kind: 'object_storage';
  storageClass: StorageClass;
  replication: StorageReplication;
}

export interface SearchConfig {
  kind: 'search';
  shardCount: number;
  replicaCount: number;
  refreshIntervalSec: number;
}

export type SessionStore = 'jwt' | 'redis' | 'sticky';

export interface AuthConfig {
  kind: 'auth';
  tokenTtlSec: number;
  mfa: boolean;
  sessionStore: SessionStore;
}

export interface ComputeConfig {
  kind: 'compute';
  stateless: boolean;
  /** Instance size in vCPU (1–64, powers of two); it sets the RPS per replica and the bill. Default 4 via normalize. */
  vcpu?: number;
  /** Derived by normalizeGraph: vCPU × 1000 ÷ CPU ms per request. Never an input. */
  maxRpsPerReplica: number;
  /** Memory limit per instance: a leak kills one instance at its limit instead of starving the host. */
  memoryLimit?: boolean;
  /** Liveness probe: a stuck or killed instance is restarted without anyone noticing. */
  livenessProbe?: boolean;
  /** Idempotency (Idempotency-Key): a repeated key returns the saved response instead of writing again. Absent = off. */
  idempotency?: boolean;
}

export interface WorkerConfig {
  kind: 'worker';
  concurrency: number;
  dlq: boolean;
  /** Idempotent consumer: a message whose key was already processed is acknowledged without writing again. Absent = off. */
  idempotency?: boolean;
}

export type OutboxMode = 'log_tailing' | 'polling';

export interface OutboxConfig {
  kind: 'outbox';
  /** log_tailing reads the database log (CDC); polling queries the outbox table every `pollIntervalMs`. */
  mode: OutboxMode;
  pollIntervalMs: number;
}

/** Game server (AD-165): holds each match in memory and simulates it `tickRate` times per second. */
export interface GameServerConfig {
  kind: 'game_server';
  tickRate: number;
  playersPerMatch: number;
  /** Instance size in vCPU (powers of two); with the tick rate it sets how many matches fit in one replica. */
  vcpu: number;
}

export type NotificationChannel = 'push' | 'email' | 'sms';

export interface NotificationConfig {
  kind: 'notification';
  channels: NotificationChannel[];
  dedupeWindowSec: number;
}

export type ComponentConfig =
  | CacheConfig
  | CdnConfig
  | SqlDbConfig
  | NosqlDbConfig
  | MqConfig
  | KafkaConfig
  | WsConfig
  | LbConfig
  | RateLimiterConfig
  | ApiGatewayConfig
  | ObjectStorageConfig
  | SearchConfig
  | AuthConfig
  | ComputeConfig
  | WorkerConfig
  | NotificationConfig
  | OutboxConfig
  | GameServerConfig;

export interface ComponentNode {
  id: string;
  type: ComponentType;
  label: string;
  /** @deprecated Prefer implementationNotes */
  note?: string;
  implementationNotes?: string;
  /** Defaults to 1 via normalizeGraph */
  replicas?: number;
  config?: ComponentConfig;
  /** z optional for legacy 3D graphs; blueprint uses x/y only */
  position: { x: number; y: number; z?: number };
}

/** What a connection is for, beyond read/write: `celebrity` = read path for very large accounts kept out of fan-out. */
export type EdgeIntent = 'celebrity';
export const EDGE_INTENTS: readonly EdgeIntent[] = ['celebrity'];

export interface ConnectionEdge {
  id: string;
  from: string;
  to: string;
  direction: 'forward' | 'bidirectional';
  label?: string;
  intent?: EdgeIntent;
}

export interface SimulationSettings {
  running: boolean;
  speed: number;
  traffic: number;
  readRatio: number;
  /** Absolute ingress RPS (sandbox / advanced). When unset with read/write RPS, traffic drives load. */
  rps?: number;
  concurrentUsers?: number;
  readRps?: number;
  writeRps?: number;
  avgObjectKb?: number;
  avgResponseKb?: number;
  networkLatencyMs?: number;
  bandwidthMbps?: number;
  /** Target availability percent, e.g. 99.9 */
  targetAvailability?: number;
  /** Expected growth multiplier, e.g. 10 */
  growthFactor?: number;
  dailyDataGb?: number;
  /** Distinct keys the reads touch (N of the cache hit-rate law); default 100 million. */
  workingSetKeys?: number;
  /**
   * Percent of the writes (0–100) that change a key the reads already use (an update, not a new record). In a
   * cache-aside cache each one deletes the entry and the next read misses (AD-156). Default 0: writes only add records.
   */
  updatePct?: number;
  /** Fraction of the ingress (0–1) that is excess traffic from abusive keys; 429s on it stay out of the SLI. */
  excessShare?: number;
  /** Fan-out: each message on a connection between these types becomes `factor` messages. */
  fanOut?: FanOutRule[];
  /** Named flows: shares of the ingress that enter through given component types (position × order). */
  flows?: NamedFlow[];
  /**
   * Engine behaviour frozen with the Ultimato ruleset v3 (AD-083), so its runs replay the same: queues push every
   * message on and the consumer goes over capacity (before AD-147). Unset everywhere else.
   */
  engineRules?: 'v3';
}

/**
 * A named share of the ingress (BALANCEAMENTO §10 item 12). At the client, its traffic only takes the
 * connections whose target is one of `entry`; with no such connection it spreads over all of them.
 */
export interface NamedFlow {
  id: string;
  /** Fraction of the ingress, 0–1; shares are rescaled to sum 1. */
  share: number;
  /** Percent of reads in this flow, 0–100. */
  readRatio: number;
  entry: ComponentType[];
}

export interface FanOutRule {
  from: ComponentType;
  to: ComponentType;
  factor: number;
}

export type FindingCode =
  | 'SPOF'
  | 'MISSING_CACHE'
  | 'MISSING_MQ'
  | 'NO_LB'
  | 'SINGLE_PRIMARY'
  | 'CACHE_OFF_PATH'
  | 'CONSISTENCY_RISK'
  | 'BOTTLENECK'
  | 'OVERPROVISION'
  | 'HOT_PARTITION'
  | 'QUEUE_BACKLOG'
  /** A node no client reaches by following the arrows (AD-130). */
  | 'UNREACHABLE'
  /** The clients reach no storage at all: nothing is ever kept or answered from data (AD-130). */
  | 'NO_SINK'
  /** A service whose only databases are read-only replicas: every write it gets fails (AD-130). */
  | 'WRITE_TO_READ_REPLICA'
  /** A distributor with no session routing feeds a game server with more than one replica: inputs land on servers without the match (AD-165). */
  | 'GAME_SESSION_MISROUTE'
  /** A service writes the database and publishes to a queue in two separate steps (AD-138). */
  | 'DUAL_WRITE'
  /** A service or worker writes a database again when a retry or a redelivery repeats a write: no idempotency (AD-142). */
  | 'DUPLICATE_WRITES'
  /** A queue whose lag grows at the simulated load: its consumers, at full pace, take less than arrives (AD-147). */
  | 'QUEUE_LAG'
  /** Requests that wait for an answer (reads) go through a queue: the client waits for the lag and the consumer (AD-147). */
  | 'SYNC_THROUGH_QUEUE';

export type FindingSeverity = 'blocker' | 'major' | 'minor';

export interface ArchitectureFinding {
  code: FindingCode;
  severity: FindingSeverity;
  nodeIds: string[];
  reasonPt: string;
  reasonEn: string;
}

export interface ArchitectureGraph {
  nodes: ComponentNode[];
  edges: ConnectionEdge[];
  simulation?: SimulationSettings;
}
