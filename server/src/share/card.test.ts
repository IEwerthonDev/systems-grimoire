import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeShareVerdict,
  formatCompactNumber,
  getMission,
  RUNES_V2,
  SANDBOX_PROBLEM_ID,
  statusHeadroom,
  type ArchitectureGraph,
  type SharedDesign,
  type ShareVerdict,
  waitingRoomPass,
} from '@sdq/shared';
import { CARD_ASSETS } from './card-assets';
import {
  CARD_COLORS,
  CARD_HEIGHT,
  CARD_MIN_FONT,
  CARD_WIDTH,
  CARD_ZONES,
  formatCapacity,
  GLYPH_MAX,
  GLYPH_MIN,
  layoutShareCard,
  MAX_GLYPHS,
  MIN_GAP,
  sealInnerWidth,
  smallDrawingZoom,
  shareDescription,
  textBox,
  TITLE_MAX_LINES,
  type Box,
  type ShareCardLayout,
} from './card-layout';
import { measureRenderedBox, renderCardPng } from './card-png';
import { renderCardSvg } from './card-svg';
import { fitText, measureText, sanitizeForFont } from './text-measure';

const AT = new Date('2026-12-10T00:00:00.000Z');
const fixture = (name: string): SharedDesign => JSON.parse(readFileSync(path.join(__dirname, 'fixtures', name), 'utf8')) as SharedDesign;
const poeGraph = JSON.parse(readFileSync(path.join(__dirname, '../../../libs/shared/src/share/fixtures/poe2-1.0.json'), 'utf8')) as ArchitectureGraph;

function chain(n: number, label = (i: number) => `Serviço ${i}`): ArchitectureGraph {
  const nodes = Array.from({ length: n }, (_, i) => ({
    id: `n${i}`,
    type: i === 0 ? ('client_web' as const) : i % 3 === 0 ? ('cache_redis' as const) : ('app_server' as const),
    label: label(i),
    position: { x: (i % 20) * 260, y: Math.floor(i / 20) * 180 },
  }));
  const edges = nodes.slice(1).map((node, i) => ({ id: `e${i}`, from: nodes[i]!.id, to: node.id, direction: 'forward' as const }));
  return { nodes, edges };
}

const approved = fixture('encurtador-aprovado.json');
const cacheFail = fixture('encurtador-cache-caiu.json');
const poe: SharedDesign = { v: 1, problemId: SANDBOX_PROBLEM_ID, title: 'PoE 2 no 1.0: system design não oficial', graph: poeGraph };
const small: SharedDesign = { v: 1, problemId: 'url-shortener', graph: chain(3), title: 'Encurtador com cache na borda' };
const big: SharedDesign = { v: 1, problemId: SANDBOX_PROBLEM_ID, graph: chain(60), title: 'Sessenta peças' };
const huge: SharedDesign = {
  v: 1,
  problemId: SANDBOX_PROBLEM_ID,
  lang: 'en',
  graph: chain(200, (i) => `WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW ${i} 🚀`),
  title: 'W'.repeat(80),
};
const empty: SharedDesign = { v: 1, problemId: 'url-shortener', graph: { nodes: [], edges: [] } };
const verdictOf = (d: SharedDesign): ShareVerdict | null => computeShareVerdict(d.problemId, d.graph, AT);

/** Todos os casos com o veredito real (o mesmo `computeShareVerdict` do POST, AD-135). */
const CASES: Array<[string, ShareCardLayout]> = [
  ['aprovado', layoutShareCard(approved, { verdict: verdictOf(approved) })],
  ['aprovado EN', layoutShareCard({ ...approved, lang: 'en' }, { verdict: verdictOf(approved) })],
  ['reprovado', layoutShareCard(cacheFail, { verdict: verdictOf(cacheFail) })],
  ['laboratório', layoutShareCard(poe, { verdict: verdictOf(poe) })],
  ['3 peças sem veredito', layoutShareCard(small)],
  ['60 peças', layoutShareCard(big, { verdict: verdictOf(big) })],
  ['200 peças e título enorme', layoutShareCard(huge, { verdict: verdictOf(huge) })],
  ['vazio', layoutShareCard(empty, { verdict: verdictOf(empty) })],
];

const inside = (b: Box, zone: Box, slack = 0.5) =>
  b.x >= zone.x - slack && b.y >= zone.y - slack && b.x + b.w <= zone.x + zone.w + slack && b.y + b.h <= zone.y + zone.h + slack;
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
const PALETTE = new Set<string>(Object.values(CARD_COLORS).flatMap((v) => (typeof v === 'string' ? [v] : Object.values(v))));

describe('prévia do link v2: layout (AD-143)', () => {
  it.each(CASES)('%s: texto ≥ 30 px, dentro do quadro e das zonas, faixa do domínio do X livre', (_, layout) => {
    const frame: Box = { x: 24, y: 24, w: CARD_WIDTH - 48, h: CARD_HEIGHT - 48 };
    for (const t of layout.texts) {
      const box = textBox(t);
      expect(t.size, t.text).toBeGreaterThanOrEqual(CARD_MIN_FONT);
      expect(inside(box, frame), `${t.text} fora do quadro`).toBe(true);
      expect(overlaps(box, CARD_ZONES.xDomain), `${t.text} na faixa do domínio`).toBe(false);
      const zone = box.x < CARD_ZONES.constellation.x - 40 ? CARD_ZONES.left : { x: CARD_ZONES.constellation.x, y: CARD_ZONES.constellation.y, w: CARD_ZONES.constellation.w, h: CARD_ZONES.footer.y + CARD_ZONES.footer.h - CARD_ZONES.constellation.y };
      expect(inside(box, zone), `${t.text} fora da zona`).toBe(true);
    }
    for (const g of layout.glyphs) {
      const ring = g.r + (g.hot ? 9 : 2);
      expect(inside({ x: g.cx - ring, y: g.cy - ring, w: ring * 2, h: ring * 2 }, layout.constellation)).toBe(true);
    }
    if (layout.seal) {
      const s = layout.seal;
      expect(inside({ x: s.cx - s.r * 0.866, y: s.cy - s.r, w: s.r * 1.732, h: s.r * 2 }, CARD_ZONES.left)).toBe(true);
    }
    const b = layout.brand;
    expect(overlaps({ x: b.x, y: b.y, w: b.size, h: b.size }, CARD_ZONES.xDomain)).toBe(false);
  });

  it.each(CASES)('%s: contraste ≥ 4,5 entre cada texto e a cor da paleta atrás dele', (_, layout) => {
    for (const t of layout.texts) {
      expect(PALETTE.has(t.fill) && PALETTE.has(t.bg), t.text).toBe(true);
      expect(contrast(t.fill, t.bg), `${t.text} ${t.fill} sobre ${t.bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('título em até 3 linhas no corpo 72–84; o do PoE 2 inteiro, o enorme cortado com reticências', () => {
    for (const [, layout] of CASES) {
      const title = layout.texts.filter((t) => t.font === 'display' && t.size >= 72);
      expect(title.length).toBeGreaterThanOrEqual(1);
      expect(title.length).toBeLessThanOrEqual(TITLE_MAX_LINES);
      for (const t of title) expect(t.width).toBeLessThanOrEqual(CARD_ZONES.left.w);
    }
    const poeTitle = CASES[3]![1].texts.filter((t) => t.font === 'display' && t.size >= 72).map((t) => t.text);
    expect(poeTitle.join(' ')).toBe('PoE 2 no 1.0: system design não oficial');
    const short = layoutShareCard({ ...small, title: 'Cache na borda' }).texts[0]!;
    expect(short.size).toBe(84);
    const cut = CASES[6]![1].texts.filter((t) => t.font === 'display' && t.size >= 72);
    expect(cut.at(-1)!.text.endsWith('…')).toBe(true);
  });

  it('mostra a missão e dois números grandes da simulação (vazão e p95), em PT e EN', () => {
    const pt = CASES[0]![1];
    const texts = pt.texts.map((t) => t.text);
    expect(texts).toContain('Encurtador de links');
    expect(texts).toContain('Aguenta até');
    expect(texts).toContain(`${pt.stats.p95LatencyMs} ms`);
    expect(pt.texts.find((t) => t.text.endsWith('req/s'))!.size).toBe(44);
    expect(CASES[1]![1].texts.map((t) => t.text)).toEqual(expect.arrayContaining(['URL shortener', 'Holds up to', 'p95']));
    expect(CASES[3]![1].texts.map((t) => t.text)).toContain('Laboratório');
    expect(shareDescription(small)).toContain('3 peças · 2 conexões');
  });
});

describe('"Aguenta até" é a capacidade, não a vazão servida', () => {
  /** O número que o aviso do topo do jogo mostra ("Aguenta até N RPS; gargalo: X"). */
  const hud = (d: SharedDesign) => statusHeadroom(d.graph, d.problemId === SANDBOX_PROBLEM_ID ? null : getMission(d.problemId));
  const parseShown = (v: string) => {
    const m = /^([\d.,]+)(k|M)? req\/s$/.exec(v)!;
    return Number(m[1]!.replace(',', '.')) * (m[2] === 'M' ? 1e6 : m[2] === 'k' ? 1e3 : 1);
  };
  const row = (l: ShareCardLayout, label: string) => {
    const i = l.texts.findIndex((t) => t.text === label);
    return i < 0 ? null : l.texts[i + 1]!.text;
  };

  it.each([
    ['aprovado', approved, CASES[0]![1]],
    ['reprovado', cacheFail, CASES[2]![1]],
    ['laboratório', poe, CASES[3]![1]],
  ] as const)('%s: o mesmo maxRps do aviso do topo, em PT', (_, design, layout) => {
    const h = hud(design)!;
    expect(h.maxRps).toBeGreaterThanOrEqual(1);
    expect(h.bottleneckId).not.toBeNull();
    const shown = row(layout, 'Aguenta até')!;
    expect(shown).toBe(`${formatCapacity(h.maxRps, 'pt-BR')} req/s`);
    /* arredonda para baixo: nunca promete mais que o teto, e fica a menos de 1 % dele */
    const value = parseShown(shown);
    expect(value).toBeLessThanOrEqual(h.maxRps);
    expect(value).toBeGreaterThanOrEqual(h.maxRps * 0.99);
    expect(row(layout, 'Aguenta')).toBeNull();
  });

  it('reprovado: o número é o teto do desenho, não a vazão servida', () => {
    const stats = CASES[2]![1].stats;
    expect(hud(cacheFail)!.maxRps).not.toBe(stats.servedRps);
    expect(row(CASES[2]![1], 'Aguenta até')).not.toBe(`${formatCompactNumber(stats.servedRps, 'pt-BR')} req/s`);
  });

  it('formata a capacidade para baixo', () => {
    expect(formatCapacity(17_999, 'pt-BR')).toBe('17,9k');
    expect(formatCapacity(90_551, 'en')).toBe('90.5k');
    expect(formatCapacity(1_671, 'pt-BR')).toBe('1,6k');
    expect(formatCapacity(250_000, 'pt-BR')).toBe('250k');
    expect(formatCapacity(999, 'pt-BR')).toBe('999');
  });

  it('EN: "Holds up to N req/s"', () => {
    const h = hud(approved)!;
    expect(row(CASES[1]![1], 'Holds up to')).toBe(`${formatCapacity(h.maxRps, 'en')} req/s`);
  });

  it('capacidade 0 (cliente sem seta para ninguém) ou indefinida (sem conexão): "Carga N req/s", nunca "Aguenta"', () => {
    const cut: SharedDesign = { ...approved, graph: { ...approved.graph, edges: approved.graph.edges.filter((e) => e.from !== 'client') } };
    expect(hud(cut)!.maxRps).toBe(0);
    const noEdges: SharedDesign = { ...small, graph: { ...small.graph, edges: [] } };
    for (const d of [cut, noEdges]) {
      const texts = layoutShareCard(d).texts.map((t) => t.text);
      expect(texts).toContain('Carga');
      expect(texts.some((t) => t.startsWith('Aguenta'))).toBe(false);
    }
    expect(layoutShareCard({ ...noEdges, lang: 'en' }).texts.map((t) => t.text)).toContain('Load');
  });
});

describe('sala de espera na prévia: o que de fato passa (AD-161 + AD-163)', () => {
  const room = (overflow: 'wait' | 'reject', lang?: 'en'): SharedDesign => ({
    v: 1,
    problemId: SANDBOX_PROBLEM_ID,
    title: 'Fila na porta',
    ...(lang ? { lang } : {}),
    graph: {
      nodes: [
        { id: 'mobile', type: 'client_mobile', label: 'Mobile App', position: { x: 0, y: 0 } },
        {
          id: 'rl',
          type: 'rate_limiter',
          label: 'Porteiro',
          position: { x: 260, y: 0 },
          config: { kind: 'rate_limiter', algorithm: 'token_bucket', limitPerSec: 2500, scope: 'global', overflow },
        },
        { id: 'app', type: 'app_server', label: 'App', replicas: 2, position: { x: 520, y: 0 } },
      ],
      edges: [
        { id: 'e1', from: 'mobile', to: 'rl', direction: 'forward' },
        { id: 'e2', from: 'rl', to: 'app', direction: 'forward' },
      ],
      simulation: { running: true, speed: 1, traffic: 1, rps: 5000, readRatio: 80 },
    },
  });
  const rowAfter = (l: ShareCardLayout, label: string) => {
    const i = l.texts.findIndex((t) => t.text === label);
    return i < 0 ? null : l.texts[i + 1]!.text;
  };

  it('aceita mais do que deixa passar: a prévia mostra o mesmo "deixa passar" do aviso do topo, em PT e EN', () => {
    const h = statusHeadroom(room('wait').graph, null)!;
    const pass = waitingRoomPass(h)!;
    expect(pass.passRps).toBe(2500);
    expect(h.maxRps).toBeGreaterThan(pass.passRps);
    const pt = layoutShareCard(room('wait'));
    expect(rowAfter(pt, 'Deixa passar')).toBe('2,5k req/s');
    expect(pt.texts.some((t) => t.text.startsWith('Aguenta'))).toBe(false);
    expect(rowAfter(layoutShareCard(room('wait', 'en')), 'Lets through')).toBe('2.5k req/s');
  });

  it('espera acima de 30 s (tudo falha): a prévia não mostra latência de 0 ms, diz que nada é atendido a tempo, em PT e EN', () => {
    const at = (rps: number, lang?: 'en'): SharedDesign => {
      const d = room('wait', lang);
      return { ...d, graph: { ...d.graph, simulation: { ...d.graph.simulation!, rps } } };
    };
    const flood = (lang?: 'en') => at(5000, lang);
    const pt = layoutShareCard(flood());
    expect(pt.stats.servedRps).toBe(0);
    expect(pt.texts.some((t) => t.text === '0 ms')).toBe(false);
    expect(rowAfter(pt, 'p95')).toBeNull();
    expect(rowAfter(pt, 'Atende a tempo')).toBe('0 req/s');
    expect(shareDescription(flood())).not.toContain('0 ms');
    expect(shareDescription(flood())).toContain('Atende a tempo 0 req/s');
    const en = layoutShareCard(flood('en'));
    expect(rowAfter(en, 'Served in time')).toBe('0 req/s');
    expect(shareDescription(flood('en'))).toContain('Served in time 0 req/s');
    expect(rowAfter(layoutShareCard(at(3000)), 'p95')).toMatch(/^[1-9]\d* ms$/);
  });

  it('sem sala de espera (429 no excesso), segue "Aguenta até" com a capacidade', () => {
    const h = statusHeadroom(room('reject').graph, null)!;
    expect(waitingRoomPass(h)).toBeNull();
    const l = layoutShareCard(room('reject'));
    expect(rowAfter(l, 'Aguenta até') ?? rowAfter(l, 'Aguenta mais de')).toBe(`${formatCapacity(h.maxRps, 'pt-BR')} req/s`);
    expect(rowAfter(l, 'Deixa passar')).toBeNull();
  });
});

describe('selo do juiz na prévia (AD-135 + AD-143)', () => {
  const words = (l: ShareCardLayout) => l.texts.map((t) => t.text);

  it('aprovado com selo: hexágono verde, a nota real, "Aprovado" e "com selo" (EN: Passed, sealed)', () => {
    const v = verdictOf(approved)!;
    expect(v).toMatchObject({ kind: 'mission', status: 'PASS', seal: true });
    const [pt, en] = [CASES[0]![1], CASES[1]![1]];
    expect(pt.seal).toMatchObject({ tone: 'pass', color: CARD_COLORS.ok, sealed: true });
    expect(words(pt)).toEqual(expect.arrayContaining([String(v.score), 'Aprovado', 'com selo']));
    expect(words(en)).toEqual(expect.arrayContaining([String(v.score), 'Passed', 'sealed']));
    const score = pt.texts.find((t) => t.text === String(v.score))!;
    expect(score.font).toBe('mono');
    expect(score.width).toBeLessThanOrEqual(sealInnerWidth(pt.seal!.r));
  });

  it('reprovado: hexágono vermelho com a nota, "Reprovado" (EN: Failed), e a peça do achado ganha anel vermelho', () => {
    const v = verdictOf(cacheFail)!;
    expect(v.status).toBe('FAIL');
    const pt = CASES[2]![1];
    expect(pt.seal).toMatchObject({ tone: 'fail', color: CARD_COLORS.hot, sealed: false });
    expect(words(pt)).toEqual(expect.arrayContaining([String(v.score), 'Reprovado', 'nota do juiz']));
    expect(words(layoutShareCard({ ...cacheFail, lang: 'en' }, { verdict: v }))).toEqual(expect.arrayContaining(['Failed', "judge's score"]));
    const cited = new Set(v.findings.flatMap((f) => f.nodeIds));
    expect(cited.size).toBeGreaterThan(0);
    for (const g of pt.glyphs) expect(g.hot).toBe(cited.has(g.id));
  });

  it('Laboratório: sem nota, "N graves · M avisos" com os totais do veredito (EN: serious · warnings)', () => {
    const v = verdictOf(poe)!;
    expect(v.kind).toBe('lab');
    const pt = CASES[3]![1];
    expect(pt.seal!.iconInside).toBe(true);
    const line = (l: ShareCardLayout) => l.texts.filter((t) => t.y === l.texts.find((x) => x.text === String(v.blockers) && x.font === 'mono')!.y).map((t) => t.text).join(' ');
    expect(line(pt)).toBe(`${v.blockers} ${v.blockers === 1 ? 'grave' : 'graves'} · ${v.majors} ${v.majors === 1 ? 'aviso' : 'avisos'}`);
    expect(words(pt)).toContain('diagnóstico do juiz');
    expect(pt.texts.some((t) => /^\d+$/.test(t.text) && t.size >= 56)).toBe(false);
    const en = layoutShareCard({ ...poe, lang: 'en' }, { verdict: v });
    expect(line(en)).toBe(`${v.blockers} serious · ${v.majors} ${v.majors === 1 ? 'warning' : 'warnings'}`);
    expect(words(en)).toContain("judge's diagnosis");
  });

  it('sem veredito (problema que não existe mais) não desenha selo nem número inventado', () => {
    const layout = layoutShareCard({ ...small, problemId: 'missao-que-sumiu' }, { verdict: null });
    expect(layout.seal).toBeNull();
    expect(words(layout).some((t) => /Aprovado|Reprovado|Parcial|graves/.test(t))).toBe(false);
  });
});

describe('constelação de runas', () => {
  it('cada peça é um glifo de 40–56 px vezes o zoom do desenho pequeno, com a runa v2 do tipo, traço na cor da raridade', () => {
    const layout = CASES[0]![1];
    expect(layout.glyphs).toHaveLength(approved.graph.nodes.length);
    const zoom = smallDrawingZoom(approved.graph.nodes.length);
    for (const g of layout.glyphs) {
      expect(g.r * 2).toBeGreaterThanOrEqual(40);
      expect(g.r * 2).toBeLessThanOrEqual(56 * zoom + 0.01);
      expect(RUNES_V2[g.rune]).toBeTruthy();
    }
    const cache = layout.glyphs.find((g) => approved.graph.nodes.find((n) => n.id === g.id)!.type === 'cache_redis')!;
    expect(cache.rune).toBe('rune-cache_redis');
    const svg = renderCardSvg(layout);
    const d = /d="([^"]+)"/.exec(RUNES_V2['rune-cache_redis']!)![1]!;
    expect(svg).toContain(d);
    expect(svg).not.toContain('var(--rune-node');
  });

  it('zoom do desenho pequeno (AD-169): 2,2× com 1 peça, 0,2× a menos por peça, 1× a partir de 7', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 60].map(smallDrawingZoom)).toEqual([1, 2.2, 2, 1.8, 1.6, 1.4, 1.2, 1, 1, 1]);
  });

  it('desenho pequeno escala os glifos: 1 peça a 2,2×, 3 peças a 1,8×, sem encostar e dentro da constelação', () => {
    const one = layoutShareCard({ v: 1, problemId: SANDBOX_PROBLEM_ID, graph: chain(1), title: 'Uma peça' });
    expect(one.glyphs).toHaveLength(1);
    expect(one.glyphs[0]!.r * 2).toBeCloseTo(GLYPH_MAX * 2.2, 5);
    const three = CASES[4]![1];
    expect(three.glyphs).toHaveLength(3);
    for (const g of three.glyphs) expect(g.r * 2).toBeCloseTo(GLYPH_MAX * 1.8, 5);
    for (const a of three.glyphs) for (const b of three.glyphs) if (a !== b) expect(Math.hypot(a.cx - b.cx, a.cy - b.cy)).toBeGreaterThanOrEqual(a.r * 2 * MIN_GAP);
    const big = CASES[5]![1];
    for (const g of big.glyphs) expect(g.r * 2).toBeLessThanOrEqual(GLYPH_MAX);
  });

  it('desenho grande (60 e 200 peças): no máximo 36 glifos, sem encostar, e o "+N" conta o resto', () => {
    for (const [layout, n] of [
      [CASES[5]![1], 60],
      [CASES[6]![1], 200],
    ] as const) {
      expect(layout.glyphs.length).toBeLessThanOrEqual(MAX_GLYPHS);
      expect(layout.glyphs.length + layout.hidden).toBe(n);
      for (const a of layout.glyphs) {
        expect(a.r * 2).toBeGreaterThanOrEqual(GLYPH_MIN);
        for (const b of layout.glyphs) if (a !== b) expect(Math.hypot(a.cx - b.cx, a.cy - b.cy)).toBeGreaterThanOrEqual(a.r * 2 * 1.2);
      }
      if (layout.hidden > 0) expect(layout.texts.map((t) => t.text)).toContain(`+${layout.hidden}`);
    }
  });

  it('um único brilho (blur ≤ 8 com merge) na caixa da constelação, curvas com gradiente ametista → raridade', () => {
    const svg = renderCardSvg(CASES[3]![1]);
    expect(svg.match(/<filter /g)).toHaveLength(1);
    const blur = Number(/feGaussianBlur[^>]*stdDeviation="([\d.]+)"/.exec(svg)![1]);
    expect(blur).toBeLessThanOrEqual(8);
    expect(svg).toContain('<feMerge>');
    const [, fx, fy, fw, fh] = /<filter id="glow" filterUnits="userSpaceOnUse" x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg)!.map(Number);
    expect(fw! * fh!).toBeLessThan(CARD_WIDTH * CARD_HEIGHT * 0.45);
    expect(fx).toBeGreaterThan(CARD_ZONES.left.x + CARD_ZONES.left.w);
    expect(fy).toBeGreaterThanOrEqual(0);
    const links = CASES[3]![1].links;
    expect(links.length).toBeGreaterThan(0);
    expect(svg.match(/<linearGradient /g)).toHaveLength(links.length);
    expect(svg).toContain(`stop-color="${CARD_COLORS.arcane}"`);
    expect(links.every((l) => l.d.includes('C'))).toBe(true);
  });

  it('o céu de estrelas sai do desenho: o mesmo desenho dá o mesmo céu, outro desenho dá outro', () => {
    expect(layoutShareCard(poe).stars).toEqual(layoutShareCard(structuredClone(poe)).stars);
    expect(layoutShareCard(poe).stars).not.toEqual(layoutShareCard(small).stars);
    for (const s of layoutShareCard(poe).stars) expect(s.x).toBeGreaterThan(CARD_ZONES.left.x + CARD_ZONES.left.w);
  });

  it('desenho vazio avisa no lugar da constelação', () => {
    const layout = CASES[7]![1];
    expect(layout.glyphs).toHaveLength(0);
    expect(layout.texts.map((t) => t.text)).toContain('Desenho vazio');
  });
});

describe('texto e marca', () => {
  it('cuts long text with an ellipsis and swaps glyphs the fonts lack', () => {
    expect(sanitizeForFont('ok 🚀 漢', 'body')).toBe('ok ? ?');
    const cut = fitText('W'.repeat(80), 'display', 60, 400);
    expect(cut.endsWith('…')).toBe(true);
    expect(measureText(cut, 'display', 60)).toBeLessThanOrEqual(400);
  });

  it('assina com "Systems Grimoire" em Grenze ≥ 30 px e a espiral da marca, sem o host', () => {
    const layout = CASES[0]![1];
    const mark = layout.texts.find((t) => t.text === 'Systems Grimoire')!;
    expect(mark.font).toBe('display');
    expect(mark.size).toBeGreaterThanOrEqual(30);
    expect(layout.texts.some((t) => t.text.includes('vercel.app'))).toBe(false);
    expect(renderCardSvg(layout)).toContain('M12 12a1 1 0 0 1 1 1 2 2 0 0 1-2 2 3 3 0 0 1-3-3 5 5 0 0 1 5-5 8 8 0 0 1 8 8');
  });

  it('escapa o título no SVG', () => {
    expect(renderCardSvg(layoutShareCard({ ...small, title: '<script>&' }))).toContain('&lt;script&gt;&amp;');
  });
});

describe('prévia do link (PNG)', () => {
  it('renders a 1200×630 PNG, byte a byte igual duas vezes', async () => {
    const svg = renderCardSvg(CASES[3]![1]);
    const png = await renderCardPng(svg, CARD_ASSETS);
    expect(Array.from(png.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    expect(view.getUint32(16)).toBe(CARD_WIDTH);
    expect(view.getUint32(20)).toBe(CARD_HEIGHT);
    expect(png.byteLength).toBeLessThan(1_000_000);
    const again = await renderCardPng(renderCardSvg(layoutShareCard(poe, { verdict: verdictOf(poe) })), CARD_ASSETS);
    expect(Buffer.compare(Buffer.from(png), Buffer.from(again))).toBe(0);
  });

  it('desenho de 60 peças: layout + SVG + PNG abaixo de 400 ms (wasm já aquecido)', async () => {
    await renderCardPng(renderCardSvg(CASES[4]![1]), CARD_ASSETS);
    const t0 = performance.now();
    await renderCardPng(renderCardSvg(layoutShareCard(big, { verdict: verdictOf(big) })), CARD_ASSETS);
    expect(performance.now() - t0).toBeLessThan(400);
  });

  it('draws the text with the embedded fonts and keeps it inside the frame', async () => {
    for (const [, layout] of [CASES[0]!, CASES[6]!]) {
      const box = await measureRenderedBox(renderCardSvg(layout, { textOnly: true }), CARD_ASSETS);
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(24);
      expect(box!.y).toBeGreaterThanOrEqual(24);
      expect(box!.x + box!.width).toBeLessThanOrEqual(CARD_WIDTH - 24);
      expect(box!.y + box!.height).toBeLessThanOrEqual(CARD_HEIGHT - 24);
      expect(box!.width).toBeGreaterThan(600);
    }
  });
});
