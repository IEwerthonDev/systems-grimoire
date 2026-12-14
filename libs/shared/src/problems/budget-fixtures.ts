import type { ArchitectureGraph, ComponentConfig, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';

/**
 * Reference designs that pass each archived budget quest (AD-051). The caps are calibrated at
 * ≈1.2–1.3× the reference cost; v2 missions use the "great" design of their sheet instead.
 */
const node = (
  id: string,
  type: ComponentType,
  x: number,
  y: number,
  extra: { replicas?: number; config?: ComponentConfig; label?: string } = {},
): ComponentNode => ({
  id,
  type,
  label: extra.label ?? id,
  replicas: extra.replicas ?? 1,
  ...(extra.config ? { config: extra.config } : {}),
  position: { x, y },
});
const edge = (from: string, to: string, label?: string) => ({
  id: `${from}-${to}`,
  from,
  to,
  direction: 'forward' as const,
  ...(label ? { label } : {}),
});
const sim = { running: false, speed: 1, traffic: 1, readRatio: 80 };

export const BUDGET_REFERENCE_GRAPHS: Record<string, ArchitectureGraph> = {
  pastebin: {
    nodes: [
      node('client', 'client_web', 0, 0, { label: 'Web' }),
      node('lb', 'load_balancer', 220, 0, { label: 'Load Balancer' }),
      node('app', 'app_server', 440, 0, { label: 'App Server', replicas: 2 }),
      node('cache', 'cache_redis', 660, -120, {
        label: 'Cache',
        config: { kind: 'cache', hitRate: 90.2, eviction: 'lru', maxMemoryGb: 16, ttlSeconds: 3600 },
      }),
      node('blob', 'object_storage', 660, 120, { label: 'Object Storage' }),
    ],
    edges: [edge('client', 'lb'), edge('lb', 'app'), edge('app', 'cache'), edge('app', 'blob')],
    simulation: sim,
  },
  youtube: {
    nodes: [
      node('client', 'client_web', 0, 0, { label: 'Web' }),
      node('cdn', 'cdn', 220, 0, {
        label: 'CDN',
        config: { kind: 'cdn', hitRate: 99, ttlSeconds: 86_400, edgeRegions: 3 },
      }),
      node('lb', 'load_balancer', 440, 0, { label: 'Load Balancer' }),
      node('app', 'app_server', 660, 0, { label: 'App Server', replicas: 2 }),
      node('blob', 'object_storage', 880, -120, { label: 'Object Storage' }),
      node('mq', 'message_queue', 880, 120, { label: 'Fila de transcodificação' }),
      node('worker', 'worker', 1100, 120, { label: 'Transcoder', replicas: 2, config: { kind: 'worker', concurrency: 16, dlq: true } }),
    ],
    edges: [
      edge('client', 'cdn'),
      edge('cdn', 'lb'),
      edge('lb', 'app'),
      edge('app', 'blob'),
      edge('app', 'mq', 'ASYNC'),
      edge('mq', 'worker'),
      edge('worker', 'blob'),
    ],
    simulation: sim,
  },
  ticketmaster: {
    nodes: [
      node('client', 'client_web', 0, 0, { label: 'Web' }),
      node('lb', 'load_balancer', 220, 0, { label: 'Load Balancer' }),
      node('app', 'app_server', 440, 0, { label: 'App Server', replicas: 3 }),
      node('cache', 'cache_redis', 660, -120, {
        label: 'Cache',
        config: { kind: 'cache', hitRate: 90.2, eviction: 'lru', maxMemoryGb: 16, ttlSeconds: 3600 },
      }),
      node('db', 'sql_db', 880, -120, {
        label: 'SQL Database',
        config: {
          kind: 'sql_db',
          shardCount: 2,
          partitioningStrategy: 'hash',
          keySkew: 0,
          accessPattern: 'read_write',
          topologyRole: 'primary',
          replicationFactor: 1,
          consistency: 'strong',
        },
      }),
      node('mq', 'message_queue', 660, 120, {
        label: 'Fila de reservas',
        config: { kind: 'mq', durability: 'disk', partitionCount: 3, delivery: 'at_least_once' },
      }),
      node('worker', 'worker', 880, 120, { label: 'Worker', replicas: 2, config: { kind: 'worker', concurrency: 16, dlq: true } }),
    ],
    edges: [
      edge('client', 'lb'),
      edge('lb', 'app'),
      edge('app', 'cache'),
      edge('cache', 'db'),
      edge('app', 'mq', 'ASYNC'),
      edge('mq', 'worker'),
      edge('worker', 'db'),
    ],
    simulation: sim,
  },
};
