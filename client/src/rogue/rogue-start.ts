import { CURRENT_RULES_ID, dailySeed, getRuleset, isUtcDate, parseSeed, utcDay } from '@sdq/shared';
import type { RogueStart } from './rogue-controller';

export const ULTIMATO_PARAM = 'ultimato';
const LINK_PARAMS = [ULTIMATO_PARAM, 'date', 'rules', 'r', 'duel'];

function validDate(date: string): boolean {
  try {
    return isUtcDate(date);
  } catch {
    return false;
  }
}

/** A fresh uint32 for "Semente livre" with the field left empty. */
export function randomSeed(): number {
  const buf = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
    return buf[0]!;
  }
  return (Date.now() * 2654435761) >>> 0;
}

/**
 * Ultimato links (RG-01.3 and the share links of the end screen):
 * `?ultimato=<seed>`, `?ultimato=<seed>&rules=v3`, `?ultimato=daily&date=AAAA-MM-DD` (no date = today).
 * A daily date that is not today plays that day's seed as a free run. `start` is null when the link is invalid.
 */
export function readUltimatoParam(search: string, now: Date = new Date()): { present: false } | { present: true; raw: string; start: RogueStart | null } {
  const params = new URLSearchParams(search);
  const raw = params.get(ULTIMATO_PARAM);
  if (raw === null) return { present: false };
  const rules = params.get('rules');
  if (rules !== null && getRuleset(rules) === null) return { present: true, raw, start: null };
  if (raw.trim().toLowerCase() === 'daily') {
    const today = utcDay(now);
    const date = params.get('date') ?? today;
    if (!validDate(date)) return { present: true, raw: `${raw} ${date}`, start: null };
    return { present: true, raw, start: date === today ? { kind: 'daily', date } : { kind: 'free', seed: dailySeed(date) } };
  }
  const seed = parseSeed(raw);
  return { present: true, raw, start: seed === null ? null : { kind: 'free', seed } };
}

/** "Jogar de novo" on the end screen: the same seed in the same mode (a past day's daily replays as a free run of its seed). */
export function replayStartOf(state: { mode: 'daily' | 'free'; seed: number; dailyDate: string | null }, now: Date = new Date()): RogueStart {
  if (state.mode === 'daily' && state.dailyDate && state.dailyDate === utcDay(now)) return { kind: 'daily', date: state.dailyDate };
  return { kind: 'free', seed: state.seed };
}

/** Query string of the game URL for a run (null removes the Ultimato params, others are kept). */
export function withUltimatoParam(search: string, run: { mode: 'daily' | 'free'; seed: number; dailyDate: string | null } | null): string {
  const params = new URLSearchParams(search);
  for (const p of LINK_PARAMS) params.delete(p);
  if (run) {
    if (run.mode === 'daily' && run.dailyDate) {
      params.set(ULTIMATO_PARAM, 'daily');
      params.set('date', run.dailyDate);
    } else {
      params.set(ULTIMATO_PARAM, String(run.seed));
      params.set('rules', CURRENT_RULES_ID);
    }
  }
  const q = params.toString();
  return q ? `?${q}` : '';
}
