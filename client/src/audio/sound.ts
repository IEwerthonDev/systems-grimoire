export type SoundId = 'place' | 'connect' | 'submit' | 'goal';

export interface PlaySoundOptions {
  enabled?: boolean;
  /** Master volume 0–1 from the "Volume" setting (AD-172). */
  volume?: number;
  /** Injected for tests. */
  context?: AudioContextLike | null;
}

export interface AudioContextLike {
  state: string;
  resume(): Promise<void>;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
  currentTime: number;
  destination: unknown;
}

interface OscillatorLike {
  type: string;
  frequency: { setValueAtTime(value: number, time: number): void };
  connect(node: unknown): void;
  start(time?: number): void;
  stop(time?: number): void;
}

interface GainLike {
  gain: {
    setValueAtTime(value: number, time: number): void;
    linearRampToValueAtTime(value: number, time: number): void;
  };
  connect(node: unknown): void;
}

const FREQUENCIES: Record<SoundId, number> = {
  place: 520,
  connect: 660,
  submit: 880,
  goal: 1760,
};

let sharedContext: AudioContextLike | null | undefined;

/** The page's single AudioContext, created on first use (null where Web Audio is missing). */
export function getAudioContext(): AudioContextLike | null {
  if (sharedContext !== undefined) {
    return sharedContext;
  }
  try {
    const Ctx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!Ctx) {
      sharedContext = null;
      return null;
    }
    sharedContext = new Ctx() as unknown as AudioContextLike;
    return sharedContext;
  } catch {
    sharedContext = null;
    return null;
  }
}

/** Test helper — reset cached AudioContext. */
export function resetSoundContextForTests(): void {
  sharedContext = undefined;
}

export interface Tone {
  /** Hz. */
  freq: number;
  /** Seconds after "now". */
  at?: number;
  /** Seconds. */
  dur?: number;
  gain?: number;
  type?: 'sine' | 'triangle' | 'square' | 'sawtooth';
}

/** A short synthesized phrase (effects layer): same context, same gate as `playSound`. */
export function playTones(tones: readonly Tone[], options: PlaySoundOptions = {}): void {
  const volume = options.volume ?? 1;
  if (options.enabled === false || tones.length === 0 || volume <= 0) {
    return;
  }
  if (typeof window !== 'undefined' && window.__GAME_STATE__) window.__GAME_STATE__.tones = (window.__GAME_STATE__.tones ?? 0) + 1;
  try {
    const ctx = options.context !== undefined ? options.context : getAudioContext();
    if (!ctx) {
      return;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const now = ctx.currentTime;
    for (const tone of tones) {
      const start = now + (tone.at ?? 0);
      const dur = tone.dur ?? 0.12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone.type ?? 'sine';
      osc.frequency.setValueAtTime(tone.freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(Math.max(0.0001, (tone.gain ?? 0.06) * volume), start + Math.min(0.02, dur / 4));
      gain.gain.linearRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }
  } catch {
    // Autoplay / unsupported — fail silently
  }
}

export function playSound(id: SoundId, options: PlaySoundOptions = {}): void {
  const volume = options.volume ?? 1;
  if (options.enabled === false || volume <= 0) {
    return;
  }

  try {
    const ctx = options.context !== undefined ? options.context : getAudioContext();
    if (!ctx) {
      return;
    }

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(FREQUENCIES[id], now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.0001, 0.08 * volume), now + 0.01);
    gain.gain.linearRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  } catch {
    // Autoplay / unsupported — fail silently
  }
}
