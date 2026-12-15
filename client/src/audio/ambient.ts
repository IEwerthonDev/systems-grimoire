import { loadPreferences } from '../storage/preferences';
import { getAudioContext, type AudioContextLike } from './sound';
import type { AmbientMood, AmbientVoice } from './ambient-kit';

/** Configurações mudaram "Sons", "Volume" ou "Som ambiente". */
export const AMBIENT_PREFS_EVENT = 'sdq-ambient-prefs';

type Kit = typeof import('./ambient-kit');

export interface AmbientOptions {
  storage?: Storage;
  /** Injetados nos testes. */
  context?: AudioContextLike | null;
  loadKit?: () => Promise<Kit>;
}

export interface Ambient {
  /** Calmo no desenho, tenso na horda; null cala. */
  setMood(mood: AmbientMood | null): void;
  destroy(): void;
}

function publish(mood: AmbientMood | null, playing: boolean): void {
  if (typeof window === 'undefined' || !window.__GAME_STATE__) return;
  window.__GAME_STATE__.ambient = { mood, playing };
}

/**
 * Som ambiente (desligado de fábrica): toca só com "Sons" e "Som ambiente" ligados, volume acima de zero e a aba à
 * vista; o módulo da síntese é baixado na primeira vez que precisa tocar. Aba escondida para o som (não só abaixa).
 */
export function createAmbient(options: AmbientOptions = {}): Ambient {
  const loadKit = options.loadKit ?? (() => import('./ambient-kit'));
  let mood: AmbientMood | null = null;
  let voice: AmbientVoice | null = null;
  let starting = false;
  let destroyed = false;

  const volume = (): number => {
    try {
      const p = loadPreferences(options.storage);
      if (!p.soundEnabled || !p.ambientEnabled) return 0;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return 0;
      return p.soundVolume / 100;
    } catch {
      return 0;
    }
  };

  const sync = (): void => {
    if (destroyed) return;
    const v = volume();
    if (!mood || v <= 0) {
      voice?.stop();
      voice = null;
      publish(mood, false);
      return;
    }
    if (voice) {
      voice.setMood(mood);
      voice.setVolume(v);
      publish(mood, true);
      return;
    }
    if (starting) return;
    const ctx = options.context !== undefined ? options.context : getAudioContext();
    if (!ctx) {
      publish(mood, false);
      return;
    }
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    starting = true;
    void loadKit()
      .then((kit) => {
        starting = false;
        const vol = volume();
        if (destroyed || !mood || vol <= 0 || voice) return sync();
        voice = kit.startAmbient(ctx as unknown as BaseAudioContext, vol, mood);
        publish(mood, true);
      })
      .catch(() => {
        starting = false;
        publish(mood, false);
      });
  };

  const onChange = (): void => sync();
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onChange);
  if (typeof window !== 'undefined') window.addEventListener(AMBIENT_PREFS_EVENT, onChange);

  return {
    setMood(next) {
      mood = next;
      sync();
    },
    destroy() {
      destroyed = true;
      voice?.stop(0.3);
      voice = null;
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onChange);
      if (typeof window !== 'undefined') window.removeEventListener(AMBIENT_PREFS_EVENT, onChange);
      publish(null, false);
    },
  };
}

/** Qual clima cada momento do jogo pede: a horda (missão, Laboratório ou onda do Ultimato) aperta; o fim dela acalma. */
export function ambientMoodFor(kind: string): AmbientMood | null {
  switch (kind) {
    case 'sim.started':
    case 'rogue.wave.started':
    case 'boss.entered':
      return 'tense';
    case 'sim.stopped':
    case 'rogue.wave.cleared':
    case 'rogue.wave.wounded':
    case 'rogue.run.broken':
    case 'rogue.run.victory':
    case 'mission.victory':
      return 'calm';
    default:
      return null;
  }
}
