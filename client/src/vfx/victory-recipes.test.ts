import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSoundContextForTests, type AudioContextLike } from '../audio/sound';
import { setLocale } from '../i18n/locale';
import { createEffectsDirector } from './effects-director';
import { createFakeStage } from './fake-stage';
import { createFxSound } from './fx-sound';
import type { FxEvent } from './fx-events';

function audio(): AudioContextLike & { tones: number[] } {
  const tones: number[] = [];
  return {
    state: 'running',
    currentTime: 0,
    destination: {},
    tones,
    resume: vi.fn(async () => undefined),
    createOscillator: () => ({
      type: 'sine',
      frequency: { setValueAtTime: (f: number) => void tones.push(f) },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }),
    createGain: () => ({ gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: vi.fn() }),
  };
}

function setup(opts: { reduced?: boolean } = {}) {
  let clock = 0;
  const stage = createFakeStage([], [], { 'victory-seal': { x: 200, y: 100 }, loot: { x: 300, y: 400 } });
  const heard: FxEvent[] = [];
  const director = createEffectsDirector({ stage, quality: 'high', reduced: () => opts.reduced ?? false, now: () => clock, frame: null, random: () => 0.5, sound: (e) => void heard.push(e) });
  const advance = (ms: number): void => {
    for (let left = ms; left > 0; left -= 16) {
      clock += Math.min(16, left);
      director.tick();
    }
  };
  return { stage, director, advance, heard };
}

const victory: FxEvent = { kind: 'mission.victory', missionId: 'url-shortener', boss: false };
const loot: FxEvent = { kind: 'mission.loot', index: 2, item: '0-seal', rarity: 'unique' };

describe('efeitos da tela de vitória (AD-119)', () => {
  beforeEach(() => {
    setLocale('pt-BR');
    resetSoundContextForTests();
  });

  it('vitória carimba o selo e varre a tela de vitória com a luz dourada; cada item do espólio ganha anel e faíscas', () => {
    const { stage, director, advance, heard } = setup();
    director.emit(victory);
    advance(400);
    expect(stage.motions).toEqual(expect.arrayContaining([{ name: 'stamp', anchor: 'victory-seal' }, { name: 'sweep', ms: 900, anchor: 'victory' }]));
    director.emit(loot);
    advance(50);
    expect(stage.motions.some((m) => m.name === 'ring' && m.tone === 'gold')).toBe(true);
    expect(heard.map((e) => e.kind)).toEqual(['mission.victory', 'mission.loot']);
  });

  it('com movimento reduzido nada voa, mas o som ainda toca', () => {
    const { stage, director, advance, heard } = setup({ reduced: true });
    director.emit(victory);
    director.emit(loot);
    advance(1000);
    expect(stage.motions).toEqual([]);
    expect(heard).toHaveLength(2);
  });

  it('fanfarra e sino do espólio só tocam com o som ligado; o sino sobe a cada item', () => {
    const cues: string[] = [];
    createFxSound({ enabled: () => true, sfx: (id) => void cues.push(id) })(victory);
    expect(cues).toEqual(['seal', 'victory']);
    const low = audio();
    createFxSound({ enabled: () => true, context: low })({ kind: 'mission.loot', index: 0, item: 'a', rarity: 'magic' });
    const high = audio();
    createFxSound({ enabled: () => true, context: high })({ kind: 'mission.loot', index: 5, item: 'b', rarity: 'magic' });
    expect(high.tones[0]!).toBeGreaterThan(low.tones[0]!);
    const silent: string[] = [];
    createFxSound({ enabled: () => false, sfx: (id) => void silent.push(id) })(victory);
    expect(silent).toEqual([]);
    const off = audio();
    createFxSound({ enabled: () => false, context: off })(loot);
    expect(off.tones).toEqual([]);
  });
});
