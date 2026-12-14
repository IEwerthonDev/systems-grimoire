import type { CurseId } from '../../../libs/shared/src/rogue/curses';
import type { ComponentType } from '../../../libs/shared/src/schema/component-types';
import type { FindingCode } from '../../../libs/shared/src/schema/architecture-graph';
import { isRuneId } from './ids';

/**
 * Runes a curse's counter names (Ultimato). Mirrors `counterPt` in rogue/curses.ts and, for zones and
 * regions, the managed services that chaos-modifiers.ts spares. Curses whose counter is a relic, a plan
 * or "headroom" alone have no rune.
 */
export const CURSE_COUNTER_RUNES: Readonly<Record<CurseId, readonly ComponentType[]>> = {
  crash_compute: ['load_balancer', 'app_server', 'microservice'],
  noisy_neighbor: ['app_server', 'microservice'],
  zombie_instance: ['load_balancer'],
  memory_leak: ['app_server', 'microservice'],
  cold_start: ['message_queue', 'cache_redis'],
  reconnect_storm: ['websocket_gateway'],
  replica_lag: ['sql_db'],
  primary_failover: ['message_queue', 'kafka'],
  hot_key: ['cache_redis', 'nosql_db'],
  iops_ceiling: ['cache_redis', 'sql_db', 'nosql_db'],
  write_burst: ['message_queue', 'worker'],
  missing_index: ['cache_redis', 'sql_db'],
  disk_corruption: ['sql_db', 'nosql_db', 'object_storage'],
  cache_stampede: [],
  eviction_storm: ['cache_redis'],
  cdn_purge: ['cache_redis'],
  cache_node_loss: ['cache_redis'],
  traffic_surge: ['rate_limiter'],
  bot_swarm: ['rate_limiter', 'waf'],
  bad_peering: ['cdn'],
  flaky_link: ['api_gateway'],
  healthcheck_off: ['load_balancer'],
  retry_storm: [],
  az_outage: ['nosql_db', 'object_storage', 'pub_sub', 'serverless'],
  region_outage: ['dns', 'cdn'],
  consumer_stall: ['worker'],
  poison_message: ['worker'],
  broker_amnesia: ['message_queue', 'kafka'],
  cfo_audit: [],
  sla_contract: [],
  latency_slo: ['cache_redis', 'cdn'],
  vendor_freeze: [],
};

export function counterRunes(curse: CurseId | string): readonly ComponentType[] {
  return CURSE_COUNTER_RUNES[curse as CurseId] ?? [];
}

/** Curses this rune helps against, in catalog order. */
export function cursesHeldBy(rune: ComponentType): CurseId[] {
  return (Object.keys(CURSE_COUNTER_RUNES) as CurseId[]).filter((id) => CURSE_COUNTER_RUNES[id].includes(rune));
}

const FINDING_RUNE: Partial<Record<FindingCode, ComponentType>> = {
  MISSING_CACHE: 'cache_redis',
  CACHE_OFF_PATH: 'cache_redis',
  MISSING_MQ: 'message_queue',
  DUAL_WRITE: 'outbox_relay',
  GAME_SESSION_MISROUTE: 'load_balancer',
  NO_LB: 'load_balancer',
  HOT_PARTITION: 'sql_db',
};

/**
 * The rune that fixes a finding (`analyzeTopology`): missing pieces point to the piece; findings about one
 * node (SPOF, single primary, bottleneck, backlog, consistency) point to that node's own sheet, where
 * replicas and scaling are explained.
 */
export function runeForFinding(code: FindingCode, nodeType?: string | null): ComponentType | null {
  const fixed = FINDING_RUNE[code];
  if (fixed) return fixed;
  if (isRuneId(nodeType)) return nodeType;
  if (code === 'SINGLE_PRIMARY' || code === 'CONSISTENCY_RISK' || code === 'SPOF') return 'sql_db';
  return null;
}

/** Turns `relatedComponents` of a judge item (types, sometimes "a|b") into rune ids. */
export function runesIn(values: readonly string[] | undefined): ComponentType[] {
  const out: ComponentType[] = [];
  for (const raw of values ?? []) {
    for (const part of raw.split('|')) {
      const id = part.trim();
      if (isRuneId(id) && !out.includes(id)) out.push(id);
    }
  }
  return out;
}
