import {
  componentDisplayName,
  getComponentMeta,
  type ArchitectureGraph,
  type ComponentNode,
} from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';

export interface ConfigRow {
  label: string;
  value: string;
  /** Short form for the card ("token bucket", "100/s"); empty for on/off switches, which say little alone. */
  tag: string;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 0 }).format(
    Math.round(value),
  );
}

/** Second line of the card: the component type, or its school when the name already says the type. */
export function nodeTypeLine(node: ComponentNode): string {
  const typeName = componentDisplayName(node.type);
  if (node.label.trim().toLowerCase() !== typeName.toLowerCase()) return typeName;
  try {
    return t(`category.${getComponentMeta(node.type).category}`);
  } catch {
    return typeName;
  }
}

const yesNo = (v: boolean): string => t(v ? 'node.summary.on' : 'node.summary.off');
const SWITCH = '';

export function configRows(node: ComponentNode): ConfigRow[] {
  const c = node.config;
  if (!c) return [];
  const row = (label: string, value: string, tag = value): ConfigRow => ({ label: t(label), value, tag });
  switch (c.kind) {
    case 'cache':
      return [
        row('config.maxMemoryGb', `${c.maxMemoryGb} GB`),
        row('config.cacheTtl', formatCount(c.ttlSeconds ?? 3600), `TTL ${formatCount(c.ttlSeconds ?? 3600)} s`),
        row('config.hitRate.result', `${c.hitRate}%`, `${c.hitRate}% hit`),
        row('config.eviction', t(`config.eviction.${c.eviction}`)),
      ];
    case 'cdn':
      return [
        row('config.ttl', formatCount(c.ttlSeconds), `TTL ${formatCount(c.ttlSeconds)} s`),
        row('config.hitRate.result', `${c.hitRate}%`, `${c.hitRate}% hit`),
        row('config.edgeRegions', String(c.edgeRegions), SWITCH),
      ];
    case 'sql_db':
      return [
        row('config.topologyRole', t(`config.topology.${c.topologyRole}`)),
        row('config.shardCount', String(c.shardCount), tReplace('node.summary.shards', { n: c.shardCount })),
        row('config.replicationFactor', String(c.replicationFactor), `RF ${c.replicationFactor}`),
        row('config.consistency', t(`config.consistency.${c.consistency}`)),
      ];
    case 'nosql_db':
      return [
        row('config.model', t(`config.model.${c.model}`)),
        row('config.shardCount', String(c.shardCount), tReplace('node.summary.shards', { n: c.shardCount })),
        row('config.consistency', t(`config.nosqlConsistency.${c.consistency}`)),
      ];
    case 'mq':
      return [
        row('config.delivery', t(`config.delivery.${c.delivery}`)),
        row('config.partitionCount', String(c.partitionCount), tReplace('node.summary.partitions', { n: c.partitionCount })),
        row('config.durability', t(`config.durability.${c.durability}`)),
      ];
    case 'kafka':
      return [
        row('config.partitionCount', String(c.partitionCount), tReplace('node.summary.partitions', { n: c.partitionCount })),
        row('config.retentionHours', `${c.retentionHours} h`),
        row('config.replicationFactor', String(c.replicationFactor), `RF ${c.replicationFactor}`),
      ];
    case 'ws':
      return [
        row('config.fanOut', formatCount(c.fanOutLimit), tReplace('node.summary.fanOut', { n: formatCount(c.fanOutLimit) })),
        row('config.stickySessions', yesNo(c.stickySessions), SWITCH),
      ];
    case 'lb':
      return [
        row('config.algorithm', t(`config.lbAlgorithm.${c.algorithm}`)),
        row('config.healthCheck', yesNo(c.healthCheck), SWITCH),
      ];
    case 'rate_limiter':
      return [
        row('config.algorithm', t(`config.rateLimitAlgorithm.${c.algorithm}`)),
        row('config.limitPerSec', formatCount(c.limitPerSec), `${formatCount(c.limitPerSec)}/s`),
        row('config.scope', t(`config.scope.${c.scope}`)),
        ...(c.overflow === 'wait' ? [row('config.overflow', t('config.overflow.wait'))] : []),
      ];
    case 'api_gateway':
      return [
        row('config.timeoutMs', `${formatCount(c.timeoutMs)} ms`, `timeout ${formatCount(c.timeoutMs)} ms`),
        row('config.authRequired', yesNo(c.authRequired), SWITCH),
        row('config.retryMax', String(c.retryMax), `retry ${c.retryMax}`),
        row('config.circuitBreaker', yesNo(c.circuitBreaker === true), SWITCH),
      ];
    case 'object_storage':
      return [
        row('config.storageClass', t(`config.storageClass.${c.storageClass}`)),
        row('config.replication', t(`config.storageReplication.${c.replication}`)),
      ];
    case 'search':
      return [
        row('config.shardCount', String(c.shardCount), tReplace('node.summary.shards', { n: c.shardCount })),
        row('config.replicaCount', String(c.replicaCount), tReplace('node.replicasAria', { n: c.replicaCount })),
        row('config.refreshIntervalSec', `${c.refreshIntervalSec} s`),
      ];
    case 'auth':
      return [
        row('config.sessionStore', t(`config.sessionStore.${c.sessionStore}`)),
        row('config.tokenTtlSec', `${formatCount(c.tokenTtlSec)} s`),
        row('config.mfa', yesNo(c.mfa), SWITCH),
      ];
    case 'compute':
      return [
        row('config.vcpu', `${c.vcpu ?? 4} vCPU`),
        row('config.rpsPerReplica.result', formatCount(c.maxRpsPerReplica), tReplace('node.summary.rpsPerReplica', { n: formatCount(c.maxRpsPerReplica) })),
        row('config.stateless', yesNo(c.stateless), SWITCH),
        row('config.idempotency', yesNo(c.idempotency === true), SWITCH),
      ];
    case 'worker':
      return [
        row('config.concurrency', String(c.concurrency), `${t('config.concurrency').toLowerCase()} ${c.concurrency}`),
        row('config.dlq', yesNo(c.dlq), SWITCH),
        row('config.idempotency', yesNo(c.idempotency === true), SWITCH),
      ];
    case 'notification':
      return [
        row('config.channels', c.channels.map((ch) => t(`config.channel.${ch}`)).join(', ')),
        row('config.dedupeWindowSec', `${c.dedupeWindowSec} s`),
      ];
    case 'outbox':
      return [
        row('config.outboxMode', t(`config.outboxMode.${c.mode}`)),
        ...(c.mode === 'polling' ? [row('config.pollIntervalMs', `${formatCount(c.pollIntervalMs)} ms`)] : []),
      ];
    case 'game_server':
      return [
        row('config.tickRate', tReplace('config.tickRate.option', { n: c.tickRate })),
        row('config.playersPerMatch', String(c.playersPerMatch)),
        row('config.vcpu', `${c.vcpu} vCPU`),
      ];
    default:
      return [];
  }
}

export function cardTags(node: ComponentNode): string[] {
  return configRows(node)
    .map((r) => r.tag)
    .filter(Boolean)
    .slice(0, 2);
}

/** One sentence about what this node does in this drawing ("Recebe de Rate Limiter e envia para Cache."). */
export function nodeRoleInDrawing(graph: ArchitectureGraph, nodeId: string): string {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const names = (ids: string[]): string => {
    const labels = [...new Set(ids)].map((id) => byId.get(id)?.label ?? '').filter(Boolean);
    return new Intl.ListFormat(getLocale() === 'en' ? 'en' : 'pt-BR', { type: 'conjunction' }).format(labels);
  };
  const from = graph.edges.filter((e) => e.to === nodeId).map((e) => e.from);
  const to = graph.edges.filter((e) => e.from === nodeId).map((e) => e.to);
  if (from.length && to.length) return tReplace('node.role.both', { from: names(from), to: names(to) });
  if (from.length) return tReplace('node.role.from', { from: names(from) });
  if (to.length) return tReplace('node.role.to', { to: names(to) });
  return t('node.role.alone');
}
