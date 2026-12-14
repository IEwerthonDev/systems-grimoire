import type { ComponentNode } from '../schema/architecture-graph';
import { cacheMonthlyCostUsd } from './cache-hit-rate';
import { computeMonthlyCostUsd, DEFAULT_VCPU, profileOf } from './component-profiles';

/** Backups with point-in-time recovery keep a second copy and the log: about this much on top of the store. */
export const BACKUP_PITR_COST_SHARE = 0.15;

/** Monthly price of one unit of a node (one replica of one shard), before per-request charges. */
export function unitMonthlyCostUsd(node: ComponentNode): number {
  const p = profileOf(node.type);
  const c = node.config;
  if (c?.kind === 'cache') return cacheMonthlyCostUsd(c.maxMemoryGb);
  if (c?.kind === 'compute' && p.cpuMsPerRequest != null) return computeMonthlyCostUsd(c.vcpu ?? DEFAULT_VCPU);
  if (c?.kind === 'game_server') return computeMonthlyCostUsd(c.vcpu);
  if ((c?.kind === 'sql_db' || c?.kind === 'nosql_db') && c.backupPitr) return p.monthlyCostUsd * (1 + BACKUP_PITR_COST_SHARE);
  return p.monthlyCostUsd;
}
