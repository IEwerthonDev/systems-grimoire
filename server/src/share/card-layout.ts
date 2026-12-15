import {
  CATEGORY_RARITY,
  computeShareStats,
  formatCompactNumber,
  getComponentMeta,
  getMission,
  getProblem,
  localizeProblem,
  RUNES_V2,
  SANDBOX_PROBLEM_ID,
  servesNothing,
  statusHeadroom,
  waitingRoomPass,
  type ComponentType,
  type ShareLang,
  type SharedDesign,
  type ShareStats,
  type ShareVerdict,
} from '@sdq/shared';
import type { FontRole } from './glyph-widths';
import { fitText, measureText, sanitizeForFont } from './text-measure';

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;
/** Tamanho da peça no canvas do jogo: as posições salvas são o canto de cima à esquerda dela. */
const NODE_W = 200;
const NODE_H = 120;

/** Tokens do grimório (docs/design/DESIGN.md §A.3). A paleta é a Ametista, a marca. */
export const CARD_COLORS = {
  abyss: '#0a0810',
  crypt: '#120e18',
  stone: '#1a1522',
  bone: '#ede8f1',
  ash: '#b7aec2',
  dust: '#998fa6',
  arcane: '#c493ea',
  arcaneHi: '#e2c9f7',
  arcaneNight: '#3a1d4a',
  lineIron: '#3a3046',
  lineGold: '#6e5a33',
  ok: '#4fd69c',
  warn: '#ff9f43',
  hot: '#ff5a6e',
  rarity: { normal: '#d8d4e0', magic: '#8f9dff', rare: '#f0d264', unique: '#c8a15a' },
} as const;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Zonas da prévia (AD-143). A 500×262 do feed tudo encolhe ~2,4×: texto nasce com ≥ 30 px. O X põe o domínio
 * por cima do canto de baixo à esquerda, então essa faixa fica sem texto nem desenho.
 */
export const CARD_ZONES = {
  left: { x: 64, y: 44, w: 560, h: 506 },
  constellation: { x: 672, y: 56, w: 472, h: 452 },
  footer: { x: 672, y: 556, w: 472, h: 44 },
  xDomain: { x: 0, y: 556, w: 300, h: 74 },
} as const satisfies Record<string, Box>;

export const CARD_MIN_FONT = 30;

export interface CardText {
  text: string;
  x: number;
  /** Linha de base. */
  y: number;
  size: number;
  font: FontRole;
  fill: string;
  /** Cor que fica atrás do texto (para o contraste). */
  bg: string;
  anchor: 'start' | 'end' | 'middle';
  /** Largura medida com as métricas da fonte embutida. */
  width: number;
}

/** Caixa que o texto ocupa: subida ~0,8 do corpo e descida ~0,3. */
export function textBox(t: CardText): Box {
  const left = t.anchor === 'end' ? t.x - t.width : t.anchor === 'middle' ? t.x - t.width / 2 : t.x;
  return { x: left, y: t.y - t.size * 0.8, w: t.width, h: t.size * 1.1 };
}

/** Uma peça como glifo circular com a runa v2 do tipo. */
export interface CardGlyph {
  id: string;
  cx: number;
  cy: number;
  r: number;
  stroke: string;
  /** Chave em RUNES_V2. */
  rune: string;
  /** Citada num achado do juiz (gargalo, grave): ganha o anel vermelho. */
  hot: boolean;
}

/** Conexão como curva, com gradiente da ametista à raridade do destino. */
export interface CardLink {
  d: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  to: string;
}

export interface CardStar {
  x: number;
  y: number;
  r: number;
  opacity: number;
}

export type SealTone = 'pass' | 'partial' | 'fail';

export interface CardSeal {
  cx: number;
  cy: number;
  /** Raio do hexágono (vértice de cima ao centro). */
  r: number;
  color: string;
  tone: SealTone;
  /** Selo da missão (dourado nos vértices). */
  sealed: boolean;
  /** Sem nota (Laboratório): o ícone vai dentro do hexágono. */
  iconInside: boolean;
  /** Ícone ao lado da palavra (missão). */
  icon: { x: number; y: number; size: number } | null;
}

export interface ShareCardLayout {
  width: number;
  height: number;
  constellation: Box;
  glyphs: CardGlyph[];
  links: CardLink[];
  /** Peças que não couberam (o "+N"). */
  hidden: number;
  stars: CardStar[];
  seal: CardSeal | null;
  /** Espiral da marca ao lado do nome. */
  brand: { x: number; y: number; size: number };
  texts: CardText[];
  stats: ShareStats;
}

const COPY = {
  'pt-BR': {
    fallbackTitle: 'Um desenho no Systems Grimoire',
    lab: 'Laboratório',
    pieces: (n: number, e: number) => `${n} ${n === 1 ? 'peça' : 'peças'} · ${e} ${e === 1 ? 'conexão' : 'conexões'}`,
    load: 'Carga',
    latency: 'Latência p95',
    empty: 'Desenho vazio',
    holdsUpTo: 'Aguenta até',
    holdsMore: 'Aguenta mais de',
    letsThrough: 'Deixa passar',
    loadOnly: 'Carga',
    p95: 'p95',
    servedInTime: 'Atende a tempo',
    status: { PASS: 'Aprovado', PARTIAL: 'Parcial', FAIL: 'Reprovado' },
    sealed: 'com selo',
    score: 'nota do juiz',
    diagnosis: 'diagnóstico do juiz',
    blockers: (n: number) => (n === 1 ? 'grave' : 'graves'),
    majors: (n: number) => (n === 1 ? 'aviso' : 'avisos'),
  },
  en: {
    fallbackTitle: 'A design on Systems Grimoire',
    lab: 'Laboratory',
    pieces: (n: number, e: number) => `${n} ${n === 1 ? 'piece' : 'pieces'} · ${e} ${e === 1 ? 'connection' : 'connections'}`,
    load: 'Load',
    latency: 'p95 latency',
    empty: 'Empty drawing',
    holdsUpTo: 'Holds up to',
    holdsMore: 'Holds more than',
    letsThrough: 'Lets through',
    loadOnly: 'Load',
    p95: 'p95',
    servedInTime: 'Served in time',
    status: { PASS: 'Passed', PARTIAL: 'Partial', FAIL: 'Failed' },
    sealed: 'sealed',
    score: "judge's score",
    diagnosis: "judge's diagnosis",
    blockers: () => 'serious',
    majors: (n: number) => (n === 1 ? 'warning' : 'warnings'),
  },
} as const;

export const BRAND_NAME = 'Systems Grimoire';

export function text(
  raw: string,
  x: number,
  y: number,
  size: number,
  font: FontRole,
  fill: string,
  maxWidth: number,
  anchor: CardText['anchor'] = 'start',
  bg: string = CARD_COLORS.abyss,
): CardText {
  const fitted = fitText(raw, font, size, maxWidth);
  return { text: fitted, x, y, size, font, fill, bg, anchor, width: measureText(fitted, font, size) };
}

/** Maior corpo da lista em que o texto cabe inteiro; senão o menor, com reticências. */
export function fitSize(raw: string, font: FontRole, sizes: readonly number[], maxWidth: number): number {
  const clean = sanitizeForFont(raw, font).trim();
  return sizes.find((s) => measureText(clean, font, s) <= maxWidth) ?? sizes[sizes.length - 1]!;
}

function rarityOf(type: ComponentType): string {
  try {
    return CARD_COLORS.rarity[CATEGORY_RARITY[getComponentMeta(type).category]];
  } catch {
    return CARD_COLORS.rarity.normal;
  }
}

function runeOf(type: string): string {
  return Object.prototype.hasOwnProperty.call(RUNES_V2, `rune-${type}`) ? `rune-${type}` : 'rune-app_server';
}

/** Título da missão no idioma da prévia. */
export function missionTitle(problemId: string, lang: ShareLang): string {
  if (problemId === SANDBOX_PROBLEM_ID) return COPY[lang].lab;
  const problem = getProblem(problemId);
  return problem ? localizeProblem(problem, lang).title : problemId;
}

/** Título do link: o que o jogador escreveu ou um padrão no idioma. */
export function shareTitle(design: SharedDesign): string {
  return design.title ?? COPY[design.lang ?? 'pt-BR'].fallbackTitle;
}

/** Linha de descrição (metas e página): missão, peças e os números da simulação. */
export function shareDescription(design: SharedDesign, stats: ShareStats = computeShareStats(design.graph)): string {
  const lang = design.lang ?? 'pt-BR';
  const c = COPY[lang];
  const parts = [missionTitle(design.problemId, lang), c.pieces(stats.nodes, stats.edges)];
  if (stats.nodes > 0) {
    parts.push(`${c.load} ${formatCompactNumber(stats.loadRps, lang)} req/s`, latencyPart(stats, lang).join(' '));
  }
  return parts.join(' · ');
}

function latencyPart(stats: ShareStats, lang: ShareLang): [string, string] {
  const c = COPY[lang];
  return servesNothing(stats) ? [c.servedInTime, '0 req/s'] : [c.latency, `${stats.p95LatencyMs} ms`];
}

/**
 * Título em até 3 linhas equilibradas (AD-143). Grenze é larga: "system design não oficial" já mede 700 px a 76, então
 * 2 linhas de 560 px cortariam quase todo título real. Ordem: 1 linha (84 → 76), 2 linhas (84 → 76), 3 linhas (76 → 72);
 * entre as quebras possíveis, a de linha mais longa mais curta. Não coube: 3 linhas a 72 com reticências na última.
 */
export const TITLE_MAX_LINES = 3;

export function titleLines(raw: string, maxWidth: number): { size: number; lines: string[] } {
  const clean = sanitizeForFont(raw, 'display').trim();
  const width = (s: string, size: number) => measureText(s, 'display', size);
  const words = clean.split(' ');
  const join = (a: number, b: number) => words.slice(a, b).join(' ');
  const best = (size: number, count: number): string[] | null => {
    let pick: { lines: string[]; worst: number } | null = null;
    const consider = (lines: string[]) => {
      const worst = Math.max(...lines.map((l) => width(l, size)));
      if (worst <= maxWidth && (!pick || worst < pick.worst)) pick = { lines, worst };
    };
    if (count === 1) consider([clean]);
    for (let i = 1; count === 2 && i < words.length; i += 1) consider([join(0, i), join(i, words.length)]);
    for (let i = 1; count === 3 && i < words.length; i += 1) {
      for (let j = i + 1; j < words.length; j += 1) consider([join(0, i), join(i, j), join(j, words.length)]);
    }
    return pick ? (pick as { lines: string[] }).lines : null;
  };
  const tries: Array<[number, number]> = [
    [1, 84], [1, 80], [1, 76],
    [2, 84], [2, 80], [2, 76],
    [3, 76], [3, 72],
  ];
  for (const [count, size] of tries) {
    const lines = best(size, count);
    if (lines) return { size, lines };
  }
  /* não coube: enche linha a linha (palavra maior que a linha quebra por letra) e corta a última */
  const size = 72;
  const lines: string[] = [];
  let rest = clean;
  while (rest && lines.length < TITLE_MAX_LINES - 1) {
    const chars = Array.from(rest);
    let cut = 0;
    let lastSpace = -1;
    while (cut < chars.length && width(chars.slice(0, cut + 1).join(''), size) <= maxWidth) {
      if (chars[cut] === ' ') lastSpace = cut;
      cut += 1;
    }
    const breakAt = cut >= chars.length ? cut : lastSpace > 0 ? lastSpace : Math.max(1, cut);
    lines.push(chars.slice(0, breakAt).join('').trimEnd());
    rest = chars.slice(breakAt).join('').trim();
  }
  if (rest) lines.push(fitText(rest, 'display', size, maxWidth));
  return { size, lines };
}

/* ---------- constelação ---------- */

/** FNV-1a 32 bits. */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: sequência determinística a partir da semente. */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (n: number): number => Math.round(n * 10) / 10;

/** Teto de glifos desenhados: acima disso a constelação vira ruído a 500 px. */
export const MAX_GLYPHS = 36;
/** Folga entre centros, em diâmetros: abaixo disso a peça de menor prioridade sai e entra no "+N". */
export const MIN_GAP = 1.25;
/** Diâmetro do glifo (px). */
export const GLYPH_MIN = 40;
export const GLYPH_MAX = 56;

interface Placed {
  id: string;
  x: number;
  y: number;
}

/** Até quanto um eixo pode esticar em relação ao outro: um desenho comprido e baixo ainda ocupa a altura. */
const MAX_STRETCH = 1.8;
/** Zoom máximo do desenho pequeno: 1 peça vira um glifo de 123 px em vez de 56. */
export const SMALL_DRAWING_ZOOM_MAX = 2.2;

/**
 * Desenho pequeno não fica minúsculo no feed (AD-169): a 500 px, um glifo de 56 px vira 23 px. Com poucas peças o
 * desenho inteiro aproxima (glifos e vãos), 2,2× com 1 peça, 0,2× a menos por peça, até 1× a partir de 7.
 */
export function smallDrawingZoom(pieces: number): number {
  if (pieces <= 0) return 1;
  return Math.round(Math.max(1, Math.min(SMALL_DRAWING_ZOOM_MAX, 2.4 - 0.2 * pieces)) * 100) / 100;
}

function fitPoints(points: Placed[], inner: Box, zoom = 1): (p: Placed) => { x: number; y: number } {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanW = Math.max(...xs) - minX;
  const spanH = Math.max(...ys) - minY;
  /* teto de 1,1 por eixo (vezes o zoom do desenho pequeno): 2 ou 3 peças não voam para os cantos */
  let sx = spanW > 0 ? Math.min(inner.w / spanW, 1.1 * zoom) : 1;
  let sy = spanH > 0 ? Math.min(inner.h / spanH, 1.1 * zoom) : 1;
  if (spanW > 0 && spanH > 0) {
    sx = Math.min(sx, sy * MAX_STRETCH);
    sy = Math.min(sy, sx * MAX_STRETCH);
  }
  const offX = inner.x + (inner.w - spanW * sx) / 2;
  const offY = inner.y + (inner.h - spanH * sy) / 2;
  return (p) => ({ x: offX + (p.x - minX) * sx, y: offY + (p.y - minY) * sy });
}

function nearest(points: Array<{ x: number; y: number }>): number {
  let best = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) best = Math.min(best, Math.hypot(points[i]!.x - points[j]!.x, points[i]!.y - points[j]!.y));
  }
  return best;
}

function layoutConstellation(design: SharedDesign, verdict: ShareVerdict | null, area: Box): { glyphs: CardGlyph[]; links: CardLink[]; hidden: number } {
  const nodes = design.graph.nodes;
  if (nodes.length === 0) return { glyphs: [], links: [], hidden: 0 };
  const hotIds = new Set((verdict?.findings ?? []).flatMap((f) => f.nodeIds));
  const degree = new Map<string, number>();
  for (const e of design.graph.edges) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }
  const order = nodes.map((n, i) => ({ n, i })).sort((a, b) => {
    const hot = Number(hotIds.has(b.n.id)) - Number(hotIds.has(a.n.id));
    if (hot !== 0) return hot;
    const deg = (degree.get(b.n.id) ?? 0) - (degree.get(a.n.id) ?? 0);
    return deg !== 0 ? deg : a.i - b.i;
  });
  const all: Placed[] = nodes.map((n) => ({ id: n.id, x: (n.position?.x ?? 0) + NODE_W / 2, y: (n.position?.y ?? 0) + NODE_H / 2 }));
  const byId = new Map(all.map((p) => [p.id, p]));
  const zoom = smallDrawingZoom(nodes.length);
  const pad = (GLYPH_MAX * zoom) / 2 + 10;
  const inner: Box = { x: area.x + pad, y: area.y + pad, w: area.w - pad * 2, h: area.h - pad * 2 };

  /* diâmetro: 56 com poucas peças (vezes o zoom do desenho pequeno), encolhe até 40 para caber o vão entre vizinhos */
  const place = fitPoints(all, inner, zoom);
  const at0 = all.map((p) => place(p));
  const roomy = Math.max(GLYPH_MIN, Math.min(GLYPH_MAX * zoom, (62 - nodes.length * 0.8) * zoom));
  const diameter = Math.max(GLYPH_MIN, Math.min(roomy, nearest(at0) / MIN_GAP));
  const r = diameter / 2;

  /* afina: na ordem de prioridade, entra quem não encosta em ninguém já escolhido */
  const kept: Placed[] = [];
  const keptAt: Array<{ x: number; y: number }> = [];
  for (const { n } of order) {
    if (kept.length >= MAX_GLYPHS) break;
    const p = place(byId.get(n.id)!);
    if (keptAt.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < diameter * MIN_GAP)) continue;
    kept.push(byId.get(n.id)!);
    keptAt.push(p);
  }
  /* reescala só os que ficaram: a caixa só encolhe, então os vãos só crescem */
  const fit = fitPoints(kept, inner, zoom);
  const keptSet = new Set(kept.map((p) => p.id));
  const glyphs: CardGlyph[] = [];
  const at = new Map<string, CardGlyph>();
  for (const n of nodes) {
    if (!keptSet.has(n.id)) continue;
    const p = fit(byId.get(n.id)!);
    const g: CardGlyph = { id: n.id, cx: r1(p.x), cy: r1(p.y), r, stroke: rarityOf(n.type), rune: runeOf(n.type), hot: hotIds.has(n.id) };
    glyphs.push(g);
    at.set(n.id, g);
  }
  const links: CardLink[] = [];
  const seen = new Set<string>();
  for (const e of design.graph.edges) {
    const a = at.get(e.from);
    const b = at.get(e.to);
    if (!a || !b || a === b) continue;
    const key = [a.id, b.id].sort().join('\u0000');
    if (seen.has(key)) continue;
    seen.add(key);
    links.push(curve(a, b));
  }
  return { glyphs, links, hidden: nodes.length - glyphs.length };
}

/** Curva em S com tangentes no eixo dominante, saindo e chegando na borda dos glifos. */
function curve(a: CardGlyph, b: CardGlyph): CardLink {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const sx = horizontal ? Math.sign(dx) || 1 : 0;
  const sy = horizontal ? 0 : Math.sign(dy) || 1;
  const gap = a.r + 4;
  const x1 = a.cx + sx * gap;
  const y1 = a.cy + sy * gap;
  const x2 = b.cx - sx * (b.r + 4);
  const y2 = b.cy - sy * (b.r + 4);
  const k = 0.5;
  const c1 = horizontal ? [x1 + (x2 - x1) * k, y1] : [x1, y1 + (y2 - y1) * k];
  const c2 = horizontal ? [x2 - (x2 - x1) * k, y2] : [x2, y2 - (y2 - y1) * k];
  const d = `M${r1(x1)} ${r1(y1)}C${r1(c1[0]!)} ${r1(c1[1]!)} ${r1(c2[0]!)} ${r1(c2[1]!)} ${r1(x2)} ${r1(y2)}`;
  return { d, x1: r1(x1), y1: r1(y1), x2: r1(x2), y2: r1(y2), to: b.stroke };
}

/** Céu de estrelas do lado do desenho, com a semente do próprio desenho: o mesmo link, o mesmo céu. */
function starfield(design: SharedDesign): CardStar[] {
  return starfieldFrom(`${design.problemId}|${design.title ?? ''}|${design.graph.nodes.map((n) => n.id).join(',')}`);
}

/** O céu de estrelas da direita, determinístico pela semente. */
export function starfieldFrom(key: string): CardStar[] {
  const next = rng(hash32(key));
  const stars: CardStar[] = [];
  const foot = CARD_ZONES.footer;
  while (stars.length < 90) {
    const x = 624 + next() * 552;
    const y = 28 + next() * 574;
    const r = 0.6 + next() ** 3 * 1.6;
    const opacity = 0.25 + next() * 0.55;
    if (x > foot.x - 60 && y > foot.y - 10) continue;
    stars.push({ x: r1(x), y: r1(y), r: r1(r), opacity: Math.round(opacity * 100) / 100 });
  }
  return stars;
}

/* ---------- veredito ---------- */

/** Largura útil dentro do hexágono do selo: o lado vertical do filete interno (raio − 10) menos 8 px de cada lado. */
export function sealInnerWidth(radius: number): number {
  return (radius - 10) * Math.sqrt(3) - 16;
}

export const TONE_COLOR: Record<SealTone, string> = { pass: CARD_COLORS.ok, partial: CARD_COLORS.warn, fail: CARD_COLORS.hot };

export function toneOf(verdict: ShareVerdict): SealTone {
  if (verdict.kind === 'mission') return verdict.status === 'PASS' ? 'pass' : verdict.status === 'PARTIAL' ? 'partial' : 'fail';
  if (verdict.blockers > 0) return 'fail';
  return verdict.majors > 0 ? 'partial' : 'pass';
}

/**
 * Capacidade compacta arredondada para baixo: "aguenta até 18k" com 17.999 prometeria 1 req/s a mais; sai "17,9k".
 */
export function formatCapacity(value: number, lang: ShareLang): string {
  const sep = lang === 'en' ? '.' : ',';
  const fmt = (n: number, suffix: string) => {
    const floored = n >= 100 ? Math.floor(n).toString() : (Math.floor(n * 10) / 10).toString();
    return `${floored.replace('.', sep)}${suffix}`;
  };
  if (value >= 1_000_000) return fmt(value / 1_000_000, 'M');
  if (value >= 1_000) return fmt(value / 1_000, 'k');
  return Math.floor(value).toString();
}

/**
 * O primeiro número: a capacidade, o mesmo do aviso do topo do jogo ("Aguenta até N RPS; gargalo: X"), de
 * `statusHeadroom` (na missão, com a carga e o mix da missão; no Laboratório, com a carga do desenho). Nunca a vazão
 * servida, que num desenho reprovado pareceria "aguenta". Sem gargalo até o teto do motor: "Aguenta mais de N", como
 * o jogo. Capacidade 0 ou indefinida: "Carga N req/s". Com sala de espera abaixo da capacidade (AD-161), o que de fato
 * passa: "Deixa passar L", a mesma `waitingRoomPass` do aviso do topo (AD-163).
 */
export function capacityRow(design: SharedDesign, stats: ShareStats, lang: ShareLang): [string, string] {
  const c = COPY[lang];
  const rps = (n: number) => `${formatCompactNumber(n, lang)} req/s`;
  const graph = design.graph;
  const mission = design.problemId === SANDBOX_PROBLEM_ID ? null : getMission(design.problemId);
  const headroom = graph.nodes.length > 0 && graph.edges.length > 0 ? statusHeadroom(graph, mission) : null;
  if (!headroom || !Number.isFinite(headroom.maxRps) || headroom.maxRps < 1) return [c.loadOnly, rps(headroom?.currentRps ?? stats.loadRps)];
  const room = waitingRoomPass(headroom);
  if (room) return [c.letsThrough, `${formatCapacity(room.passRps, lang)} req/s`];
  return [headroom.bottleneckId === null ? c.holdsMore : c.holdsUpTo, `${formatCapacity(headroom.maxRps, lang)} req/s`];
}

export interface ShareCardOptions {
  /** O veredito do link (AD-135: o gravado ao publicar, ou recalculado no GET). Sem ele, sem selo. */
  verdict?: ShareVerdict | null;
}

/**
 * A prévia 1200×630 do link (AD-143): à esquerda título, missão, o selo do juiz e dois números grandes; à direita o
 * desenho como constelação de runas; no rodapé direito a marca. Tudo calculado aqui (puro e determinístico);
 * `renderCardSvg` só desenha.
 */
export function layoutShareCard(design: SharedDesign, options: ShareCardOptions = {}): ShareCardLayout {
  const lang = design.lang ?? 'pt-BR';
  const c = COPY[lang];
  const verdict = options.verdict ?? null;
  const stats = computeShareStats(design.graph);
  const L = CARD_ZONES.left;
  const texts: CardText[] = [];

  /* bloco da esquerda: mede a altura e centra na zona; com 3 linhas de título os vãos e o selo encolhem */
  const title = titleLines(shareTitle(design), L.w);
  const tight = title.lines.length >= 3;
  const lineGap = Math.round(title.size * (tight ? 0.88 : 0.92));
  const SEAL_R = tight ? 68 : 75;
  const gap = tight ? { mission: 44, seal: 18, numbers: 48, row: 50 } : { mission: 54, seal: 26, numbers: 62, row: 58 };
  const hasNumbers = stats.nodes > 0;
  const titleAscent = Math.round(title.size * 0.8);
  let height = titleAscent + lineGap * (title.lines.length - 1) + gap.mission;
  if (verdict) height += gap.seal + SEAL_R * 2;
  if (hasNumbers) height += gap.numbers + gap.row + 13;
  else height += 10;
  const top = L.y + Math.max(0, (L.h - height) / 2);

  let y = top + titleAscent;
  title.lines.forEach((line, i) => {
    texts.push(text(line, L.x, y + i * lineGap, title.size, 'display', CARD_COLORS.bone, L.w));
  });
  y += lineGap * (title.lines.length - 1) + gap.mission;
  texts.push(text(missionTitle(design.problemId, lang), L.x, y, CARD_MIN_FONT, 'body', CARD_COLORS.arcane, L.w));

  let seal: CardSeal | null = null;
  if (verdict) {
    const tone = toneOf(verdict);
    const color = TONE_COLOR[tone];
    const cy = y + gap.seal + SEAL_R;
    const cx = L.x + SEAL_R * 0.866;
    const col = L.x + SEAL_R * 1.732 + 26;
    const colW = L.x + L.w - col;
    if (verdict.kind === 'mission' && verdict.status) {
      /* a nota cabe dentro do filete dourado interno (raio − 10), com folga */
      const score = String(verdict.score ?? 0);
      const inside = sealInnerWidth(SEAL_R);
      const scoreSize = fitSize(score, 'mono', [64, 60, 56, 52, 48, 44, 40], inside);
      texts.push(text(score, cx, cy + scoreSize * 0.36, scoreSize, 'mono', color, inside, 'middle', CARD_COLORS.crypt));
      const iconSize = 38;
      const word = c.status[verdict.status];
      const size = fitSize(word, 'display', [60, 56, 52, 48, 44], colW - iconSize - 12);
      texts.push(text(word, col + iconSize + 12, cy + 4, size, 'display', color, colW - iconSize - 12));
      const sub = verdict.seal ? c.sealed : c.score;
      texts.push(text(sub, col, cy + 48, CARD_MIN_FONT, 'body', verdict.seal ? CARD_COLORS.rarity.unique : CARD_COLORS.dust, colW));
      seal = { cx, cy, r: SEAL_R, color, tone, sealed: verdict.seal === true, iconInside: false, icon: { x: col, y: cy - 12 - iconSize / 2 - 4, size: iconSize } };
    } else {
      /* "N graves · M avisos": o número em mono (os algarismos da Grenze são de estilo antigo, o 0 parece "o") */
      const runs: Array<[string, FontRole]> = [
        [String(verdict.blockers), 'mono'],
        [`${c.blockers(verdict.blockers)} ·`, 'display'],
        [String(verdict.majors), 'mono'],
        [c.majors(verdict.majors), 'display'],
      ];
      const monoSize = (size: number) => Math.max(CARD_MIN_FONT, Math.round(size * 0.82));
      const space = (size: number) => measureText(' ', 'display', size) * 1.2;
      const runWidth = (size: number) =>
        runs.reduce((w, [t, f]) => w + measureText(t, f, f === 'mono' ? monoSize(size) : size), 0) + space(size) * (runs.length - 1);
      const size = [52, 48, 44, 40, 38].find((sz) => runWidth(sz) <= colW) ?? 38;
      let x = col;
      for (const [t, f] of runs) {
        const piece = text(t, x, cy + 4, f === 'mono' ? monoSize(size) : size, f, color, Math.max(0, col + colW - x));
        texts.push(piece);
        x += piece.width + space(size);
      }
      texts.push(text(c.diagnosis, col, cy + 48, CARD_MIN_FONT, 'body', CARD_COLORS.dust, colW));
      seal = { cx, cy, r: SEAL_R, color, tone, sealed: false, iconInside: true, icon: null };
    }
    y = cy + SEAL_R;
  }

  if (hasNumbers) {
    const rows: Array<[string, string]> = [
      capacityRow(design, stats, lang),
      servesNothing(stats) ? [c.servedInTime, '0 req/s'] : [c.p95, `${stats.p95LatencyMs} ms`],
    ];
    y += gap.numbers;
    rows.forEach(([label, value], i) => {
      const base = y + i * gap.row;
      const l = text(label, L.x, base, CARD_MIN_FONT, 'body', CARD_COLORS.ash, L.w);
      texts.push(l);
      texts.push(text(value, L.x + l.width + 14, base, 44, 'mono', CARD_COLORS.bone, L.w - l.width - 14));
    });
  }

  /* direita: constelação, "+N" e a marca */
  const area = CARD_ZONES.constellation;
  const { glyphs, links, hidden } = layoutConstellation(design, verdict, area);
  if (glyphs.length === 0) {
    texts.push(text(c.empty, area.x + area.w / 2, area.y + area.h / 2, CARD_MIN_FONT, 'body', CARD_COLORS.ash, area.w, 'middle'));
  }
  if (hidden > 0) {
    texts.push(text(`+${hidden}`, area.x + area.w, area.y + area.h + 38, CARD_MIN_FONT, 'mono', CARD_COLORS.ash, 160, 'end'));
  }
  const foot = CARD_ZONES.footer;
  const brandText = text(BRAND_NAME, foot.x + foot.w, foot.y + 34, 34, 'display', CARD_COLORS.bone, foot.w - 48, 'end');
  texts.push(brandText);
  const brand = { x: foot.x + foot.w - brandText.width - 50, y: foot.y, size: 40 };

  return { width: CARD_WIDTH, height: CARD_HEIGHT, constellation: area, glyphs, links, hidden, stars: starfield(design), seal, brand, texts, stats };
}
