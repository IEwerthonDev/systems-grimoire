import type { SfxId } from './sfx-events';

/**
 * Procedural sound kit (AD-172): every cue is built from oscillators, noise and envelopes at play time, so there is no
 * audio file to download or license. Loaded on the first sound only.
 */
interface Out {
  ctx: BaseAudioContext;
  dest: AudioNode;
  t: number;
}

type OscType = 'sine' | 'triangle' | 'square' | 'sawtooth';

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseCache.get(ctx);
  if (cached) return cached;
  const length = Math.floor(ctx.sampleRate * 2);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x2545f491;
  for (let i = 0; i < length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = ((seed >>> 0) / 0xffffffff) * 2 - 1;
  }
  noiseCache.set(ctx, buffer);
  return buffer;
}

function envelope(ctx: BaseAudioContext, at: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + Math.max(0.002, attack));
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  return g;
}

interface ToneSpec {
  type?: OscType;
  f0: number;
  f1?: number;
  at?: number;
  attack?: number;
  decay: number;
  peak: number;
  detune?: number;
}

function tone(o: Out, s: ToneSpec): void {
  const at = o.t + (s.at ?? 0);
  const attack = s.attack ?? 0.005;
  const osc = o.ctx.createOscillator();
  osc.type = s.type ?? 'sine';
  osc.frequency.setValueAtTime(s.f0, at);
  if (s.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(s.f1, at + attack + s.decay);
  if (s.detune) osc.detune.setValueAtTime(s.detune, at);
  const g = envelope(o.ctx, at, s.peak, attack, s.decay);
  osc.connect(g).connect(o.dest);
  osc.start(at);
  osc.stop(at + attack + s.decay + 0.05);
}

interface NoiseSpec {
  at?: number;
  attack?: number;
  decay: number;
  peak: number;
  filter: BiquadFilterType;
  f0: number;
  f1?: number;
  q?: number;
}

function noise(o: Out, s: NoiseSpec): void {
  const at = o.t + (s.at ?? 0);
  const attack = s.attack ?? 0.003;
  const src = o.ctx.createBufferSource();
  src.buffer = noiseBuffer(o.ctx);
  const filter = o.ctx.createBiquadFilter();
  filter.type = s.filter;
  filter.Q.setValueAtTime(s.q ?? 1, at);
  filter.frequency.setValueAtTime(s.f0, at);
  if (s.f1 !== undefined) filter.frequency.exponentialRampToValueAtTime(s.f1, at + attack + s.decay);
  const g = envelope(o.ctx, at, s.peak, attack, s.decay);
  src.connect(filter).connect(g).connect(o.dest);
  src.start(at, Math.random() * 1.5);
  src.stop(at + attack + s.decay + 0.05);
}

/** Inharmonic partials: bells and metal. */
function partials(o: Out, base: number, ratios: readonly number[], at: number, decay: number, peak: number, detune = 0): void {
  ratios.forEach((r, i) => {
    tone(o, { f0: base * r, at, attack: 0.002, decay: decay / (1 + i * 0.35), peak: peak / (1 + i * 0.6) });
    if (detune) tone(o, { f0: base * r, at, attack: 0.002, decay: decay / (1 + i * 0.35), peak: peak / (2 + i), detune });
  });
}

export const RECIPES: Readonly<Record<SfxId, (o: Out) => void>> = {
  /* soltar runa: clack de pedra + brilho curto */
  'rune-drop': (o) => {
    noise(o, { filter: 'bandpass', f0: 1900, q: 4, decay: 0.05, peak: 0.5 });
    tone(o, { f0: 150, f1: 85, decay: 0.08, peak: 0.35 });
    tone(o, { f0: 2637, at: 0.035, attack: 0.01, decay: 0.16, peak: 0.07 });
    tone(o, { f0: 3951, at: 0.05, attack: 0.01, decay: 0.12, peak: 0.05 });
  },
  /* conectar seta: zap ascendente de ~150 ms */
  connect: (o) => {
    tone(o, { type: 'sawtooth', f0: 320, f1: 1500, attack: 0.01, decay: 0.14, peak: 0.12 });
    tone(o, { type: 'square', f0: 640, f1: 2900, attack: 0.01, decay: 0.12, peak: 0.04 });
    noise(o, { filter: 'highpass', f0: 3000, decay: 0.06, peak: 0.08 });
  },
  /* horda começa: tambor grave + riser */
  'horde-start': (o) => {
    tone(o, { f0: 78, f1: 42, decay: 0.55, peak: 0.6 });
    noise(o, { filter: 'lowpass', f0: 240, decay: 0.18, peak: 0.4 });
    tone(o, { f0: 78, f1: 42, at: 0.32, decay: 0.45, peak: 0.45 });
    noise(o, { filter: 'bandpass', f0: 380, f1: 3200, q: 2, at: 0.1, attack: 0.85, decay: 0.12, peak: 0.16 });
    tone(o, { type: 'sawtooth', f0: 180, f1: 720, at: 0.1, attack: 0.85, decay: 0.1, peak: 0.035 });
  },
  /* gargalo: sino rachado (parciais desafinadas que batem + estalo) */
  bottleneck: (o) => {
    noise(o, { filter: 'highpass', f0: 2500, decay: 0.03, peak: 0.25 });
    partials(o, 470, [1, 2.32, 3.86, 5.41], o.t + 0.005, 1.1, 0.2, 38);
  },
  /* peça cai: pedra quebrando + whoosh descendente */
  'node-down': (o) => {
    [0, 0.05, 0.11, 0.19].forEach((at, i) => noise(o, { filter: 'bandpass', f0: [2200, 1400, 1800, 900][i]!, q: 3, at, decay: 0.07, peak: 0.4 - i * 0.06 }));
    tone(o, { f0: 120, f1: 55, decay: 0.3, peak: 0.4 });
    noise(o, { filter: 'bandpass', f0: 2600, f1: 260, q: 1.5, at: 0.12, attack: 0.08, decay: 0.5, peak: 0.18 });
  },
  /* nota do juiz: pena + carimbo */
  'judge-note': (o) => {
    noise(o, { filter: 'highpass', f0: 4200, attack: 0.04, decay: 0.09, peak: 0.08 });
    noise(o, { filter: 'highpass', f0: 3600, at: 0.15, attack: 0.04, decay: 0.08, peak: 0.07 });
    tone(o, { f0: 115, f1: 60, at: 0.34, decay: 0.18, peak: 0.5 });
    noise(o, { filter: 'lowpass', f0: 900, at: 0.34, decay: 0.08, peak: 0.35 });
  },
  /* selo: cera + impacto metálico */
  seal: (o) => {
    noise(o, { filter: 'lowpass', f0: 700, f1: 300, attack: 0.03, decay: 0.16, peak: 0.25 });
    tone(o, { f0: 95, f1: 55, at: 0.14, decay: 0.25, peak: 0.5 });
    partials(o, 660, [1, 1.61, 2.47, 3.53], o.t + 0.14, 0.8, 0.16);
  },
  /* vitória: jingle ascendente */
  victory: (o) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(o, { type: 'triangle', f0: f, at: i * 0.11, attack: 0.01, decay: 0.35, peak: 0.2 }));
    [523.25, 659.25, 783.99].forEach((f) => tone(o, { type: 'triangle', f0: f * 2, at: 0.46, attack: 0.02, decay: 0.9, peak: 0.08 }));
    tone(o, { f0: 3136, at: 0.5, attack: 0.01, decay: 0.4, peak: 0.04 });
  },
  /* derrota: jingle descendente + vento */
  defeat: (o) => {
    [392, 311.13, 261.63, 196].forEach((f, i) => tone(o, { type: 'triangle', f0: f, at: i * 0.17, attack: 0.01, decay: 0.45, peak: 0.18 }));
    noise(o, { filter: 'bandpass', f0: 380, f1: 620, q: 0.8, at: 0.2, attack: 0.7, decay: 1.1, peak: 0.12 });
  },
  /* trocar paleta: shimmer de cristal */
  palette: (o) => {
    [2093, 2637, 3136, 3951, 4699].forEach((f, i) => tone(o, { f0: f, at: i * 0.035, attack: 0.004, decay: 0.45, peak: 0.07 }));
  },
  /* abrir grimório: página virando */
  'grimoire-open': (o) => {
    noise(o, { filter: 'bandpass', f0: 1100, f1: 3800, q: 1.2, attack: 0.06, decay: 0.12, peak: 0.16 });
    noise(o, { filter: 'bandpass', f0: 3200, f1: 1500, q: 1.2, at: 0.12, attack: 0.03, decay: 0.12, peak: 0.1 });
  },
};

export interface RenderOptions {
  /** Seconds from now. */
  at: number;
  /** 0–1. */
  volume: number;
}

export function renderSfx(ctx: BaseAudioContext, id: SfxId, options: RenderOptions): void {
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.5 * Math.max(0, Math.min(1, options.volume)), ctx.currentTime);
  master.connect(ctx.destination);
  RECIPES[id]({ ctx, dest: master, t: ctx.currentTime + Math.max(0, options.at) });
}
