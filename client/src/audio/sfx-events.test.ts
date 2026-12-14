import { describe, expect, it } from 'vitest';
import { RECIPES } from './sfx-kit';
import { SFX_IDS, sfxForFx } from './sfx-events';
import type { FxEvent } from '../vfx/fx-events';

const ids = (e: FxEvent) => sfxForFx(e)?.map((c) => c.id) ?? null;

describe('themed sound kit: which moment makes which sound (AD-172)', () => {
  it('each moment of the brief has its own sound', () => {
    expect(ids({ kind: 'node.summoned', nodeId: 'a' })).toEqual(['rune-drop']);
    expect(ids({ kind: 'edge.created', edgeId: 'e', from: 'a', to: 'b' })).toEqual(['connect']);
    expect(ids({ kind: 'sim.started' })).toEqual(['horde-start']);
    expect(ids({ kind: 'rogue.wave.started', round: 1, rps: 1000, durationMs: 1000, beats: [], labels: {} })).toEqual(['horde-start']);
    expect(ids({ kind: 'node.heat', nodeId: 'a', label: 'App', level: 'hot', utilization: 0.95, reason: null })).toEqual(['bottleneck']);
    expect(ids({ kind: 'node.heat', nodeId: 'a', label: 'App', level: 'saturated', utilization: 1.2, reason: null })).toEqual(['bottleneck']);
    expect(ids({ kind: 'node.down', nodeId: 'a', label: 'App', cause: '' })).toEqual(['node-down']);
    expect(ids({ kind: 'rogue.run.victory', score: 10 })).toEqual(['victory']);
    expect(ids({ kind: 'boss.slain', name: 'x' })).toEqual(['victory']);
    expect(ids({ kind: 'rogue.run.broken', score: 0 })).toEqual(['defeat']);
    expect(ids({ kind: 'boss.prevailed', name: 'x', phase: 'p', nodeId: null, label: null })).toEqual(['defeat']);
  });

  it('a sealed mission stamps the seal first, then the victory jingle', () => {
    expect(sfxForFx({ kind: 'mission.victory', missionId: 'url-shortener', boss: false })).toEqual([
      { id: 'seal', at: 0 },
      { id: 'victory', at: 0.45 },
    ]);
  });

  it('a card only warming up makes no bell; small moments keep their short tone (no themed cue)', () => {
    expect(sfxForFx({ kind: 'node.heat', nodeId: 'a', label: 'App', level: 'warm', utilization: 0.75, reason: null })).toBeNull();
    expect(sfxForFx({ kind: 'mission.loot', index: 0, item: 'a', rarity: 'magic' })).toBeNull();
    expect(sfxForFx({ kind: 'sim.stopped' })).toBeNull();
  });

  it('every sound of the kit has a synth recipe (no audio file)', () => {
    expect(Object.keys(RECIPES).sort()).toEqual([...SFX_IDS].sort());
  });
});
