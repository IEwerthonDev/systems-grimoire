import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { savePreferences } from '../storage/preferences';
import type { GameState } from '../test-hook';
import { AMBIENT_PREFS_EVENT, ambientMoodFor, createAmbient } from './ambient';
import type { AmbientMood } from './ambient-kit';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('som ambiente', () => {
  let storage: Storage;
  let moods: AmbientMood[];
  let stops: number;
  let volumes: number[];
  const kit = () => ({
    startAmbient: vi.fn((_ctx: BaseAudioContext, volume: number, mood: AmbientMood) => {
      moods.push(mood);
      volumes.push(volume);
      return { setMood: (m: AmbientMood) => void moods.push(m), setVolume: (v: number) => void volumes.push(v), stop: () => void (stops += 1) };
    }),
    AMBIENT_LEVEL: 0.015,
  });
  const context = { state: 'running', currentTime: 0, resume: async () => undefined } as never;
  let visibility: DocumentVisibilityState;

  beforeEach(() => {
    storage = memoryStorage();
    moods = [];
    volumes = [];
    stops = 0;
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    window.__GAME_STATE__ = {} as GameState;
  });
  afterEach(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });

  it('desligado de fábrica: nem baixa o módulo da síntese', async () => {
    const loadKit = vi.fn(async () => kit());
    const a = createAmbient({ storage, context, loadKit: loadKit as never });
    a.setMood('calm');
    await flush();
    expect(loadKit).not.toHaveBeenCalled();
    expect(window.__GAME_STATE__.ambient).toEqual({ mood: 'calm', playing: false });
    a.destroy();
  });

  it('ligado: toca calmo, aperta na horda e acalma depois; volume segue as Configurações', async () => {
    savePreferences({ ambientEnabled: true, soundVolume: 50 }, storage);
    const loadKit = vi.fn(async () => kit());
    const a = createAmbient({ storage, context, loadKit: loadKit as never });
    a.setMood('calm');
    await flush();
    expect(loadKit).toHaveBeenCalledTimes(1);
    expect(window.__GAME_STATE__.ambient).toEqual({ mood: 'calm', playing: true });
    a.setMood(ambientMoodFor('sim.started'));
    a.setMood(ambientMoodFor('sim.stopped'));
    expect(moods).toEqual(['calm', 'tense', 'calm']);
    expect(volumes[0]).toBe(0.5);
    savePreferences({ soundVolume: 80 }, storage);
    window.dispatchEvent(new Event(AMBIENT_PREFS_EVENT));
    expect(volumes.at(-1)).toBe(0.8);
    a.destroy();
    expect(stops).toBe(1);
  });

  it('aba escondida para o som; ao voltar, toca de novo; "Sons" desligado também cala', async () => {
    savePreferences({ ambientEnabled: true }, storage);
    const a = createAmbient({ storage, context, loadKit: (async () => kit()) as never });
    a.setMood('tense');
    await flush();
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(stops).toBe(1);
    expect(window.__GAME_STATE__.ambient).toEqual({ mood: 'tense', playing: false });
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(window.__GAME_STATE__.ambient).toEqual({ mood: 'tense', playing: true });
    savePreferences({ soundEnabled: false }, storage);
    window.dispatchEvent(new Event(AMBIENT_PREFS_EVENT));
    expect(stops).toBe(2);
    a.destroy();
  });

  it('o clima de cada momento: horda e onda apertam, fim da horda e da onda acalmam, o resto não muda', () => {
    expect(ambientMoodFor('rogue.wave.started')).toBe('tense');
    expect(ambientMoodFor('rogue.wave.cleared')).toBe('calm');
    expect(ambientMoodFor('node.summoned')).toBeNull();
  });
});
