import type { ComponentType } from '../schema/component-types';
import { SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';
import type { MissionId } from './types';

/**
 * Runes each mission of the track brings to the Grimório (AD-116), in track order. Each set is what that
 * mission teaches: reads that scale (F1), protecting the edge and working off the hot path (F2), real time
 * and fan-out of events (M1), services, media and search for a feed (M2), and operating it all in production, events published without dual write included (D1).
 */
export const MISSION_RUNES: Readonly<Record<MissionId, readonly ComponentType[]>> = {
  'url-shortener': ['client_web', 'client_mobile', 'dns', 'cdn', 'load_balancer', 'app_server', 'cache_redis', 'sql_db', 'nosql_db'],
  'rate-limiter': ['api_gateway', 'rate_limiter', 'auth_service', 'waf', 'reverse_proxy', 'message_queue', 'worker'],
  'chat-system': ['websocket_gateway', 'pub_sub', 'kafka', 'notification'],
  'news-feed': ['microservice', 'object_storage', 'search_engine'],
  'delivery-app': ['serverless', 'outbox_relay', 'monitoring', 'logging'],
};

/**
 * Runes no mission of the track brings: they only open in the Laboratório (AD-165). The Game Server fits none of the
 * five problems, and the Ultimato ruleset `v3` knows nothing of it.
 */
export const LAB_ONLY_RUNES: readonly ComponentType[] = ['game_server'];

/** Whether the Grimório of this mode shows the rune at all: Laboratório-only runes stay out of missions and the Ultimato. */
export function runeShownIn(type: ComponentType, where: { sandbox: boolean }): boolean {
  return where.sandbox || !LAB_ONLY_RUNES.includes(type);
}

const TRACK = Object.keys(MISSION_RUNES) as MissionId[];

const isTrackMission = (id: string): id is MissionId => (TRACK as string[]).includes(id);

/** 1-based position of the mission on the track; 0 when it is not a track mission. */
export function missionNumber(id: string): number {
  return isTrackMission(id) ? TRACK.indexOf(id) + 1 : 0;
}

/** Mission whose Grimório first has this rune. */
export function runeUnlockMission(type: ComponentType): MissionId | null {
  return TRACK.find((id) => MISSION_RUNES[id].includes(type)) ?? null;
}

/**
 * Runes open while playing `missionId`: its own and those of every mission before it, plus those of any later
 * mission already sealed (unlocks are kept). Null for anything outside the track (sandbox, lab, Ultimato): no lock.
 */
export function unlockedRunes(missionId: string, sealed: (id: MissionId) => boolean = () => false): ReadonlySet<ComponentType> | null {
  if (!isTrackMission(missionId)) return null;
  const sealedReach = TRACK.reduce((reach, id, i) => (sealed(id) ? i : reach), -1);
  const reach = Math.max(TRACK.indexOf(missionId), sealedReach);
  return new Set(TRACK.slice(0, reach + 1).flatMap((id) => MISSION_RUNES[id]));
}

/**
 * Whether a drawing judged for `problemId` may already have this rune: no problem (Ultimato, mentor without
 * context) and the Laboratório have every rune; a track mission has the runes open up to it; an archived
 * problem has none of the runes the track introduces later than F1.
 */
export function runeAvailableIn(type: ComponentType, problemId?: string): boolean {
  if (problemId === undefined || problemId === SANDBOX_PROBLEM_ID) return true;
  if (LAB_ONLY_RUNES.includes(type)) return false;
  const open = unlockedRunes(problemId);
  return open ? open.has(type) : MISSION_RUNES['url-shortener'].includes(type);
}

/** Runes this mission introduces to a player who has not gone past it; empty for the first mission. */
export function newRunesOf(missionId: string): readonly ComponentType[] {
  return isTrackMission(missionId) && TRACK.indexOf(missionId) > 0 ? MISSION_RUNES[missionId] : [];
}
