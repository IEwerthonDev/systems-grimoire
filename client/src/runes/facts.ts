import type { ComponentNode, ComponentConfig } from '../../../libs/shared/src/schema/architecture-graph';
import type { ComponentType } from '../../../libs/shared/src/schema/component-types';
import { percentText } from '../../../libs/shared/src/i18n/percent';
import {
  CDN_EDGE_RTT_MS,
  COMPUTE_USD_PER_VCPU_MONTH,
  DEFAULT_CLIENT_RTT_MS,
  DEFAULT_VCPU,
  AUTH_LOGIN_SHARE,
  AUTH_SECONDS_BETWEEN_REQUESTS,
  DNS_LOOKUP_SHARE,
  DEFAULT_GAME_TICK_RATE,
  DEFAULT_PLAYERS_PER_MATCH,
  GAME_CPU_MS_PER_PLAYER_TICK,
  GAME_INPUTS_PER_PLAYER_SEC,
  GAME_MATCH_MINUTES,
  gameMatchesPerReplica,
  gamePlayersPerReplica,
  gameTickWaitMs,
  MOBILE_RADIO_RTT_MS,
  jwtAuthShare,
  SERVERLESS_CONCURRENCY_LIMIT,
  INTRA_DC_HOP_MS,
  NOSQL_REPLICATION_FACTOR,
  OUTBOX_LOG_TAILING_DELAY_MS,
  OUTBOX_POLLING_CAPACITY_SHARE,
  OUTBOX_WRITE_EXTRA,
  SECONDS_PER_MONTH,
  computeRpsPerReplica,
  profileOf,
} from '../../../libs/shared/src/simulation/component-profiles';
import {
  CACHE_NODE_BASE_USD,
  CACHE_USD_PER_GB_MONTH,
  DEFAULT_WORKING_SET_KEYS,
  TTL_REFRESH_SECONDS,
  cacheHitRate,
  cdnHitRate,
} from '../../../libs/shared/src/simulation/cache-hit-rate';
import { MAX_WORKER_CONCURRENCY, capacityOf, effectiveShards } from '../../../libs/shared/src/simulation/node-capacity';
import { BACKUP_PITR_COST_SHARE } from '../../../libs/shared/src/simulation/node-cost';
import {
  DEFAULT_CDN_TTL_SECONDS,
  DEFAULT_MQ_PARTITION_COUNT,
  DEFAULT_OUTBOX_POLL_MS,
  DEFAULT_RETRY_BUDGET_PCT,
  DEFAULT_WS_CONNECTIONS_PER_REPLICA,
  defaultConfigForType,
} from '../../../libs/shared/src/schema/normalize-graph';
import { PRIMARY_FAILOVER_SECONDS } from '../../../libs/shared/src/resilience/mission-events';
import { AZ_OUTAGE_SECONDS } from '../../../libs/shared/src/rogue/curses';
import type { RuneLocale } from './ids';

/** Requests in a month at 1.000 RPS: what a per-million price turns into on a steady small load. */
const REQUESTS_PER_MONTH_AT_1K = SECONDS_PER_MONTH * 1000;

function nf(locale: RuneLocale, n: number, digits = 0): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);
}

function usd(locale: RuneLocale, n: number): string {
  const digits = Number.isInteger(n) ? 0 : 2;
  const text = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
  return locale === 'en' ? `$${text}` : `US$ ${text}`;
}

function pct(locale: RuneLocale, rate: number, digits = 1): string {
  return percentText(nf(locale, rate * 100, digits), locale);
}

function node(type: ComponentType, config?: ComponentConfig, replicas = 1): ComponentNode {
  return { id: 'n', type, label: type, position: { x: 0, y: 0 }, replicas, config: config ?? defaultConfigForType(type) };
}

function readCapacity(type: ComponentType, config?: ComponentConfig): number {
  return capacityOf(node(type, config)).readRps;
}

const gameSizing = (tickRate: number) => ({ tickRate, playersPerMatch: DEFAULT_PLAYERS_PER_MATCH, vcpu: DEFAULT_VCPU });

/** Numbers every sheet may quote, taken from the engine at render time so the text never drifts from it. */
export function engineFacts(locale: RuneLocale): Record<string, string> {
  const n = (v: number, d = 0): string => nf(locale, v, d);
  const ms = (v: number): string => `${n(v, 1)} ms`;
  const appCompute = defaultConfigForType('app_server');
  const stateful = appCompute?.kind === 'compute' ? { ...appCompute, stateless: false } : appCompute;
  const mq = defaultConfigForType('message_queue');
  const mqWith = (patch: Record<string, unknown>): ComponentConfig | undefined => (mq?.kind === 'mq' ? ({ ...mq, ...patch } as ComponentConfig) : mq);
  const workerCfg = defaultConfigForType('worker');
  const workerConc = workerCfg?.kind === 'worker' ? workerCfg.concurrency : 4;
  const hit = (gb: number): string => pct(locale, cacheHitRate({ maxMemoryGb: gb }).hitRate);
  const objectStore = defaultConfigForType('object_storage');
  const coldStore = objectStore?.kind === 'object_storage' ? { ...objectStore, storageClass: 'cold' as const } : objectStore;
  const seconds = (list: readonly number[]): string => `${list.slice(0, -1).map((s) => n(s)).join(', ')} ${locale === 'en' ? 'or' : 'ou'} ${n(list[list.length - 1]!)} s`;
  return {
    hop: ms(INTRA_DC_HOP_MS),
    rtt: ms(DEFAULT_CLIENT_RTT_MS),
    mobileRadio: ms(MOBILE_RADIO_RTT_MS),
    mobileRtt: ms(DEFAULT_CLIENT_RTT_MS + MOBILE_RADIO_RTT_MS),
    edgeRtt: ms(CDN_EDGE_RTT_MS),
    vcpuUsd: usd(locale, COMPUTE_USD_PER_VCPU_MONTH),
    defaultVcpu: n(DEFAULT_VCPU),
    appCpuMs: ms(profileOf('app_server').cpuMsPerRequest ?? 0),
    microCpuMs: ms(profileOf('microservice').cpuMsPerRequest ?? 0),
    appRps4: n(computeRpsPerReplica('app_server', DEFAULT_VCPU) ?? 0),
    appRps8: n(computeRpsPerReplica('app_server', 8) ?? 0),
    appRps1: n(computeRpsPerReplica('app_server', 1) ?? 0),
    microRps4: n(computeRpsPerReplica('microservice', DEFAULT_VCPU) ?? 0),
    appUsd4: usd(locale, COMPUTE_USD_PER_VCPU_MONTH * DEFAULT_VCPU),
    statefulPct: pct(locale, readCapacity('app_server', stateful) / readCapacity('app_server', appCompute), 0),
    workerJobMs: ms(profileOf('worker').readServiceMs),
    workerConc: n(workerConc),
    workerRps: n(readCapacity('worker')),
    maxConc: n(MAX_WORKER_CONCURRENCY),
    cacheBase: usd(locale, CACHE_NODE_BASE_USD),
    cacheGb: usd(locale, CACHE_USD_PER_GB_MONTH),
    ttlRefresh: `${n(TTL_REFRESH_SECONDS)} s`,
    hit1: hit(1),
    hit4: hit(4),
    hit8: hit(8),
    hit64: hit(64),
    defaultKeys: locale === 'en' ? `${n(DEFAULT_WORKING_SET_KEYS / 1e6)} million` : `${n(DEFAULT_WORKING_SET_KEYS / 1e6)} milhões`,
    cdnHit: pct(locale, cdnHitRate(DEFAULT_CDN_TTL_SECONDS)),
    cdnHit60: pct(locale, cdnHitRate(60)),
    wsConns: locale === 'en' ? `${n(DEFAULT_WS_CONNECTIONS_PER_REPLICA / 1000)} thousand` : `${n(DEFAULT_WS_CONNECTIONS_PER_REPLICA / 1000)} mil`,
    retryBudget: pct(locale, DEFAULT_RETRY_BUDGET_PCT / 100, 0),
    nosqlRf: n(NOSQL_REPLICATION_FACTOR),
    failover: seconds(PRIMARY_FAILOVER_SECONDS),
    azSeconds: seconds(AZ_OUTAGE_SECONDS),
    mqPartitions: n(DEFAULT_MQ_PARTITION_COUNT),
    outboxExtraPct: pct(locale, OUTBOX_WRITE_EXTRA, 0),
    outboxPollingPct: pct(locale, OUTBOX_POLLING_CAPACITY_SHARE, 0),
    outboxPollMs: ms(DEFAULT_OUTBOX_POLL_MS),
    outboxDelay: ms(OUTBOX_LOG_TAILING_DELAY_MS),
    exactlyOncePct: pct(locale, readCapacity('message_queue', mqWith({ delivery: 'exactly_once' })) / readCapacity('message_queue'), 0),
    memoryDurPct: pct(locale, readCapacity('message_queue', mqWith({ durability: 'memory' })) / readCapacity('message_queue') - 1, 0),
    pitrPct: pct(locale, BACKUP_PITR_COST_SHARE, 0),
    coldCapPct: pct(locale, readCapacity('object_storage', coldStore) / readCapacity('object_storage'), 0),
    skewShards: n(effectiveShards(4, 0.5), 1),
    dnsLookupPct: pct(locale, DNS_LOOKUP_SHARE, 0),
    serverlessLimit: n(SERVERLESS_CONCURRENCY_LIMIT),
    authLoginPct: pct(locale, AUTH_LOGIN_SHARE, 1),
    authEverySec: `${n(AUTH_SECONDS_BETWEEN_REQUESTS)} s`,
    authJwtPct: pct(locale, jwtAuthShare(3600), 2),
    authJwt60Pct: pct(locale, jwtAuthShare(60), 0),
    gameCpuMs: `${n(GAME_CPU_MS_PER_PLAYER_TICK, 2)} ms`,
    gameTick: n(DEFAULT_GAME_TICK_RATE),
    gamePlayersPerMatch: n(DEFAULT_PLAYERS_PER_MATCH),
    gameMatches4: n(gameMatchesPerReplica(gameSizing(DEFAULT_GAME_TICK_RATE))),
    gamePlayers4: n(gamePlayersPerReplica(gameSizing(DEFAULT_GAME_TICK_RATE))),
    gamePlayers128: n(gamePlayersPerReplica(gameSizing(128))),
    gameInputs: n(GAME_INPUTS_PER_PLAYER_SEC),
    gameWait30: ms(gameTickWaitMs(DEFAULT_GAME_TICK_RATE)),
    gameWait128: ms(gameTickWaitMs(128)),
    gameMatchMinutes: `${n(GAME_MATCH_MINUTES)} min`,
  };
}

/** The same numbers for one rune's profile: service time, capacity per replica, availability per instance, price. */
export function profileFacts(type: ComponentType, locale: RuneLocale): Record<string, string> {
  const p = profileOf(type);
  const cap = capacityOf(node(type));
  const n = (v: number, d = 0): string => (Number.isFinite(v) ? nf(locale, v, d) : '∞');
  return {
    readMs: `${n(p.readServiceMs, 1)} ms`,
    writeMs: `${n(p.writeServiceMs, 1)} ms`,
    readCap: n(p.readCapacityRps),
    writeCap: n(p.writeCapacityRps),
    capDefault: n(cap.readRps),
    writeCapDefault: n(cap.writeRps),
    avail: pct(locale, p.instanceAvailability, 3).replace(/([.,]\d*?)0+(\s?%)$/, '$1$2').replace(/[.,](\s?%)$/, '$1'),
    monthly: usd(locale, p.monthlyCostUsd),
    perMillion: usd(locale, p.costPerMillionRequestsUsd),
    at1k: usd(locale, Math.round((p.costPerMillionRequestsUsd * REQUESTS_PER_MONTH_AT_1K) / 1_000_000)),
  };
}

/** Replaces `{name}` with the engine number; unknown names stay visible so the sheet test catches them. */
export function fillFacts(text: string, facts: Record<string, string>): string {
  return text.replace(/\{([a-zA-Z0-9]+)\}/g, (all, key: string) => facts[key] ?? all);
}
