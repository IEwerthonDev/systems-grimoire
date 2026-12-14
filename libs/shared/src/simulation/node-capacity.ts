import type { ComponentNode } from '../schema/architecture-graph';
import { computeRpsPerReplica, DEFAULT_VCPU, gameRpsPerReplica, OUTBOX_POLLING_CAPACITY_SHARE, profileOf, SERVERLESS_CONCURRENCY_LIMIT } from './component-profiles';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function configModifier(node: ComponentNode): number {
  const c = node.config;
  if (!c) return 1;
  switch (c.kind) {
    case 'mq': {
      const durability = c.durability === 'memory' ? 1.6 : 1;
      const partitions = Math.sqrt(Math.max(c.partitionCount, 1) / 3);
      const delivery = c.delivery === 'exactly_once' ? 0.6 : c.delivery === 'at_most_once' ? 1.15 : 1;
      return durability * partitions * delivery;
    }
    case 'kafka': {
      const durability = c.durability === 'memory' ? 1.3 : 1;
      const partitions = Math.sqrt(Math.max(c.partitionCount, 1) / 3);
      const acks = clamp(1.25 - c.replicationFactor * 0.08, 0.8, 1.2);
      return durability * partitions * acks;
    }
    case 'ws':
      return c.stickySessions ? 1 : 0.9;
    case 'nosql_db':
      return Math.max(c.shardCount, 1);
    case 'search':
      return Math.max(c.shardCount, 1);
    case 'object_storage':
      return c.storageClass === 'hot' ? 1 : 0.4;
    case 'cdn':
      return clamp(c.edgeRegions / 10, 0.3, 3);
    case 'outbox':
      return c.mode === 'polling' ? OUTBOX_POLLING_CAPACITY_SHARE : 1;
    default:
      return 1;
  }
}

/** Share of the traffic that lands on the hottest of `shards` when `skew` (0–1) of it follows one key: 1/S + skew × (1 − 1/S). */
export function hotShardShare(shards: number, skew: number): number {
  const s = Math.max(1, shards);
  return 1 / s + clamp(skew, 0, 1) * (1 - 1 / s);
}

/** Shards worth of capacity before the hottest one saturates: min(S, 1/h). One shard is never hurt by skew. */
export function effectiveShards(shards: number, skew: number): number {
  const s = Math.max(1, shards);
  return Math.min(s, 1 / hotShardShare(s, skew));
}

export interface CapacitySplit {
  readRps: number;
  writeRps: number;
}

/**
 * Per-operation capacity of the whole node (all replicas, shards and replicas of data). A serverless function scales
 * itself up to the account's concurrency limit, whatever the replicas say (AD-153); `legacy` (Ultimato ruleset v3)
 * keeps the old capacity per replica.
 */
export function capacityOf(node: ComponentNode, multiplier = 1, legacy = false): CapacitySplit {
  const profile = profileOf(node.type);
  if (node.type === 'serverless' && !legacy) {
    return {
      readRps: ((SERVERLESS_CONCURRENCY_LIMIT * 1000) / profile.readServiceMs) * multiplier,
      writeRps: ((SERVERLESS_CONCURRENCY_LIMIT * 1000) / profile.writeServiceMs) * multiplier,
    };
  }
  const replicas = Math.max(1, node.replicas ?? 1);
  const c = node.config;
  if (c?.kind === 'sql_db') {
    const shards = effectiveShards(c.shardCount, c.keySkew / 100);
    const readReplicas = Math.max(1, c.replicationFactor);
    return {
      readRps: profile.readCapacityRps * shards * readReplicas * replicas * multiplier,
      writeRps: profile.writeCapacityRps * shards * multiplier,
    };
  }
  if (c?.kind === 'search') {
    const mod = configModifier(node);
    return {
      readRps: profile.readCapacityRps * mod * (1 + c.replicaCount) * replicas * multiplier,
      writeRps: profile.writeCapacityRps * mod * replicas * multiplier,
    };
  }
  if (c?.kind === 'compute') {
    const sized = computeRpsPerReplica(node.type, c.vcpu ?? DEFAULT_VCPU) ?? profile.readCapacityRps;
    const perReplica = Math.max(1, sized) * (c.stateless ? 1 : 0.7);
    const writeShare = profile.writeCapacityRps / profile.readCapacityRps;
    return {
      readRps: perReplica * replicas * multiplier,
      writeRps: perReplica * writeShare * replicas * multiplier,
    };
  }
  if (c?.kind === 'game_server') {
    const perReplica = gameRpsPerReplica(c) * replicas * multiplier;
    return { readRps: perReplica, writeRps: perReplica };
  }
  if (c?.kind === 'worker') {
    const perReplica = workerRpsPerReplica(c.concurrency, profile.readServiceMs);
    return { readRps: perReplica * replicas * multiplier, writeRps: perReplica * replicas * multiplier };
  }
  const mod = configModifier(node) * replicas * multiplier;
  let read = profile.readCapacityRps * mod;
  let write = profile.writeCapacityRps * mod;
  if (c?.kind === 'rate_limiter' && c.scope === 'global' && c.overflow !== 'wait') {
    read = Math.min(read, c.limitPerSec);
    write = Math.min(write, c.limitPerSec);
  }
  return { readRps: read, writeRps: write };
}

/** Effective capacity for a given read/write mix (time-sharing of one resource). */
export function blendedCapacity(cap: CapacitySplit, readRps: number, writeRps: number): number {
  const total = readRps + writeRps;
  if (total <= 0) {
    return Math.min(cap.readRps, cap.writeRps);
  }
  const fr = readRps / total;
  const fw = writeRps / total;
  // a kind of operation the node does not get costs nothing, even when it is down (0 ÷ 0 would be NaN)
  const denom =
    (fr > 0 && Number.isFinite(cap.readRps) ? fr / cap.readRps : 0) +
    (fw > 0 && Number.isFinite(cap.writeRps) ? fw / cap.writeRps : 0);
  return denom <= 0 ? Number.POSITIVE_INFINITY : 1 / denom;
}

/** Little's Law: a node that serves `capacityRps` with a service time of `serviceMs` is running capacity × time requests at once. */
export function serversOf(capacityRps: number, serviceMs: number): number {
  if (!Number.isFinite(capacityRps) || capacityRps <= 0 || serviceMs <= 0) return 1;
  return Math.max(1, Math.ceil((capacityRps * serviceMs) / 1000 - 1e-9));
}

export const MAX_WORKER_CONCURRENCY = 128;

/** Little's Law the other way round: `concurrency` jobs in flight, each taking `serviceMs`, finish concurrency ÷ time per second. */
export function workerRpsPerReplica(concurrency: number, serviceMs: number): number {
  return (clamp(concurrency, 1, MAX_WORKER_CONCURRENCY) * 1000) / Math.max(serviceMs, 1e-9);
}
