import path from 'node:path';
import { build } from 'esbuild';
import { expect, test } from '@playwright/test';

/**
 * AD-184: cada receita do kit de sons (AD-172) renderizada num OfflineAudioContext do Chromium de verdade (o mock do
 * vitest não sintetiza nada) e medida: pico, RMS, janela mais alta de 50 ms e duração até -60 dBFS.
 */
interface Measure {
  id: string;
  peak: number;
  rms: number;
  loud: number;
  duration: number;
}

async function kitBundle(): Promise<string> {
  const out = await build({
    stdin: {
      contents: "import { RECIPES, renderSfx } from './client/src/audio/sfx-kit'; (window as any).__kit = { renderSfx, ids: Object.keys(RECIPES) };",
      resolveDir: path.resolve(__dirname, '..'),
      loader: 'ts',
    },
    bundle: true,
    format: 'iife',
    write: false,
    logLevel: 'silent',
  });
  return out.outputFiles[0]!.text;
}

async function measureAll(page: import('@playwright/test').Page, together: readonly string[][] = []): Promise<{ each: Measure[]; mixes: number[] }> {
  await page.setContent('<!doctype html><title>sons</title>');
  await page.addScriptTag({ content: await kitBundle() });
  return page.evaluate(async (mixes) => {
    const kit = (window as unknown as { __kit: { ids: string[]; renderSfx: (ctx: BaseAudioContext, id: string, o: { at: number; volume: number }) => void } }).__kit;
    const rate = 48_000;
    const render = async (ids: readonly string[]): Promise<Float32Array> => {
      const ctx = new OfflineAudioContext(1, rate * 4, rate);
      for (const id of ids) kit.renderSfx(ctx, id, { at: 0, volume: 1 });
      return (await ctx.startRendering()).getChannelData(0);
    };
    /* janela de 100 ms com a ponderação K da ITU BS.1770 (prateleira +4 dB em 1,7 kHz e passa-alta em 38 Hz): grave pesa menos, como no ouvido */
    const kLoud = async (data: Float32Array): Promise<number> => {
      const weigh = new OfflineAudioContext(1, data.length, rate);
      const buf = weigh.createBuffer(1, data.length, rate);
      buf.copyToChannel(data, 0);
      const src = weigh.createBufferSource();
      src.buffer = buf;
      const shelf = weigh.createBiquadFilter();
      shelf.type = 'highshelf';
      shelf.frequency.value = 1681;
      shelf.gain.value = 4;
      const hp = weigh.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 38;
      hp.Q.value = 0.5;
      src.connect(shelf).connect(hp).connect(weigh.destination);
      src.start();
      const k = (await weigh.startRendering()).getChannelData(0);
      const win = Math.round(rate * 0.1);
      let loud = 0;
      for (let s = 0; s + win <= k.length; s += win / 4) {
        let e = 0;
        for (let i = s; i < s + win; i++) e += k[i]! * k[i]!;
        loud = Math.max(loud, Math.sqrt(e / win));
      }
      return loud;
    };
    const peakOf = (data: Float32Array): number => data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const each: Measure[] = [];
    for (const id of kit.ids) {
      const data = await render([id]);
      let sum = 0;
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        if (Math.abs(data[i]!) > 0.001) last = i;
        sum += data[i]! * data[i]!;
      }
      each.push({ id, peak: peakOf(data), rms: Math.sqrt(sum / Math.max(1, last + 1)), loud: await kLoud(data), duration: (last + 1) / rate });
    }
    const mixPeaks: number[] = [];
    for (const ids of mixes) mixPeaks.push(peakOf(await render(ids)));
    return { each, mixes: mixPeaks };
  }, together);
}

const db = (x: number): number => 20 * Math.log10(x);

/** Até onde cada som pode ir (s, até -60 dBFS): o fim da receita mais a cauda do ruído aleatório. */
const MAX_SECONDS: Record<string, number> = {
  'rune-drop': 0.3,
  connect: 0.3,
  'horde-start': 1.2,
  bottleneck: 1.2,
  'node-down': 0.8,
  'judge-note': 0.7,
  seal: 1.0,
  victory: 1.5,
  defeat: 2.1,
  palette: 0.7,
  'grimoire-open': 0.4,
};

/** Volume coerente, em dB (ponderação K) em relação a soltar runa, o som mais frequente: toque de interface perto dele, eventos acima, a horda no topo. */
const BAND: Record<string, [number, number]> = {
  'rune-drop': [0, 0],
  connect: [-6, 3],
  palette: [-6, 3],
  'grimoire-open': [-6, 3],
  bottleneck: [-3, 8],
  'node-down': [-3, 8],
  'judge-note': [-3, 8],
  seal: [-3, 8],
  victory: [-3, 8],
  defeat: [-4, 8],
  'horde-start': [0, 9],
};

/* a horda começa, uma peça cai e o gargalo aparece no mesmo instante: o pior empilhamento do jogo */
const WORST_MIX = [['horde-start', 'node-down', 'bottleneck'], ['seal', 'victory', 'judge-note']];

test('kit de sons medido no Chromium: ninguém mudo, sem clipping, duração prevista e volumes coerentes (AD-184)', async ({ page }) => {
  for (let run = 0; run < 2; run++) {
    const { each, mixes } = await measureAll(page, WORST_MIX);
    if (run === 0) console.log(each.map((x) => `${x.id.padEnd(14)} pico ${db(x.peak).toFixed(1)} dBFS · RMS ${db(x.rms).toFixed(1)} · K100 ${db(x.loud).toFixed(1)} · ${x.duration.toFixed(2)} s`).join('\n'));
    expect(each.map((x) => x.id).sort()).toEqual(Object.keys(MAX_SECONDS).sort());
    const ref = db(each.find((x) => x.id === 'rune-drop')!.loud);
    for (const x of each) {
      expect.soft(x.peak, `${x.id} mudo`).toBeGreaterThan(0.02);
      expect.soft(x.peak, `${x.id} sem folga`).toBeLessThanOrEqual(0.5);
      expect.soft(x.duration, `${x.id} longo demais`).toBeLessThanOrEqual(MAX_SECONDS[x.id]!);
      const rel = db(x.loud) - ref;
      const [lo, hi] = BAND[x.id]!;
      expect.soft(rel, `${x.id}: ${rel.toFixed(1)} dB do soltar runa`).toBeGreaterThanOrEqual(lo);
      expect.soft(rel, `${x.id}: ${rel.toFixed(1)} dB do soltar runa`).toBeLessThanOrEqual(hi);
    }
    for (const p of mixes) expect.soft(p, 'três sons juntos no volume máximo').toBeLessThanOrEqual(0.9);
  }
});
