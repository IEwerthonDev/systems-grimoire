import { playTones, type AudioContextLike, type Tone } from '../audio/sound';
import { sfxForFx, type SfxId } from '../audio/sfx-events';
import { playSfx } from '../audio/sfx';
import type { FxEvent } from './fx-events';

export interface FxSoundOptions {
  /** The player's "Sons" setting. */
  enabled: () => boolean;
  /** The "Volume" setting, 0–1 (AD-172). */
  volume?: () => number;
  /** Themed kit player; injected for tests. */
  sfx?: (id: SfxId, at: number) => void;
  /** Injected for tests. */
  context?: AudioContextLike | null;
  now?: () => number;
}

const CRACK_GAP_MS = 3000;

const arpeggio = (freqs: number[], step: number, dur: number, gain = 0.06): Tone[] => freqs.map((freq, i) => ({ freq, at: i * step, dur, gain }));

function phrase(e: FxEvent): Tone[] | null {
  switch (e.kind) {
    case 'rogue.card.shown':
      return [{ freq: e.offer === 'curse' ? 196 : 392, dur: 0.05, gain: 0.025, type: 'triangle' }];
    case 'rogue.card.selected':
      return [{ freq: e.offer === 'curse' ? 330 : 660, dur: 0.07, gain: 0.04 }];
    case 'rogue.card.confirmed':
      return e.offer === 'curse' ? arpeggio([147, 98], 0.12, 0.3, 0.07) : arpeggio([440, 660, 880], 0.09, 0.2, 0.05);
    case 'rogue.curse.applied':
      return [
        { freq: 98, dur: 1.2, gain: 0.08 },
        { freq: 147, dur: 1.2, gain: 0.05 },
        { freq: 1400, at: 0.65, dur: 0.03, gain: 0.02, type: 'square' },
        { freq: 1200, at: 0.72, dur: 0.03, gain: 0.02, type: 'square' },
        { freq: 1000, at: 0.79, dur: 0.03, gain: 0.02, type: 'square' },
      ];
    case 'rogue.curse.lifted':
      return arpeggio([392, 523], 0.08, 0.16, 0.04);
    case 'rogue.boon.applied':
      return [
        { freq: 440, dur: 0.18, gain: 0.04 },
        { freq: 660, at: 0.18, dur: 0.18, gain: 0.04 },
        { freq: 880, at: 0.36, dur: 0.3, gain: 0.05 },
        { freq: 1760, at: 0.6, dur: 0.06, gain: 0.03 },
      ];
    case 'rogue.relic.gained':
      /* rings when the orb lands on the relic shelf (recipes: RELIC_DELAY_MS + flight) */
      return arpeggio([784, 1175], 0.1, 0.25, 0.04).map((tone) => ({ ...tone, at: (tone.at ?? 0) + 1.2 }));
    case 'rogue.wave.cleared':
      return arpeggio([523, 659, 784], 0.07, 0.22, 0.05);
    case 'rogue.wave.fixed':
      return arpeggio([440, 659], 0.07, 0.18, 0.04);
    case 'rogue.wave.strike':
      return [{ freq: 90, dur: 0.18, gain: 0.08 }];
    case 'rogue.wave.wounded':
      return arpeggio([220, 196, 147], 0.11, 0.26, 0.06);
    case 'boss.entered':
      return [
        { freq: 55, dur: 0.6, gain: 0.1 },
        { freq: 82, at: 0.2, dur: 0.8, gain: 0.07 },
        { freq: 55, at: 0.9, dur: 0.5, gain: 0.1 },
      ];
    case 'boss.warning':
      return [
        { freq: 880, dur: 0.08, gain: 0.03, type: 'square' },
        { freq: 880, at: 0.2, dur: 0.08, gain: 0.03, type: 'square' },
      ];
    case 'boss.phase':
      return e.index > 0 ? [{ freq: 70, dur: 0.4, gain: 0.09 }] : null;
    case 'mission.loot': {
      const freq = Math.round(587 * 2 ** (Math.min(e.index, 12) / 12));
      const tones: Tone[] = [{ freq, dur: 0.14, gain: 0.04 }];
      if (e.rarity === 'unique' || e.rarity === 'rare') tones.push({ freq: freq * 2, at: 0.08, dur: 0.2, gain: 0.025 });
      return tones;
    }
    case 'progress.levelup':
      return arpeggio([523, 659, 784, 1047], 0.08, 0.2, 0.05);
    case 'progress.achievement':
      return [{ freq: 1318, dur: 0.6, gain: 0.04 }];
    default:
      return null;
  }
}

/**
 * One sound per effect (VFX.md §2, VFX-14), behind the player's sound setting. The big moments use the themed kit
 * (AD-172: rune, arrow, horde, bottleneck, fall, seal, victory, defeat); the rest keep a short tone at the same volume.
 */
export function createFxSound(options: FxSoundOptions): (event: FxEvent) => void {
  const now = options.now ?? (() => Date.now());
  const sfx = options.sfx ?? ((id: SfxId, at: number) => playSfx(id, { at }));
  let lastCrack = -Infinity;
  return (event) => {
    if (!options.enabled()) return;
    const cues = sfxForFx(event);
    if (cues) {
      if (event.kind === 'node.heat') {
        if (now() - lastCrack < CRACK_GAP_MS) return;
        lastCrack = now();
      }
      for (const cue of cues) sfx(cue.id, cue.at);
      return;
    }
    const tones = phrase(event);
    const ctx = options.context !== undefined ? { context: options.context } : {};
    if (tones) playTones(tones, { ...ctx, volume: options.volume?.() ?? 1 });
  };
}
