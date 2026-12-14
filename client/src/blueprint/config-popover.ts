import {
  getComponentMeta,
  SHARE_MAX_LABEL_LENGTH,
  type AccessPattern,
  type ApiGatewayConfig,
  type AuthConfig,
  type CacheConfig,
  type CacheEviction,
  type CdnConfig,
  type ComponentConfig,
  type ComponentNode,
  type ComputeConfig,
  type ConsistencyMode,
  type DbTopologyRole,
  type DeliveryGuarantee,
  type KafkaConfig,
  type LbAlgorithm,
  type LbConfig,
  type MqConfig,
  type MqDurability,
  type NosqlConsistency,
  type NosqlDbConfig,
  type NosqlModel,
  type NotificationChannel,
  type NotificationConfig,
  type ObjectStorageConfig,
  type OutboxConfig,
  type GameServerConfig,
  type OutboxMode,
  type PartitioningStrategy,
  type RateLimitAlgorithm,
  type RateLimiterConfig,
  type RateLimitOverflow,
  type RateLimitScope,
  type SearchConfig,
  type SessionStore,
  type SqlDbConfig,
  type StorageClass,
  type StorageReplication,
  type WorkerConfig,
  type WsConfig,
  TRAFFIC_MAX_RPS,
  cacheHitRate,
  cdnHitRate,
  COMPONENT_PROFILES,
  computeMonthlyCostUsd,
  computeRpsPerReplica,
  DEFAULT_VCPU,
  GAME_CPU_MS_PER_PLAYER_TICK,
  GAME_TICK_RATES,
  MAX_PLAYERS_PER_MATCH,
  MIN_PLAYERS_PER_MATCH,
  gameMatchesPerReplica,
  gamePlayersPerReplica,
  gameTickWaitMs,
  percent1,
  VCPU_SIZES,
  type CacheWorkload,
} from '@sdq/shared';
import { isLongLabel } from './label-parts';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { runeBlurb } from '../runes/blurbs';
import { t } from '../i18n/t';

export interface ConfigPopoverCallbacks {
  onClose(): void;
  onNotesChange(id: string, notes: string): void;
  onConfigChange(id: string, config: ComponentConfig): void;
  /** Workload the derived readouts of this node use (working set and invalidations of the cache hit rate); engine defaults when absent. */
  getWorkload?(nodeId: string): CacheWorkload | undefined;
  /** The gateway's own circuit breaker and idempotency do nothing here (Ultimatum, AD-139, AD-142): their switches show disabled. */
  isUltimatumOptionsInert?(): boolean;
}

export interface ConfigPopover {
  root: HTMLElement;
  open(node: ComponentNode, anchor: DOMRect): void;
  close(): void;
  destroy(): void;
}

const STRATEGIES: PartitioningStrategy[] = ['hash', 'range', 'geographic', 'list'];
const CACHE_EVICTIONS: CacheEviction[] = ['lru', 'lfu', 'ttl'];
const LB_ALGORITHMS: LbAlgorithm[] = ['round_robin', 'least_conn', 'ip_hash', 'session'];
const MQ_DURABILITIES: MqDurability[] = ['memory', 'disk'];
const DELIVERY_GUARANTEES: DeliveryGuarantee[] = [
  'at_most_once',
  'at_least_once',
  'exactly_once',
];
const ACCESS_PATTERNS: AccessPattern[] = ['read', 'write', 'read_write'];
const TOPOLOGY_ROLES: DbTopologyRole[] = ['primary', 'replica', 'standalone'];
const CONSISTENCY_MODES: ConsistencyMode[] = ['strong', 'eventual'];
const NOSQL_MODELS: NosqlModel[] = ['document', 'kv', 'wide_column'];
const NOSQL_CONSISTENCY: NosqlConsistency[] = ['one', 'quorum', 'all'];
const RATE_LIMIT_ALGORITHMS: RateLimitAlgorithm[] = [
  'token_bucket',
  'sliding_window',
  'fixed_window',
];
const RATE_LIMIT_SCOPES: RateLimitScope[] = ['ip', 'user', 'global'];
const RATE_LIMIT_OVERFLOWS: RateLimitOverflow[] = ['reject', 'wait'];
const STORAGE_CLASSES: StorageClass[] = ['hot', 'cold'];
const STORAGE_REPLICATIONS: StorageReplication[] = ['single_region', 'multi_region'];
const SESSION_STORES: SessionStore[] = ['jwt', 'redis', 'sticky'];
const NOTIFICATION_CHANNELS: NotificationChannel[] = ['push', 'email', 'sms'];
const OUTBOX_MODES: OutboxMode[] = ['log_tailing', 'polling'];
const OUTBOX_POLL_OPTIONS_MS = [100, 250, 500, 1000, 2000, 5000, 10000];

function injectStyles(): void {
  if (document.getElementById('sdq-config-popover-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-config-popover-styles';
  style.textContent = `
    .sdq-config-popover {
      position: fixed;
      width: 300px;
      z-index: 40;
      background: var(--sdq-bg-elevated);
      border: 1px solid color-mix(in srgb, var(--g-ash) 35%, transparent);
      border-radius: var(--sdq-radius);
      color: var(--sdq-text);
      font-family: ui-monospace, Menlo, monospace;
      font-size: 12px;
      padding: 12px 14px 14px;
      box-shadow: 0 12px 40px rgba(0,0,0,0.45);
    }
    .sdq-config-popover[hidden] { display: none !important; }
    .sdq-config-popover__header {
      display: flex; align-items: center; gap: 8px; margin-bottom: 8px;
    }
    .sdq-config-popover__dot {
      width: 8px; height: 8px; border-radius: 50%; background: var(--g-warn);
    }
    .sdq-config-popover__title { font-weight: 700; flex: 1; }
    .sdq-config-popover__close {
      background: transparent; border: none; color: var(--sdq-text-muted); cursor: pointer; font-size: 16px;
    }
    .sdq-config-popover__desc { color: var(--sdq-text-muted); margin-bottom: 12px; line-height: 1.4; }
    .sdq-config-popover__field { margin-bottom: 10px; }
    .sdq-config-popover__field label {
      display: flex; justify-content: space-between; margin-bottom: 4px; font-size: 13px; letter-spacing: 0.04em;
    }
    .sdq-config-popover input[type="range"] { width: 100%; }
    .sdq-config-popover__hint { margin: -4px 0 10px; color: var(--sdq-text-muted); font-size: 11px; line-height: 1.4; }
    .sdq-config-popover__readout { display: flex; justify-content: space-between; font-size: 13px; letter-spacing: 0.04em; margin-bottom: 4px; }
    .sdq-config-popover__readout strong { font-weight: 700; }
    .sdq-config-popover select, .sdq-config-popover input[type="text"], .sdq-config-popover textarea {
      width: 100%; background: color-mix(in srgb, var(--g-abyss) 35%, transparent); border: 1px solid color-mix(in srgb, var(--g-ash) 30%, transparent);
      color: var(--sdq-text); border-radius: var(--sdq-radius-sm); padding: 6px 8px; font: inherit;
    }
    .sdq-config-popover textarea { min-height: 64px; resize: vertical; }
    .sdq-config-popover__notes-title { font-size: 13px; margin: 12px 0 6px; letter-spacing: 0.04em; }
    .sdq-config-popover__hint { font-size: 12px; color: var(--sdq-text-subtle); margin-top: 8px; }
    .sdq-config-popover__advanced-toggle {
      width: 100%; margin: 4px 0 10px; padding: 6px 8px; font: inherit; font-size: 13px;
      background: color-mix(in srgb, var(--g-abyss) 25%, transparent); border: 1px solid color-mix(in srgb, var(--g-ash) 30%, transparent); border-radius: var(--sdq-radius-sm);
      color: var(--sdq-text-muted); cursor: pointer; text-align: left;
    }
    .sdq-config-popover__advanced-toggle:hover { color: var(--sdq-text); }
    .sdq-config-popover__advanced[hidden] { display: none; }
    .sdq-config-popover__checkbox-row {
      display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: 13px;
    }
    .sdq-config-popover__checkbox-row input { width: auto; }
    .sdq-config-popover--inline {
      position: static; width: auto; padding: 0; background: none; border: 0; box-shadow: none;
      font: 400 14px var(--g-font-body); color: var(--g-bone);
    }
    .sdq-config-popover--inline .sdq-config-popover__field label,
    .sdq-config-popover--inline .sdq-config-popover__notes-title { font-size: 14px; letter-spacing: 0; color: var(--g-ash); }
    .sdq-config-popover--inline .sdq-config-popover__field label span:last-child { font-family: var(--g-font-mono); color: var(--g-bone); }
    .sdq-config-popover--inline select,
    .sdq-config-popover--inline input[type="text"],
    .sdq-config-popover--inline textarea {
      min-height: 40px; background: var(--g-stone); border-color: var(--g-line-rune); border-radius: var(--g-r-ctl); font-size: 14px;
    }
    .sdq-config-popover--inline input[type="range"] { accent-color: var(--g-arcane); }
    .sdq-config-popover--inline .sdq-config-popover__notes-title { display: block; }
  `;
  document.head.append(style);
}

function fieldLabel(text: string, valueText?: string): HTMLLabelElement {
  const label = document.createElement('label');
  const name = document.createElement('span');
  name.textContent = text;
  label.append(name);
  if (valueText !== undefined) {
    const value = document.createElement('span');
    value.textContent = valueText;
    label.append(value);
  }
  return label;
}

function appendRangeField(
  root: HTMLElement,
  opts: {
    label: string;
    testId: string;
    min: number;
    max: number;
    value: number;
    format?: (v: number) => string;
    onChange: (v: number) => void;
  },
): void {
  const field = document.createElement('div');
  field.className = 'sdq-config-popover__field';
  const format = opts.format ?? String;
  const label = fieldLabel(opts.label, format(opts.value));
  const valueEl = label.lastElementChild as HTMLSpanElement;
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = String(opts.min);
  slider.max = String(opts.max);
  slider.value = String(opts.value);
  slider.setAttribute('data-testid', opts.testId);
  slider.setAttribute('aria-label', opts.label);
  slider.addEventListener('input', () => {
    const v = Number(slider.value);
    valueEl.textContent = format(v);
    opts.onChange(v);
  });
  field.append(label, slider);
  root.append(field);
}

function appendHint(root: HTMLElement, text: string, testId: string): void {
  const hint = document.createElement('p');
  hint.className = 'sdq-config-popover__hint';
  hint.setAttribute('data-testid', testId);
  hint.textContent = text;
  root.append(hint);
}

/** A value the engine derives from the fields above: shown, never typed. */
function appendReadout(root: HTMLElement, opts: { label: string; testId: string; value: string; hint: string }): { set(value: string, hint: string): void } {
  const field = document.createElement('div');
  field.className = 'sdq-config-popover__field';
  const row = document.createElement('div');
  row.className = 'sdq-config-popover__readout';
  const label = document.createElement('span');
  label.textContent = opts.label;
  const value = document.createElement('strong');
  value.setAttribute('data-testid', opts.testId);
  value.setAttribute('role', 'status');
  value.textContent = opts.value;
  row.append(label, value);
  const hint = document.createElement('p');
  hint.className = 'sdq-config-popover__hint';
  hint.setAttribute('data-testid', `${opts.testId}-hint`);
  hint.textContent = opts.hint;
  field.append(row, hint);
  root.append(field);
  return {
    set(next, nextHint) {
      value.textContent = next;
      hint.textContent = nextHint;
    },
  };
}

function compactCount(n: number): string {
  if (n >= 1e9) return `${Math.round(n / 1e8) / 10} bi`;
  if (n >= 1e6) return `${Math.round(n / 1e5) / 10} mi`;
  if (n >= 1e3) return `${Math.round(n / 100) / 10} mil`;
  return String(n);
}

function appendSelectField<T extends string>(
  root: HTMLElement,
  opts: {
    label: string;
    testId: string;
    value: T;
    options: readonly T[];
    labelKey: (v: T) => string;
    onChange: (v: T) => void;
  },
): void {
  const field = document.createElement('div');
  field.className = 'sdq-config-popover__field';
  field.append(fieldLabel(opts.label));
  const select = document.createElement('select');
  select.setAttribute('data-testid', opts.testId);
  for (const option of opts.options) {
    const opt = document.createElement('option');
    opt.value = option;
    opt.textContent = opts.labelKey(option);
    if (option === opts.value) {
      opt.selected = true;
    }
    select.append(opt);
  }
  select.addEventListener('change', () => {
    opts.onChange(select.value as T);
  });
  field.append(select);
  root.append(field);
}

function appendCheckboxField(
  root: HTMLElement,
  opts: {
    label: string;
    testId: string;
    checked: boolean;
    disabled?: boolean;
    onChange: (checked: boolean) => void;
  },
): void {
  const row = document.createElement('div');
  row.className = 'sdq-config-popover__checkbox-row';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = opts.checked;
  input.disabled = opts.disabled === true;
  input.setAttribute('data-testid', opts.testId);
  input.addEventListener('change', () => {
    opts.onChange(input.checked);
  });
  const label = document.createElement('label');
  label.textContent = opts.label;
  row.append(input, label);
  root.append(row);
}

function appendTextField(
  root: HTMLElement,
  opts: {
    label: string;
    testId: string;
    value: string;
    placeholder?: string;
    onChange: (value: string) => void;
  },
): void {
  const field = document.createElement('div');
  field.className = 'sdq-config-popover__field';
  field.append(fieldLabel(opts.label));
  const input = document.createElement('input');
  input.type = 'text';
  input.value = opts.value;
  if (opts.placeholder) {
    input.placeholder = opts.placeholder;
  }
  input.setAttribute('data-testid', opts.testId);
  input.addEventListener('change', () => {
    opts.onChange(input.value);
  });
  field.append(input);
  root.append(field);
}

function createAdvancedSection(
  root: HTMLElement,
  expanded: boolean,
  onToggle: (expanded: boolean) => void,
): HTMLElement {
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'sdq-config-popover__advanced-toggle';
  toggle.setAttribute('data-testid', 'config-advanced-toggle');
  toggle.textContent = expanded ? t('config.advancedHide') : t('config.advancedShow');
  toggle.setAttribute('aria-expanded', String(expanded));

  const advanced = document.createElement('div');
  advanced.className = 'sdq-config-popover__advanced';
  advanced.setAttribute('data-testid', 'config-advanced');
  advanced.hidden = !expanded;

  toggle.addEventListener('click', () => {
    const next = advanced.hidden;
    onToggle(next);
    advanced.hidden = !next;
    toggle.textContent = next ? t('config.advancedHide') : t('config.advancedShow');
    toggle.setAttribute('aria-expanded', String(next));
  });

  root.append(toggle, advanced);
  return advanced;
}

function appendAccessTopologyFields(
  root: HTMLElement,
  cfg: { accessPattern: AccessPattern; topologyRole: DbTopologyRole },
  onPatch: (patch: {
    accessPattern?: AccessPattern;
    topologyRole?: DbTopologyRole;
  }) => void,
): void {
  appendSelectField(root, {
    label: t('config.accessPattern'),
    testId: 'config-access-pattern',
    value: cfg.accessPattern,
    options: ACCESS_PATTERNS,
    labelKey: (pattern) => t(`config.access.${pattern}`),
    onChange: (accessPattern) => onPatch({ accessPattern }),
  });

  appendSelectField(root, {
    label: t('config.topologyRole'),
    testId: 'config-topology-role',
    value: cfg.topologyRole,
    options: TOPOLOGY_ROLES,
    labelKey: (role) => t(`config.topology.${role}`),
    onChange: (topologyRole) => onPatch({ topologyRole }),
  });
}

function renderConfigFields(
  root: HTMLElement,
  node: ComponentNode,
  advancedExpanded: boolean,
  setAdvancedExpanded: (v: boolean) => void,
  onConfigChange: (config: ComponentConfig) => void,
  workload?: CacheWorkload,
  ultimatumOptionsInert = false,
): void {
  const config = node.config;
  if (!config) {
    return;
  }

  const mountAdvanced = (buildAdvanced: (section: HTMLElement) => void): void => {
    const section = createAdvancedSection(root, advancedExpanded, setAdvancedExpanded);
    buildAdvanced(section);
  };

  switch (config.kind) {
    case 'cache': {
      let cfg: CacheConfig = { ...config };
      const derived = () => cacheHitRate(cfg, workload);
      const hitText = () => `${percent1(derived().hitRate)}%`;
      const hintText = () => {
        const d = derived();
        return t('config.hitRate.cacheHint').replace('{k}', compactCount(d.cachedKeys)).replace('{n}', compactCount(d.workingSetKeys));
      };
      let readout: { set(value: string, hint: string): void } | null = null;
      const patch = (patch: Partial<CacheConfig>): void => {
        cfg = { ...cfg, ...patch };
        cfg = { ...cfg, hitRate: percent1(derived().hitRate) };
        readout?.set(hitText(), hintText());
        onConfigChange(cfg);
      };
      appendRangeField(root, {
        label: t('config.maxMemoryGb'),
        testId: 'config-cache-max-memory',
        min: 1,
        max: 1024,
        value: cfg.maxMemoryGb,
        format: (v) => `${v} GB`,
        onChange: (maxMemoryGb) => patch({ maxMemoryGb }),
      });
      appendRangeField(root, {
        label: t('config.cacheTtl'),
        testId: 'config-cache-ttl',
        min: 1,
        max: 86400,
        value: cfg.ttlSeconds ?? 3600,
        onChange: (ttlSeconds) => patch({ ttlSeconds }),
      });
      readout = appendReadout(root, { label: t('config.hitRate.result'), testId: 'config-hit-rate', value: hitText(), hint: hintText() });
      mountAdvanced((section) => {
        appendSelectField(section, {
          label: t('config.eviction'),
          testId: 'config-cache-eviction',
          value: cfg.eviction,
          options: CACHE_EVICTIONS,
          labelKey: (v) => t(`config.eviction.${v}`),
          onChange: (eviction) => patch({ eviction }),
        });
      });
      break;
    }
    case 'cdn': {
      let cfg: CdnConfig = { ...config };
      const hitText = () => `${percent1(cdnHitRate(cfg.ttlSeconds))}%`;
      let readout: { set(value: string, hint: string): void } | null = null;
      const patch = (patch: Partial<CdnConfig>): void => {
        cfg = { ...cfg, ...patch };
        cfg = { ...cfg, hitRate: percent1(cdnHitRate(cfg.ttlSeconds)) };
        readout?.set(hitText(), t('config.hitRate.cdnHint'));
        onConfigChange(cfg);
      };
      appendRangeField(root, {
        label: t('config.ttl'),
        testId: 'config-cdn-ttl',
        min: 1,
        max: 86400,
        value: cfg.ttlSeconds,
        onChange: (ttlSeconds) => patch({ ttlSeconds }),
      });
      readout = appendReadout(root, { label: t('config.hitRate.result'), testId: 'config-hit-rate', value: hitText(), hint: t('config.hitRate.cdnHint') });
      mountAdvanced((section) => {
        appendRangeField(section, {
          label: t('config.edgeRegions'),
          testId: 'config-cdn-edge-regions',
          min: 1,
          max: 200,
          value: cfg.edgeRegions,
          onChange: (edgeRegions) => patch({ edgeRegions }),
        });
      });
      break;
    }
    case 'sql_db': {
      let cfg: SqlDbConfig = { ...config };
      const patch = (patch: Partial<SqlDbConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendAccessTopologyFields(root, cfg, patch);
      appendRangeField(root, {
        label: t('config.shardCount'),
        testId: 'config-shard-count',
        min: 1,
        max: 256,
        value: cfg.shardCount,
        onChange: (shardCount) => patch({ shardCount }),
      });
      mountAdvanced((section) => {
        appendSelectField(section, {
          label: t('config.partitioning'),
          testId: 'config-partitioning',
          value: cfg.partitioningStrategy,
          options: STRATEGIES,
          labelKey: (s) => t(`config.partitioning.${s}`),
          onChange: (partitioningStrategy) => patch({ partitioningStrategy }),
        });
        appendTextField(section, {
          label: t('config.partitionKey'),
          testId: 'config-partition-key',
          value: cfg.partitionKey ?? '',
          placeholder: 'e.g. user_id',
          onChange: (value) => patch({ partitionKey: value || undefined }),
        });
        appendRangeField(section, {
          label: t('config.keySkew'),
          testId: 'config-key-skew',
          min: 0,
          max: 100,
          value: cfg.keySkew,
          format: (v) => `${v}%`,
          onChange: (keySkew) => patch({ keySkew }),
        });
        appendHint(section, t('config.keySkew.hint'), 'config-key-skew-hint');
        appendRangeField(section, {
          label: t('config.replicationFactor'),
          testId: 'config-replication-factor',
          min: 1,
          max: 9,
          value: cfg.replicationFactor,
          onChange: (replicationFactor) => patch({ replicationFactor }),
        });
        appendSelectField(section, {
          label: t('config.consistency'),
          testId: 'config-consistency',
          value: cfg.consistency,
          options: CONSISTENCY_MODES,
          labelKey: (v) => t(`config.consistency.${v}`),
          onChange: (consistency) => patch({ consistency }),
        });
        appendCheckboxField(section, {
          label: t('config.backupPitr'),
          testId: 'config-sql-backup-pitr',
          checked: cfg.backupPitr === true,
          onChange: (backupPitr) => patch({ backupPitr }),
        });
        appendHint(section, t('config.backupPitr.hint'), 'config-sql-backup-pitr-hint');
        appendCheckboxField(section, {
          label: t('config.readYourWrites'),
          testId: 'config-sql-read-your-writes',
          checked: cfg.readYourWrites === true,
          onChange: (readYourWrites) => patch({ readYourWrites }),
        });
        appendHint(section, t('config.readYourWrites.hint'), 'config-sql-read-your-writes-hint');
      });
      break;
    }
    case 'nosql_db': {
      let cfg: NosqlDbConfig = { ...config };
      const patch = (patch: Partial<NosqlDbConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendAccessTopologyFields(root, cfg, patch);
      mountAdvanced((section) => {
        appendSelectField(section, {
          label: t('config.model'),
          testId: 'config-nosql-model',
          value: cfg.model,
          options: NOSQL_MODELS,
          labelKey: (v) => t(`config.model.${v}`),
          onChange: (model) => patch({ model }),
        });
        appendRangeField(section, {
          label: t('config.shardCount'),
          testId: 'config-shard-count',
          min: 1,
          max: 256,
          value: cfg.shardCount,
          onChange: (shardCount) => patch({ shardCount }),
        });
        appendSelectField(section, {
          label: t('config.consistency'),
          testId: 'config-nosql-consistency',
          value: cfg.consistency,
          options: NOSQL_CONSISTENCY,
          labelKey: (v) => t(`config.nosqlConsistency.${v}`),
          onChange: (consistency) => patch({ consistency }),
        });
        appendCheckboxField(section, {
          label: t('config.backupPitr'),
          testId: 'config-nosql-backup-pitr',
          checked: cfg.backupPitr === true,
          onChange: (backupPitr) => patch({ backupPitr }),
        });
        appendHint(section, t('config.backupPitr.hint'), 'config-nosql-backup-pitr-hint');
      });
      break;
    }
    case 'mq': {
      let cfg: MqConfig = { ...config };
      const patch = (patch: Partial<MqConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendSelectField(root, {
        label: t('config.durability'),
        testId: 'config-mq-durability',
        value: cfg.durability,
        options: MQ_DURABILITIES,
        labelKey: (v) => t(`config.durability.${v}`),
        onChange: (durability) => patch({ durability }),
      });
      appendRangeField(root, {
        label: t('config.partitionCount'),
        testId: 'config-mq-partitions',
        min: 1,
        max: 256,
        value: cfg.partitionCount,
        onChange: (partitionCount) => patch({ partitionCount }),
      });
      mountAdvanced((section) => {
        appendSelectField(section, {
          label: t('config.delivery'),
          testId: 'config-mq-delivery',
          value: cfg.delivery,
          options: DELIVERY_GUARANTEES,
          labelKey: (v) => t(`config.delivery.${v}`),
          onChange: (delivery) => patch({ delivery }),
        });
      });
      break;
    }
    case 'kafka': {
      let cfg: KafkaConfig = { ...config };
      const patch = (patch: Partial<KafkaConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendRangeField(root, {
        label: t('config.partitionCount'),
        testId: 'config-kafka-partitions',
        min: 1,
        max: 1024,
        value: cfg.partitionCount,
        onChange: (partitionCount) => patch({ partitionCount }),
      });
      appendHint(root, t('config.kafkaPartitions.hint'), 'config-kafka-partitions-hint');
      appendRangeField(root, {
        label: t('config.retentionHours'),
        testId: 'config-kafka-retention',
        min: 1,
        max: 8760,
        value: cfg.retentionHours,
        format: (v) => `${v}h`,
        onChange: (retentionHours) => patch({ retentionHours }),
      });
      mountAdvanced((section) => {
        appendSelectField(section, {
          label: t('config.durability'),
          testId: 'config-kafka-durability',
          value: cfg.durability,
          options: MQ_DURABILITIES,
          labelKey: (v) => t(`config.durability.${v}`),
          onChange: (durability) => patch({ durability }),
        });
        appendRangeField(section, {
          label: t('config.replicationFactor'),
          testId: 'config-kafka-replication',
          min: 1,
          max: 9,
          value: cfg.replicationFactor,
          onChange: (replicationFactor) => patch({ replicationFactor }),
        });
      });
      break;
    }
    case 'ws': {
      let cfg: WsConfig = { ...config };
      const patch = (patch: Partial<WsConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendRangeField(root, {
        label: t('config.fanOut'),
        testId: 'config-ws-fanout',
        min: 1,
        max: TRAFFIC_MAX_RPS,
        value: cfg.fanOutLimit,
        onChange: (fanOutLimit) => patch({ fanOutLimit }),
      });
      appendHint(root, t('config.fanOut.hint'), 'config-ws-fanout-hint');
      mountAdvanced((section) => {
        appendCheckboxField(section, {
          label: t('config.stickySessions'),
          testId: 'config-ws-sticky',
          checked: cfg.stickySessions,
          onChange: (stickySessions) => patch({ stickySessions }),
        });
        appendCheckboxField(section, {
          label: t('config.reconnectBackoff'),
          testId: 'config-ws-reconnect-backoff',
          checked: cfg.reconnectBackoff === true,
          onChange: (reconnectBackoff) => patch({ reconnectBackoff }),
        });
        appendHint(section, t('config.reconnectBackoff.hint'), 'config-ws-reconnect-backoff-hint');
      });
      break;
    }
    case 'lb': {
      let cfg: LbConfig = { ...config };
      const patch = (patch: Partial<LbConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendSelectField(root, {
        label: t('config.algorithm'),
        testId: 'config-lb-algorithm',
        value: cfg.algorithm,
        options: LB_ALGORITHMS,
        labelKey: (v) => t(`config.lbAlgorithm.${v}`),
        onChange: (algorithm) => patch({ algorithm }),
      });
      appendHint(root, t('config.lbAlgorithm.hint'), 'config-lb-algorithm-hint');
      mountAdvanced((section) => {
        appendCheckboxField(section, {
          label: t('config.healthCheck'),
          testId: 'config-lb-health-check',
          checked: cfg.healthCheck,
          onChange: (healthCheck) => patch({ healthCheck }),
        });
      });
      break;
    }
    case 'rate_limiter': {
      let cfg: RateLimiterConfig = { ...config };
      const patch = (patch: Partial<RateLimiterConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendRangeField(root, {
        label: t('config.limitPerSec'),
        testId: 'config-rate-limit',
        min: 1,
        max: TRAFFIC_MAX_RPS,
        value: cfg.limitPerSec,
        onChange: (limitPerSec) => patch({ limitPerSec }),
      });
      appendSelectField(root, {
        label: t('config.algorithm'),
        testId: 'config-rate-algorithm',
        value: cfg.algorithm,
        options: RATE_LIMIT_ALGORITHMS,
        labelKey: (v) => t(`config.rateLimitAlgorithm.${v}`),
        onChange: (algorithm) => patch({ algorithm }),
      });
      mountAdvanced((section) => {
        appendSelectField(section, {
          label: t('config.scope'),
          testId: 'config-rate-scope',
          value: cfg.scope,
          options: RATE_LIMIT_SCOPES,
          labelKey: (v) => t(`config.scope.${v}`),
          onChange: (scope) => patch({ scope }),
        });
        appendSelectField(section, {
          label: t('config.overflow'),
          testId: 'config-rate-overflow',
          value: cfg.overflow ?? 'reject',
          options: RATE_LIMIT_OVERFLOWS,
          labelKey: (v) => t(`config.overflow.${v}`),
          onChange: (overflow) => patch(overflow === 'wait' ? { overflow, scope: 'global' } : { overflow }),
        });
      });
      break;
    }
    case 'api_gateway': {
      let cfg: ApiGatewayConfig = { ...config };
      const patch = (patch: Partial<ApiGatewayConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendCheckboxField(root, {
        label: t('config.authRequired'),
        testId: 'config-api-auth',
        checked: cfg.authRequired,
        onChange: (authRequired) => patch({ authRequired }),
      });
      appendRangeField(root, {
        label: t('config.timeoutMs'),
        testId: 'config-api-timeout',
        min: 100,
        max: 30000,
        value: cfg.timeoutMs,
        format: (v) => `${v} ms`,
        onChange: (timeoutMs) => patch({ timeoutMs }),
      });
      mountAdvanced((section) => {
        appendRangeField(section, {
          label: t('config.retryMax'),
          testId: 'config-api-retry',
          min: 0,
          max: 10,
          value: cfg.retryMax,
          onChange: (retryMax) => patch({ retryMax }),
        });
        appendRangeField(section, {
          label: t('config.retryBudget'),
          testId: 'config-api-retry-budget',
          min: 0,
          max: 100,
          value: Math.min(100, cfg.retryBudgetPct ?? 20),
          format: (v) => `${v}%`,
          onChange: (retryBudgetPct) => patch({ retryBudgetPct }),
        });
        appendHint(section, t('config.retryBudget.hint'), 'config-api-retry-budget-hint');
        appendCheckboxField(section, {
          label: t('config.circuitBreaker'),
          testId: 'config-api-circuit-breaker',
          checked: cfg.circuitBreaker === true,
          disabled: ultimatumOptionsInert,
          onChange: (circuitBreaker) => patch({ circuitBreaker }),
        });
        appendHint(section, t(ultimatumOptionsInert ? 'config.circuitBreaker.ultimatum' : 'config.circuitBreaker.hint'), 'config-api-circuit-breaker-hint');
      });
      break;
    }
    case 'object_storage': {
      let cfg: ObjectStorageConfig = { ...config };
      const patch = (patch: Partial<ObjectStorageConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendSelectField(root, {
        label: t('config.storageClass'),
        testId: 'config-storage-class',
        value: cfg.storageClass,
        options: STORAGE_CLASSES,
        labelKey: (v) => t(`config.storageClass.${v}`),
        onChange: (storageClass) => patch({ storageClass }),
      });
      appendSelectField(root, {
        label: t('config.replication'),
        testId: 'config-storage-replication',
        value: cfg.replication,
        options: STORAGE_REPLICATIONS,
        labelKey: (v) => t(`config.storageReplication.${v}`),
        onChange: (replication) => patch({ replication }),
      });
      break;
    }
    case 'search': {
      let cfg: SearchConfig = { ...config };
      const patch = (patch: Partial<SearchConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendRangeField(root, {
        label: t('config.shardCount'),
        testId: 'config-search-shards',
        min: 1,
        max: 256,
        value: cfg.shardCount,
        onChange: (shardCount) => patch({ shardCount }),
      });
      mountAdvanced((section) => {
        appendRangeField(section, {
          label: t('config.replicaCount'),
          testId: 'config-search-replicas',
          min: 0,
          max: 9,
          value: cfg.replicaCount,
          onChange: (replicaCount) => patch({ replicaCount }),
        });
        appendRangeField(section, {
          label: t('config.refreshIntervalSec'),
          testId: 'config-search-refresh',
          min: 1,
          max: 3600,
          value: cfg.refreshIntervalSec,
          format: (v) => `${v}s`,
          onChange: (refreshIntervalSec) => patch({ refreshIntervalSec }),
        });
      });
      break;
    }
    case 'auth': {
      let cfg: AuthConfig = { ...config };
      const patch = (patch: Partial<AuthConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendRangeField(root, {
        label: t('config.tokenTtlSec'),
        testId: 'config-auth-token-ttl',
        min: 60,
        max: 86400,
        value: cfg.tokenTtlSec,
        format: (v) => `${v}s`,
        onChange: (tokenTtlSec) => patch({ tokenTtlSec }),
      });
      appendSelectField(root, {
        label: t('config.sessionStore'),
        testId: 'config-auth-session-store',
        value: cfg.sessionStore,
        options: SESSION_STORES,
        labelKey: (v) => t(`config.sessionStore.${v}`),
        onChange: (sessionStore) => patch({ sessionStore }),
      });
      mountAdvanced((section) => {
        appendCheckboxField(section, {
          label: t('config.mfa'),
          testId: 'config-auth-mfa',
          checked: cfg.mfa,
          onChange: (mfa) => patch({ mfa }),
        });
      });
      break;
    }
    case 'compute': {
      let cfg: ComputeConfig = { ...config };
      const patch = (patch: Partial<ComputeConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendCheckboxField(root, {
        label: t('config.stateless'),
        testId: 'config-compute-stateless',
        checked: cfg.stateless,
        onChange: (stateless) => patch({ stateless }),
      });
      appendCheckboxField(root, {
        label: t('config.memoryLimit'),
        testId: 'config-compute-memory-limit',
        checked: cfg.memoryLimit === true,
        onChange: (memoryLimit) => patch({ memoryLimit }),
      });
      appendHint(root, t('config.memoryLimit.hint'), 'config-compute-memory-limit-hint');
      appendCheckboxField(root, {
        label: t('config.livenessProbe'),
        testId: 'config-compute-liveness',
        checked: cfg.livenessProbe === true,
        onChange: (livenessProbe) => patch({ livenessProbe }),
      });
      appendHint(root, t('config.livenessProbe.hint'), 'config-compute-liveness-hint');
      appendCheckboxField(root, {
        label: t('config.idempotency'),
        testId: 'config-compute-idempotency',
        checked: cfg.idempotency === true,
        disabled: ultimatumOptionsInert,
        onChange: (idempotency) => patch({ idempotency }),
      });
      appendHint(root, t(ultimatumOptionsInert ? 'config.idempotency.ultimatum' : 'config.idempotency.hint'), 'config-compute-idempotency-hint');
      const cpuMs = COMPONENT_PROFILES[node.type].cpuMsPerRequest ?? 1;
      const rpsText = () => `${Math.round(computeRpsPerReplica(node.type, cfg.vcpu ?? DEFAULT_VCPU) ?? cfg.maxRpsPerReplica).toLocaleString('pt-BR')} RPS`;
      const rpsHint = () =>
        t('config.rpsPerReplica.hint')
          .replace('{ms}', String(cpuMs))
          .replace('{usd}', String(computeMonthlyCostUsd(cfg.vcpu ?? DEFAULT_VCPU)));
      let rpsReadout: { set(value: string, hint: string): void } | null = null;
      appendSelectField(root, {
        label: t('config.vcpu'),
        testId: 'config-compute-vcpu',
        value: String(cfg.vcpu ?? DEFAULT_VCPU),
        options: VCPU_SIZES.map(String),
        labelKey: (v) => t('config.vcpu.option').replace('{n}', v),
        onChange: (v) => {
          const vcpu = Number(v);
          patch({ vcpu, maxRpsPerReplica: Math.round(computeRpsPerReplica(node.type, vcpu) ?? cfg.maxRpsPerReplica) });
          rpsReadout?.set(rpsText(), rpsHint());
        },
      });
      rpsReadout = appendReadout(root, { label: t('config.rpsPerReplica.result'), testId: 'config-compute-max-rps', value: rpsText(), hint: rpsHint() });
      break;
    }
    case 'worker': {
      let cfg: WorkerConfig = { ...config };
      const patch = (patch: Partial<WorkerConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendRangeField(root, {
        label: t('config.concurrency'),
        testId: 'config-worker-concurrency',
        min: 1,
        max: 128,
        value: cfg.concurrency,
        onChange: (concurrency) => patch({ concurrency }),
      });
      appendHint(root, t('config.concurrency.hint'), 'config-worker-concurrency-hint');
      appendCheckboxField(root, {
        label: t('config.dlq'),
        testId: 'config-worker-dlq',
        checked: cfg.dlq,
        onChange: (dlq) => patch({ dlq }),
      });
      appendCheckboxField(root, {
        label: t('config.idempotency'),
        testId: 'config-worker-idempotency',
        checked: cfg.idempotency === true,
        disabled: ultimatumOptionsInert,
        onChange: (idempotency) => patch({ idempotency }),
      });
      appendHint(root, t(ultimatumOptionsInert ? 'config.idempotency.ultimatum' : 'config.idempotency.hint'), 'config-worker-idempotency-hint');
      break;
    }
    case 'notification': {
      let cfg: NotificationConfig = { ...config };
      const patch = (patch: Partial<NotificationConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      const channelsField = document.createElement('div');
      channelsField.className = 'sdq-config-popover__field';
      channelsField.append(fieldLabel(t('config.channels')));
      channelsField.setAttribute('data-testid', 'config-notification-channels');
      for (const channel of NOTIFICATION_CHANNELS) {
        appendCheckboxField(channelsField, {
          label: t(`config.channel.${channel}`),
          testId: `config-notification-channel-${channel}`,
          checked: cfg.channels.includes(channel),
          onChange: (checked) => {
            const channels = checked
              ? [...cfg.channels, channel]
              : cfg.channels.filter((c) => c !== channel);
            patch({ channels });
          },
        });
      }
      root.append(channelsField);
      appendRangeField(root, {
        label: t('config.dedupeWindowSec'),
        testId: 'config-notification-dedupe',
        min: 0,
        max: 3600,
        value: cfg.dedupeWindowSec,
        format: (v) => `${v}s`,
        onChange: (dedupeWindowSec) => patch({ dedupeWindowSec }),
      });
      break;
    }
    case 'game_server': {
      let cfg: GameServerConfig = { ...config };
      const patch = (patch: Partial<GameServerConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
        readout?.set(perReplicaText(), perReplicaHint());
      };
      const fmt = (n: number, digits = 0) => n.toLocaleString(getLocale() === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: digits });
      const perReplicaText = () =>
        t('config.gameMatches.value').replace('{matches}', fmt(gameMatchesPerReplica(cfg))).replace('{players}', fmt(gamePlayersPerReplica(cfg)));
      const perReplicaHint = () =>
        t('config.gameMatches.hint')
          .replace('{ms}', fmt(GAME_CPU_MS_PER_PLAYER_TICK, 2))
          .replace('{wait}', `${fmt(gameTickWaitMs(cfg.tickRate), 1)} ms`)
          .replace('{usd}', String(computeMonthlyCostUsd(cfg.vcpu)));
      let readout: { set(value: string, hint: string): void } | null = null;
      appendSelectField(root, {
        label: t('config.tickRate'),
        testId: 'config-game-tick',
        value: String(cfg.tickRate),
        options: GAME_TICK_RATES.map(String),
        labelKey: (v) => t('config.tickRate.option').replace('{n}', v),
        onChange: (v) => patch({ tickRate: Number(v) }),
      });
      appendRangeField(root, {
        label: t('config.playersPerMatch'),
        testId: 'config-game-players',
        min: MIN_PLAYERS_PER_MATCH,
        max: MAX_PLAYERS_PER_MATCH,
        value: cfg.playersPerMatch,
        onChange: (playersPerMatch) => patch({ playersPerMatch }),
      });
      appendSelectField(root, {
        label: t('config.vcpu'),
        testId: 'config-game-vcpu',
        value: String(cfg.vcpu),
        options: VCPU_SIZES.map(String),
        labelKey: (v) => t('config.vcpu.option').replace('{n}', v),
        onChange: (v) => patch({ vcpu: Number(v) }),
      });
      readout = appendReadout(root, { label: t('config.gameMatches.result'), testId: 'config-game-per-replica', value: perReplicaText(), hint: perReplicaHint() });
      appendHint(root, t('config.gameServer.hint'), 'config-game-hint');
      break;
    }
    case 'outbox': {
      let cfg: OutboxConfig = { ...config };
      const patch = (patch: Partial<OutboxConfig>): void => {
        cfg = { ...cfg, ...patch };
        onConfigChange(cfg);
      };
      appendSelectField(root, {
        label: t('config.outboxMode'),
        testId: 'config-outbox-mode',
        value: cfg.mode,
        options: OUTBOX_MODES,
        labelKey: (v) => t(`config.outboxMode.${v}`),
        onChange: (mode) => patch({ mode }),
      });
      appendHint(root, t('config.outboxMode.hint'), 'config-outbox-mode-hint');
      const polls = [...new Set([...OUTBOX_POLL_OPTIONS_MS, cfg.pollIntervalMs])].sort((a, b) => a - b).map(String);
      appendSelectField(root, {
        label: t('config.pollIntervalMs'),
        testId: 'config-outbox-poll',
        value: String(cfg.pollIntervalMs),
        options: polls,
        labelKey: (v) => `${Number(v).toLocaleString(getLocale() === 'en' ? 'en-US' : 'pt-BR')} ms`,
        onChange: (v) => patch({ pollIntervalMs: Number(v) }),
      });
      break;
    }
  }
}

export interface ConfigEditorCallbacks {
  onConfigChange(config: ComponentConfig): void;
  onNotesChange(notes: string): void;
  /** Renomear a peça; sem ele o campo Nome não aparece. */
  onLabelChange?(label: string): void;
  /** Ultimato (AD-139, AD-142): o Circuit breaker do gateway e a Idempotência não agem, os campos aparecem desabilitados. */
  ultimatumOptionsInert?: boolean;
}

/** Campo Nome do Inspetor com a dica de nome longo (AD-128): avisa a partir de 32 caracteres, nunca bloqueia. */
function appendLabelField(root: HTMLElement, node: ComponentNode, onLabelChange: (label: string) => void): void {
  const title = document.createElement('label');
  title.className = 'sdq-config-popover__notes-title';
  title.textContent = t('config.label');
  const input = document.createElement('input');
  input.type = 'text';
  input.id = `sdq-inspector-label-${node.id}`;
  input.setAttribute('data-testid', 'config-label');
  input.maxLength = SHARE_MAX_LABEL_LENGTH;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.value = node.label;
  title.htmlFor = input.id;
  const hint = document.createElement('p');
  hint.className = 'sdq-config-popover__hint';
  hint.id = `sdq-inspector-label-hint-${node.id}`;
  hint.setAttribute('data-testid', 'config-label-hint');
  hint.setAttribute('aria-live', 'polite');
  hint.textContent = t('config.labelLongHint');
  input.setAttribute('aria-describedby', hint.id);
  let saved = node.label;
  const syncHint = (): void => {
    hint.hidden = !isLongLabel(input.value);
  };
  syncHint();
  input.addEventListener('input', syncHint);
  const commit = (): void => {
    const next = input.value.trim();
    if (next === '') {
      input.value = saved;
      syncHint();
      return;
    }
    if (next === saved) return;
    saved = next;
    onLabelChange(next);
  };
  input.addEventListener('change', commit);
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      commit();
    }
  });
  root.append(title, input, hint);
}

/** The popover's fields without the floating shell: the Inspector shows them in place (CANVAS-V2 §1.3). */
export function createConfigEditor(node: ComponentNode, callbacks: ConfigEditorCallbacks): HTMLElement {
  injectStyles();
  const root = document.createElement('div');
  root.className = 'sdq-config-popover sdq-config-popover--inline';
  root.setAttribute('data-testid', 'inspector-config');
  renderConfigFields(root, node, true, () => undefined, (config) => callbacks.onConfigChange(config), undefined, callbacks.ultimatumOptionsInert === true);
  if (callbacks.onLabelChange) appendLabelField(root, node, callbacks.onLabelChange);
  const notesTitle = document.createElement('label');
  notesTitle.className = 'sdq-config-popover__notes-title';
  notesTitle.textContent = t('config.notes');
  const notes = document.createElement('textarea');
  notes.setAttribute('data-testid', 'config-notes');
  notes.id = `sdq-inspector-notes-${node.id}`;
  notesTitle.htmlFor = notes.id;
  notes.placeholder = t('config.notesPlaceholder');
  notes.value = node.implementationNotes ?? node.note ?? '';
  notes.addEventListener('change', () => callbacks.onNotesChange(notes.value));
  const hint = document.createElement('p');
  hint.className = 'sdq-config-popover__hint';
  hint.textContent = t('config.notesHint');
  root.append(notesTitle, notes, hint);
  return root;
}

export function mountConfigPopover(
  host: HTMLElement,
  callbacks: ConfigPopoverCallbacks,
): ConfigPopover {
  injectStyles();
  const root = document.createElement('div');
  root.className = 'sdq-config-popover';
  root.setAttribute('data-testid', 'config-popover');
  root.hidden = true;
  host.append(root);

  let currentNode: ComponentNode | null = null;
  let anchorRect: DOMRect | null = null;
  let advancedExpanded = false;

  const onLocaleChange = (): void => {
    if (currentNode && !root.hidden) {
      render(currentNode);
      if (anchorRect) {
        position(anchorRect);
      }
    }
  };

  const position = (anchor: DOMRect): void => {
    const top = Math.min(window.innerHeight - 320, anchor.bottom + 8);
    const left = Math.min(window.innerWidth - 320, Math.max(8, anchor.left));
    root.style.top = `${top}px`;
    root.style.left = `${left}px`;
  };

  const render = (node: ComponentNode): void => {
    currentNode = node;
    const meta = getComponentMeta(node.type);
    root.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'sdq-config-popover__header';
    const dot = document.createElement('span');
    dot.className = 'sdq-config-popover__dot';
    const title = document.createElement('span');
    title.className = 'sdq-config-popover__title';
    title.textContent = meta.label;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'sdq-config-popover__close';
    close.setAttribute('aria-label', t('config.close'));
    close.textContent = '×';
    close.addEventListener('click', () => callbacks.onClose());
    header.append(dot, title, close);

    const desc = document.createElement('p');
    desc.className = 'sdq-config-popover__desc';
    desc.textContent = runeBlurb(node.type, getLocale()).description;

    root.append(header, desc);

    renderConfigFields(
      root,
      node,
      advancedExpanded,
      (expanded) => {
        advancedExpanded = expanded;
      },
      (config) => {
        currentNode = { ...node, config };
        callbacks.onConfigChange(node.id, config);
      },
      callbacks.getWorkload?.(node.id),
      callbacks.isUltimatumOptionsInert?.() === true,
    );

    const notesTitle = document.createElement('div');
    notesTitle.className = 'sdq-config-popover__notes-title';
    notesTitle.textContent = t('config.notes');
    const notes = document.createElement('textarea');
    notes.setAttribute('data-testid', 'config-notes');
    notes.placeholder = t('config.notesPlaceholder');
    notes.value = node.implementationNotes ?? node.note ?? '';
    notes.addEventListener('change', () => {
      callbacks.onNotesChange(node.id, notes.value);
      currentNode = {
        ...node,
        implementationNotes: notes.value,
        config: currentNode?.config ?? node.config,
      };
    });
    const hint = document.createElement('p');
    hint.className = 'sdq-config-popover__hint';
    hint.textContent = t('config.notesHint');

    root.append(notesTitle, notes, hint);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
  }

  return {
    root,
    open(node, anchor) {
      anchorRect = anchor;
      advancedExpanded = false;
      render(node);
      root.hidden = false;
      position(anchor);
    },
    close() {
      root.hidden = true;
      currentNode = null;
      anchorRect = null;
      advancedExpanded = false;
    },
    destroy() {
      if (typeof window !== 'undefined') {
        window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      }
      root.remove();
      currentNode = null;
      anchorRect = null;
      advancedExpanded = false;
    },
  };
}
