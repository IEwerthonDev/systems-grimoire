import { getMission } from '../missions/fichas';
import { evaluateMission } from '../missions/evaluate-mission';
import { withMissionWorkload } from '../missions/mission-load';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import type { Verdict } from '../schema/judge';
import { normalizeGraph } from '../schema/normalize-graph';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { computeShareVerdict } from './share-verdict';
import { isShareableProblemId, isValidSharedGraph, SHARE_PUBLISH_MAX_BYTES, type ShareLang } from './shared-design';

export const DUEL_NAME_MAX_CHARS = 24;
/** Quantas respostas um duelo guarda; o placar mostra as melhores. */
export const DUEL_MAX_RESPONSES = 50;
export const DUEL_BOARD_TOP = 10;

/**
 * O que o placar do duelo compara (AD-178), sempre recalculado no servidor pelo motor determinístico a partir do grafo:
 * a nota do juiz sem IA (a mesma do link, AD-135), selo, estrelas da ficha e, na carga da missão, custo, p99 e disponibilidade.
 */
export interface DuelScore {
  score: number;
  status: Verdict;
  seal: boolean;
  stars: number;
  starsTotal: number;
  costUsd: number;
  p99Ms: number;
  availabilityPct: number;
}

export interface DuelEntry extends DuelScore {
  /** Apelido digitado (limpo); vazio = anônimo. */
  name: string;
  at: string;
}

/** Duelo como o KV guarda: missão, idioma de quem desafiou e o desafiante com o desenho (só revelado a quem responde). */
export interface StoredDuel {
  v: 1;
  problemId: string;
  lang: ShareLang;
  challenger: DuelEntry;
  graph: ArchitectureGraph;
}

export type DuelSide = 'challenger' | 'rival' | 'tie';

/** Só missões têm duelo: o Laboratório não tem nota nem carga fixa. */
export function isDuelProblemId(problemId: unknown): problemId is string {
  return isShareableProblemId(problemId) && Boolean(getMission(problemId));
}

/** Nota, selo, estrelas e métricas na carga da missão; null quando não é missão. */
export function computeDuelScore(problemId: string, rawGraph: ArchitectureGraph, now: Date): DuelScore | null {
  const mission = getMission(problemId);
  if (!mission) return null;
  const graph = normalizeGraph(rawGraph);
  const verdict = computeShareVerdict(problemId, graph, now);
  if (!verdict || verdict.kind !== 'mission') return null;
  const ev = graph.nodes.length ? evaluateSimulation(withMissionWorkload(graph, mission.workload), null) : null;
  const finite = (n: number | undefined): number => (n != null && Number.isFinite(n) ? n : 0);
  const stars = evaluateMission(mission, graph).bonuses;
  return {
    score: verdict.score ?? 0,
    status: verdict.status ?? 'FAIL',
    seal: verdict.seal === true,
    stars: stars.filter((b) => b.done).length,
    starsTotal: stars.length,
    costUsd: Math.round(finite(ev?.monthlyCostUsd)),
    p99Ms: Math.round(finite(ev?.p99LatencyMs)),
    availabilityPct: Math.round(finite(ev?.availability) * 100) / 100,
  };
}

/** Apelido: até 24 caracteres visíveis, sem controle; vazio vira anônimo. */
export function cleanDuelName(raw: unknown): string | null {
  if (raw == null) return '';
  if (typeof raw !== 'string') return null;
  const visible = Array.from(raw, (ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch)).join('');
  const name = visible.replace(/\s+/g, ' ').trim();
  return Array.from(name).length > DUEL_NAME_MAX_CHARS ? null : name;
}

/**
 * Quem ganha: nota; empate, selo; depois estrelas; depois o mais barato; depois o p99 menor. Custo e p99 já vêm
 * arredondados (dólar e milissegundo), então empate é empate de verdade.
 */
export function compareDuel(a: DuelScore, b: DuelScore): number {
  if (a.score !== b.score) return b.score - a.score;
  if (a.seal !== b.seal) return a.seal ? -1 : 1;
  if (a.stars !== b.stars) return b.stars - a.stars;
  if (a.costUsd !== b.costUsd) return a.costUsd - b.costUsd;
  if (a.p99Ms !== b.p99Ms) return a.p99Ms - b.p99Ms;
  return 0;
}

export function duelWinner(challenger: DuelScore, rival: DuelScore): DuelSide {
  const c = compareDuel(challenger, rival);
  return c < 0 ? 'challenger' : c > 0 ? 'rival' : 'tie';
}

/** Quem leva cada linha do placar (nota e estrelas maiores, custo e p99 menores, disponibilidade maior). */
export function duelMetricWinners(challenger: DuelScore, rival: DuelScore): Record<'score' | 'stars' | 'costUsd' | 'p99Ms' | 'availabilityPct', DuelSide> {
  const hi = (a: number, b: number): DuelSide => (a > b ? 'challenger' : a < b ? 'rival' : 'tie');
  const lo = (a: number, b: number): DuelSide => hi(b, a);
  return {
    score: hi(challenger.score, rival.score),
    stars: hi(challenger.stars, rival.stars),
    costUsd: lo(challenger.costUsd, rival.costUsd),
    p99Ms: lo(challenger.p99Ms, rival.p99Ms),
    availabilityPct: hi(challenger.availabilityPct, rival.availabilityPct),
  };
}

export type DuelBodyParse = { ok: true; problemId: string; graph: ArchitectureGraph; name: string; lang: ShareLang; player?: string } | { ok: false; error: string };

/** Identificador anônimo que o navegador guarda para o duelo (AD-181): 16 a 64 caracteres de URL. */
export function isDuelPlayerId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(raw);
}

/** Por que o servidor recusa uma resposta: o cliente traduz o código (PT/EN). */
export type DuelRejectCode = 'already-answered' | 'own-duel' | 'copied' | 'network-limit' | 'full';

/**
 * Corpo de criar ou responder um duelo: `{ v: 1, problemId, graph, name?, lang? }`. Só o grafo e o apelido entram:
 * nota, custo ou estrelas que o cliente mandar são ignorados (o servidor recalcula).
 */
export function parseDuelBody(body: unknown): DuelBodyParse {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'body must be an object' };
  const raw = body as Record<string, unknown>;
  if (raw.v !== 1) return { ok: false, error: 'v must be 1' };
  if (!isDuelProblemId(raw.problemId)) return { ok: false, error: 'duels are only for missions' };
  if (!isValidSharedGraph(raw.graph)) return { ok: false, error: 'invalid graph' };
  if (new TextEncoder().encode(JSON.stringify(raw.graph)).length > SHARE_PUBLISH_MAX_BYTES) return { ok: false, error: 'graph too large' };
  const name = cleanDuelName(raw.name);
  if (name === null) return { ok: false, error: `name must be up to ${DUEL_NAME_MAX_CHARS} characters` };
  if (raw.lang != null && raw.lang !== 'pt-BR' && raw.lang !== 'en') return { ok: false, error: 'lang must be pt-BR or en' };
  if (raw.player != null && !isDuelPlayerId(raw.player)) return { ok: false, error: 'player must be 16 to 64 URL-safe characters' };
  const base = { ok: true as const, problemId: raw.problemId, graph: normalizeGraph(raw.graph), name, lang: raw.lang === 'en' ? ('en' as const) : ('pt-BR' as const) };
  return isDuelPlayerId(raw.player) ? { ...base, player: raw.player } : base;
}

function isNum(v: unknown, max = 1e9): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
}

/** Confere uma entrada lida do KV ou da API; o que não bate vira null. */
export function parseDuelEntry(raw: unknown): DuelEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const e = raw as Record<string, unknown>;
  const name = cleanDuelName(e.name);
  if (name === null || typeof e.at !== 'string' || e.at.length > 40) return null;
  if (!isNum(e.score, 100) || !isNum(e.stars, 50) || !isNum(e.starsTotal, 50) || !isNum(e.costUsd) || !isNum(e.p99Ms) || !isNum(e.availabilityPct, 100)) return null;
  if (e.status !== 'PASS' && e.status !== 'PARTIAL' && e.status !== 'FAIL') return null;
  if (typeof e.seal !== 'boolean') return null;
  return {
    name,
    at: e.at,
    score: e.score,
    status: e.status,
    seal: e.seal,
    stars: e.stars,
    starsTotal: e.starsTotal,
    costUsd: e.costUsd,
    p99Ms: e.p99Ms,
    availabilityPct: e.availabilityPct,
  };
}

export function parseStoredDuel(raw: unknown): StoredDuel | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  if (d.v !== 1 || !isDuelProblemId(d.problemId) || !isValidSharedGraph(d.graph)) return null;
  const challenger = parseDuelEntry(d.challenger);
  if (!challenger) return null;
  return { v: 1, problemId: d.problemId, lang: d.lang === 'en' ? 'en' : 'pt-BR', challenger, graph: d.graph };
}

/** As melhores respostas primeiro (mesma regra do placar), empate pela que chegou antes. */
export function rankDuelEntries(entries: readonly DuelEntry[]): DuelEntry[] {
  return [...entries].sort((a, b) => compareDuel(a, b) || a.at.localeCompare(b.at));
}
