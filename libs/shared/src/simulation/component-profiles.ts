import type { ComponentType } from '../schema/component-types';
import { CACHE_NODE_BASE_USD } from './cache-hit-rate';

export type FlowRole =
  | 'source'
  | 'distributor'
  | 'edge_cache'
  | 'cache'
  | 'compute'
  | 'store'
  | 'queue'
  | 'consumer'
  | 'sink';

export interface ComponentProfile {
  role: FlowRole;
  readServiceMs: number;
  writeServiceMs: number;
  readCapacityRps: number;
  writeCapacityRps: number;
  instanceAvailability: number;
  monthlyCostUsd: number;
  costPerMillionRequestsUsd: number;
  /** CPU time one request burns (the rest of the service time is waiting on I/O); sized compute only. */
  cpuMsPerRequest?: number;
}

const UNLIMITED = Number.POSITIVE_INFINITY;

/**
 * Steady-state availability (MTBF ÷ (MTBF + MTTR)) of one instance we run ourselves: deploys, host
 * failures and maintenance take a lone instance down ~3.6 h a month. Acute failures (disasters,
 * curses) are modelled apart, by the chaos effects.
 */
export const SELF_RUN_INSTANCE_AVAILABILITY = 0.995;
/** Managed services already run spread over zones behind the provider's own failover. */
export const MANAGED_AVAILABILITY = 0.9999;
/** Most a redundant fleet gets: the load balancer and the zone it sits in still fail. */
export const REDUNDANCY_CEILING = 0.9999;
const SELF = SELF_RUN_INSTANCE_AVAILABILITY;

/** The outbox row written in the same transaction as the order: half a write more on the source database per event. */
export const OUTBOX_WRITE_EXTRA = 0.5;
/** Polling the outbox table spends the relay on queries that find nothing: it moves 60 % of what tailing the log moves. */
export const OUTBOX_POLLING_CAPACITY_SHARE = 0.6;
/** Tailing the database log hands an event to the relay ~0.1 s after the commit. */
export const OUTBOX_LOG_TAILING_DELAY_MS = 100;
const MANAGED = MANAGED_AVAILABILITY;
/**
 * Share of requests that ask DNS at all (AD-152): browser, OS and resolver keep the answer for the TTL, so a client
 * looks the name up about once a minute, not once per request. Only that share loads the DNS and pays its time.
 */
export const DNS_LOOKUP_SHARE = 0.01;
/**
 * Executions a serverless platform runs at once per account and region (AD-153; AWS Lambda's default is 1,000). It
 * starts and stops instances on its own, so the player picks no replicas: throughput = limit ÷ service time
 * (Little's Law), and above it the platform throttles the excess (429).
 */
export const SERVERLESS_CONCURRENCY_LIMIT = 1000;
/**
 * Auth with stateless tokens (AD-155): the gateway or the app checks the JWT signature locally, so only the requests
 * that log in or refresh a token reach the Auth Service. Assumed: one login every 200 requests (0.5 %) and one request
 * every 10 s per active user, so one refresh per `tokenTtlSec ÷ 10` requests (TTL of 1 h → 0.28 %).
 */
export const AUTH_LOGIN_SHARE = 0.005;
export const AUTH_SECONDS_BETWEEN_REQUESTS = 10;

/** Share of the requests that call the Auth Service when it hands out JWTs with this lifetime (login + refresh). */
export function jwtAuthShare(tokenTtlSec: number): number {
  return Math.min(1, AUTH_LOGIN_SHARE + AUTH_SECONDS_BETWEEN_REQUESTS / Math.max(1, tokenTtlSec));
}

export const DEFAULT_VCPU = 4;
export const VCPU_SIZES: readonly number[] = [1, 2, 4, 8, 16, 32, 64];
export const COMPUTE_USD_PER_VCPU_MONTH = 15.5;

/**
 * Game server (AD-165). It keeps every match in memory and advances it `tickRate` times per second; one player costs
 * this much CPU on each tick (movement, hit checks and the state sent back to them).
 */
export const GAME_CPU_MS_PER_PLAYER_TICK = 0.25;
/** Ticks per second the Inspector offers; 30 is the default, 128 the competitive shooter. */
export const GAME_TICK_RATES: readonly number[] = [10, 20, 30, 60, 128];
export const DEFAULT_GAME_TICK_RATE = 30;
export const DEFAULT_PLAYERS_PER_MATCH = 10;
export const MIN_PLAYERS_PER_MATCH = 2;
export const MAX_PLAYERS_PER_MATCH = 100;
/** Inputs a player's client sends per second, whatever the server tick: turns requests per second into players. */
export const GAME_INPUTS_PER_PLAYER_SEC = 30;
/** How long a match lasts: after a scale-out, the full replicas only empty as their matches end. */
export const GAME_MATCH_MINUTES = 20;

export interface GameServerSizing {
  tickRate: number;
  playersPerMatch: number;
  vcpu: number;
}

/** Whole matches one replica simulates: a match never spans two servers, so a slice that does not fit a match is idle. */
export function gameMatchesPerReplica(s: GameServerSizing): number {
  const cpuMsPerMatchSecond = Math.max(1, s.tickRate) * GAME_CPU_MS_PER_PLAYER_TICK * Math.max(1, s.playersPerMatch);
  return Math.floor((Math.max(0, s.vcpu) * 1000) / cpuMsPerMatchSecond + 1e-9);
}

/** Players one replica holds at once: whole matches × players per match. */
export function gamePlayersPerReplica(s: GameServerSizing): number {
  return gameMatchesPerReplica(s) * Math.max(1, s.playersPerMatch);
}

/** Inputs per second one replica takes: its players × the inputs each sends. */
export function gameRpsPerReplica(s: GameServerSizing): number {
  return gamePlayersPerReplica(s) * GAME_INPUTS_PER_PLAYER_SEC;
}

/** An input waits for the next tick: half the tick interval on average. */
export function gameTickWaitMs(tickRate: number): number {
  return 1000 / (2 * Math.max(1, tickRate));
}

function uniform(
  role: FlowRole,
  serviceMs: number,
  capacityRps: number,
  instanceAvailability: number,
  monthlyCostUsd: number,
  costPerMillionRequestsUsd = 0,
): ComponentProfile {
  return {
    role,
    readServiceMs: serviceMs,
    writeServiceMs: serviceMs,
    readCapacityRps: capacityRps,
    writeCapacityRps: capacityRps,
    instanceAvailability,
    monthlyCostUsd,
    costPerMillionRequestsUsd,
  };
}

export const COMPONENT_PROFILES: Record<ComponentType, ComponentProfile> = {
  client_web: uniform('source', 0, UNLIMITED, 1, 0),
  client_mobile: uniform('source', 0, UNLIMITED, 1, 0),
  dns: uniform('distributor', 1, 200_000, 0.99999, 1, 0),
  cdn: { ...uniform('edge_cache', 8, 100_000, MANAGED, 20, 0.1), writeServiceMs: 2 },
  waf: uniform('distributor', 1, 40_000, MANAGED, 25, 0.6),
  load_balancer: uniform('distributor', 0.5, 50_000, MANAGED, 20, 0.05),
  api_gateway: uniform('distributor', 4, 10_000, SELF, 30, 0.1),
  reverse_proxy: uniform('distributor', 1, 30_000, SELF, 30),
  rate_limiter: uniform('distributor', 1, 50_000, SELF, 30),
  app_server: { ...uniform('compute', 12, 2_000, SELF, 62), writeServiceMs: 18, cpuMsPerRequest: 2 },
  microservice: { ...uniform('compute', 8, 2_500, SELF, 62), writeServiceMs: 12, cpuMsPerRequest: 1.6 },
  serverless: { ...uniform('compute', 20, 10_000, 0.9995, 0, 0.4), writeServiceMs: 25 },
  auth_service: uniform('compute', 3, 5_000, SELF, 62),
  websocket_gateway: uniform('compute', 2, 10_000, SELF, 62),
  worker: uniform('consumer', 40, 100, SELF, 62),
  cache_redis: { ...uniform('cache', 0.5, 100_000, SELF, CACHE_NODE_BASE_USD), writeServiceMs: 0.6 },
  sql_db: {
    role: 'store',
    readServiceMs: 2,
    writeServiceMs: 8,
    readCapacityRps: 5_000,
    writeCapacityRps: 1_200,
    instanceAvailability: SELF,
    monthlyCostUsd: 190,
    costPerMillionRequestsUsd: 0,
  },
  nosql_db: {
    role: 'store',
    readServiceMs: 3,
    writeServiceMs: 4,
    readCapacityRps: 10_000,
    writeCapacityRps: 5_000,
    instanceAvailability: SELF,
    monthlyCostUsd: 150,
    costPerMillionRequestsUsd: 0.25,
  },
  object_storage: {
    role: 'store',
    readServiceMs: 40,
    writeServiceMs: 60,
    readCapacityRps: 5_500,
    writeCapacityRps: 3_500,
    instanceAvailability: MANAGED,
    monthlyCostUsd: 25,
    costPerMillionRequestsUsd: 0.4,
  },
  search_engine: {
    role: 'store',
    readServiceMs: 20,
    writeServiceMs: 50,
    readCapacityRps: 2_000,
    writeCapacityRps: 500,
    instanceAvailability: SELF,
    monthlyCostUsd: 180,
    costPerMillionRequestsUsd: 0,
  },
  message_queue: { ...uniform('queue', 2, 10_000, 0.9995, 30, 0.4), writeServiceMs: 4 },
  kafka: { ...uniform('queue', 3, 50_000, SELF, 220), writeServiceMs: 6 },
  pub_sub: uniform('queue', 5, 30_000, 0.9995, 20, 0.4),
  outbox_relay: uniform('queue', OUTBOX_LOG_TAILING_DELAY_MS, 5_000, SELF, 45),
  game_server: uniform(
    'compute',
    gameTickWaitMs(DEFAULT_GAME_TICK_RATE),
    gameRpsPerReplica({ tickRate: DEFAULT_GAME_TICK_RATE, playersPerMatch: DEFAULT_PLAYERS_PER_MATCH, vcpu: DEFAULT_VCPU }),
    SELF,
    COMPUTE_USD_PER_VCPU_MONTH * DEFAULT_VCPU,
  ),
  monitoring: uniform('sink', 0, 100_000, 0.999, 40),
  logging: uniform('sink', 0, 100_000, 0.999, 60),
  notification: uniform('sink', 0, 1_000, 0.999, 20, 0.5),
};

export const TRAFFIC_TIER_RPS: Record<number, number> = {
  1: 500,
  2: 2_000,
  3: 8_000,
  4: 25_000,
  5: 80_000,
};

/** One vCPU gives 1000 ms of CPU per second: requests per second = vCPU × 1000 ÷ CPU ms per request. */
export function rpsPerReplica(vcpu: number, cpuMsPerRequest: number): number {
  return (Math.max(0, vcpu) * 1000) / Math.max(cpuMsPerRequest, 1e-9);
}

/** Requests per second one replica of a sized compute type serves, or null when the type is not sized in vCPU. */
export function computeRpsPerReplica(type: ComponentType, vcpu: number): number | null {
  const cpuMs = COMPONENT_PROFILES[type].cpuMsPerRequest;
  return cpuMs == null ? null : rpsPerReplica(vcpu, cpuMs);
}

export function computeMonthlyCostUsd(vcpu: number): number {
  return COMPUTE_USD_PER_VCPU_MONTH * Math.max(0, vcpu);
}

/** Copies a managed NoSQL store keeps of every shard (quorum = 2 of 3). */
export const NOSQL_REPLICATION_FACTOR = 3;
export const INTRA_DC_HOP_MS = 0.5;
export const DEFAULT_CLIENT_RTT_MS = 30;
/** The client gives up after this long: a request that would wait longer (waiting room, read through a queue) fails. */
export const CLIENT_TIMEOUT_MS = 30_000;
/**
 * Extra round trip of a phone on a mobile network (AD-157): the radio leg to the tower and the operator's core add
 * about 40 ms on 4G over a desktop on cable or fibre (30 ms → 70 ms). A CDN edge near the user does not shorten it.
 */
export const MOBILE_RADIO_RTT_MS = 40;
export const CDN_EDGE_RTT_MS = 12;
export const SECONDS_PER_MONTH = 2_592_000;

export function profileOf(type: ComponentType): ComponentProfile {
  return COMPONENT_PROFILES[type];
}
