import type { FxEvent } from '../vfx/fx-events';

/** The themed sound kit (AD-172): one cue per game moment, synthesized on the fly (no audio files). */
export const SFX_IDS = [
  'rune-drop',
  'connect',
  'horde-start',
  'bottleneck',
  'node-down',
  'judge-note',
  'seal',
  'victory',
  'defeat',
  'palette',
  'grimoire-open',
] as const;

export type SfxId = (typeof SFX_IDS)[number];

export interface SfxCue {
  id: SfxId;
  /** Seconds after the event. */
  at: number;
}

/** Which themed sound a game event makes, or null when it keeps the effect layer's own short tone (or none). */
export function sfxForFx(e: FxEvent): readonly SfxCue[] | null {
  switch (e.kind) {
    case 'node.summoned':
      return [{ id: 'rune-drop', at: 0 }];
    case 'edge.created':
      return [{ id: 'connect', at: 0 }];
    case 'sim.started':
    case 'rogue.wave.started':
      return [{ id: 'horde-start', at: 0 }];
    case 'node.heat':
      return e.level === 'hot' || e.level === 'saturated' ? [{ id: 'bottleneck', at: 0 }] : null;
    case 'node.down':
      return [{ id: 'node-down', at: 0 }];
    case 'mission.victory':
      return [
        { id: 'seal', at: 0 },
        { id: 'victory', at: 0.45 },
      ];
    case 'rogue.run.victory':
    case 'boss.slain':
      return [{ id: 'victory', at: 0 }];
    case 'rogue.run.broken':
    case 'boss.prevailed':
      return [{ id: 'defeat', at: 0 }];
    default:
      return null;
  }
}
