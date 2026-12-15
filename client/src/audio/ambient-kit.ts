/**
 * Som ambiente procedural: um zumbido grave que respira no desenho e aperta na horda. Sem arquivo
 * de áudio; carregado só quando o jogador liga "Som ambiente".
 */
export type AmbientMood = 'calm' | 'tense';

export interface AmbientVoice {
  setMood(mood: AmbientMood): void;
  setVolume(volume: number): void;
  /** Some em `fade` segundos e solta os nós. */
  stop(fade?: number): void;
}

/** Ganho do ambiente no volume 100 %: fica abaixo dos efeitos, que são o retorno das ações. */
export const AMBIENT_LEVEL = 0.015;
const CROSSFADE = 1.6;

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 3);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x1b873593;
  let last = 0;
  for (let i = 0; i < length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const white = ((seed >>> 0) / 0xffffffff) * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.5;
  }
  return buffer;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, freq: number, gain: number, dest: AudioNode, detune = 0): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  o.detune.value = detune;
  const g = ctx.createGain();
  g.gain.value = gain;
  o.connect(g).connect(dest);
  return o;
}

function lfo(ctx: BaseAudioContext, rate: number, depth: number, target: AudioParam): OscillatorNode {
  const o = ctx.createOscillator();
  o.frequency.value = rate;
  const g = ctx.createGain();
  g.gain.value = depth;
  o.connect(g).connect(target);
  return o;
}

export function startAmbient(ctx: BaseAudioContext, volume: number, mood: AmbientMood): AmbientVoice {
  const t0 = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, t0);
  master.gain.exponentialRampToValueAtTime(Math.max(0.0001, AMBIENT_LEVEL * volume), t0 + 2);
  master.connect(ctx.destination);
  const sources: AudioScheduledSourceNode[] = [];

  /* calmo: quinta em lá grave, filtro que abre e fecha devagar, vento baixo */
  const calm = ctx.createGain();
  calm.gain.value = mood === 'calm' ? 1 : 0.0001;
  const calmFilter = ctx.createBiquadFilter();
  calmFilter.type = 'lowpass';
  calmFilter.frequency.value = 520;
  calmFilter.Q.value = 0.7;
  calmFilter.connect(calm).connect(master);
  sources.push(osc(ctx, 'triangle', 110, 0.5, calmFilter, -4), osc(ctx, 'triangle', 110, 0.5, calmFilter, 5), osc(ctx, 'sine', 164.81, 0.35, calmFilter), osc(ctx, 'sine', 220, 0.12, calmFilter, 3));
  sources.push(lfo(ctx, 0.06, 220, calmFilter.frequency));
  const wind = ctx.createBufferSource();
  wind.buffer = noiseBuffer(ctx);
  wind.loop = true;
  const windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 420;
  windFilter.Q.value = 0.6;
  const windGain = ctx.createGain();
  windGain.gain.value = 0.18;
  wind.connect(windFilter).connect(windGain).connect(calm);
  sources.push(wind, lfo(ctx, 0.045, 0.08, windGain.gain));

  /* tenso: segunda menor batendo contra o lá, pulso grave de coração e o filtro mais aberto */
  const tense = ctx.createGain();
  tense.gain.value = mood === 'tense' ? 1 : 0.0001;
  const tenseFilter = ctx.createBiquadFilter();
  tenseFilter.type = 'lowpass';
  tenseFilter.frequency.value = 900;
  tenseFilter.Q.value = 2;
  tenseFilter.connect(tense).connect(master);
  sources.push(osc(ctx, 'sawtooth', 110, 0.22, tenseFilter), osc(ctx, 'sawtooth', 116.54, 0.19, tenseFilter), osc(ctx, 'triangle', 55, 0.4, tenseFilter));
  sources.push(lfo(ctx, 0.23, 380, tenseFilter.frequency));
  const pulse = ctx.createGain();
  pulse.gain.value = 0.5;
  pulse.connect(tense);
  sources.push(osc(ctx, 'sine', 49, 1.3, pulse), lfo(ctx, 1.4, 0.5, pulse.gain));

  for (const s of sources) s.start(t0);
  let current = mood;
  let stopped = false;

  return {
    setMood(next) {
      if (stopped || next === current) return;
      current = next;
      const now = ctx.currentTime;
      for (const [bus, on] of [[calm, next === 'calm'], [tense, next === 'tense']] as const) {
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
        bus.gain.exponentialRampToValueAtTime(on ? 1 : 0.0001, now + CROSSFADE);
      }
    },
    setVolume(v) {
      if (stopped) return;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
      master.gain.exponentialRampToValueAtTime(Math.max(0.0001, AMBIENT_LEVEL * v), now + 0.3);
    },
    stop(fade = 0.6) {
      if (stopped) return;
      stopped = true;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
      master.gain.exponentialRampToValueAtTime(0.0001, now + fade);
      for (const s of sources) s.stop(now + fade + 0.05);
      setTimeout(() => master.disconnect(), (fade + 0.2) * 1000);
    },
  };
}
