import { loadPreferences } from '../storage/preferences';
import { getAudioContext, type AudioContextLike } from './sound';
import type { SfxId } from './sfx-events';

type Kit = typeof import('./sfx-kit');

export interface PlaySfxOptions {
  storage?: Storage;
  /** Seconds from now. */
  at?: number;
  /** Injected for tests. */
  context?: AudioContextLike | null;
  now?: () => number;
}

const MIN_GAP_MS = 80;
let kit: Promise<Kit> | null = null;
const lastAt = new Map<SfxId, number>();

/** Whether a sound may play now: "Sons" on, volume above zero and the tab in view. */
export function sfxVolume(storage?: Storage): number {
  try {
    const prefs = loadPreferences(storage);
    if (!prefs.soundEnabled) return 0;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return 0;
    return prefs.soundVolume / 100;
  } catch {
    return 0;
  }
}

function record(id: SfxId): void {
  if (typeof window === 'undefined' || !window.__GAME_STATE__) return;
  const prev = window.__GAME_STATE__.sfx;
  window.__GAME_STATE__.sfx = { last: id, count: (prev?.count ?? 0) + 1 };
}

/**
 * Plays a themed sound (AD-172). Muted, at volume 0 or with the tab hidden nothing happens and the synth module is
 * never fetched; the first sound loads it (a chunk of its own, so the landing never pays for it).
 */
export function playSfx(id: SfxId, options: PlaySfxOptions = {}): void {
  const volume = sfxVolume(options.storage);
  if (volume <= 0) return;
  const now = (options.now ?? Date.now)();
  if (now - (lastAt.get(id) ?? -Infinity) < MIN_GAP_MS) return;
  lastAt.set(id, now);
  record(id);
  const ctx = options.context !== undefined ? options.context : getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  kit ??= import('./sfx-kit');
  void kit
    .then((k) => k.renderSfx(ctx as unknown as BaseAudioContext, id, { at: options.at ?? 0, volume }))
    .catch(() => undefined);
}

/** Test helper. */
export function resetSfxForTests(): void {
  lastAt.clear();
}
