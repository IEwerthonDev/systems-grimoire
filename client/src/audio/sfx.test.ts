import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { playSfx, resetSfxForTests, sfxVolume } from './sfx';
import { savePreferences } from '../storage/preferences';
import type { GameState } from '../test-hook';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

describe('playSfx (AD-172)', () => {
  let storage: MemoryStorage;
  let clock = 0;
  const now = () => clock;
  const heard = () => window.__GAME_STATE__.sfx ?? null;

  beforeEach(() => {
    storage = new MemoryStorage();
    resetSfxForTests();
    clock = 1000;
    window.__GAME_STATE__ = {} as GameState;
  });
  afterEach(() => {
    window.__GAME_STATE__ = {} as GameState;
  });

  it('sound on by default at 60 %: the cue is played', () => {
    expect(sfxVolume(storage)).toBe(0.6);
    playSfx('rune-drop', { storage, context: null, now });
    expect(heard()).toEqual({ last: 'rune-drop', count: 1 });
  });

  it('muted or at volume 0: nothing plays', () => {
    savePreferences({ soundEnabled: false }, storage);
    playSfx('connect', { storage, context: null, now });
    expect(heard()).toBeNull();
    savePreferences({ soundEnabled: true, soundVolume: 0 }, storage);
    playSfx('connect', { storage, context: null, now });
    expect(heard()).toBeNull();
  });

  it('the same cue twice within 80 ms plays once (a pasted drawing does not machine-gun)', () => {
    playSfx('rune-drop', { storage, context: null, now });
    clock += 30;
    playSfx('rune-drop', { storage, context: null, now });
    expect(heard()?.count).toBe(1);
    clock += 100;
    playSfx('rune-drop', { storage, context: null, now });
    expect(heard()?.count).toBe(2);
  });
});
