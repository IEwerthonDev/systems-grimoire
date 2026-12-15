import { isDuelPlayerId, isShareSlug, isValidSharedGraph, parseDuelEntry, type ArchitectureGraph, type DuelEntry, type DuelRejectCode, type DuelSide } from '@sdq/shared';
import { getLocale } from '../i18n/locale';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** O placar público do duelo (AD-178): sem o desenho de ninguém. */
export interface DuelBoard {
  slug: string;
  problemId: string;
  challenger: DuelEntry;
  board: DuelEntry[];
  responses: number;
  url: string;
}

/** O que volta para quem responde: o placar mais o desenho do desafiante, agora revelado. */
export interface DuelAnswer extends DuelBoard {
  you: DuelEntry;
  challengerGraph: ArchitectureGraph;
  winner: DuelSide;
  place: number;
}

export type DuelCreateResult = { ok: true; slug: string; url: string; challenger: DuelEntry } | { ok: false; status: number };
export type DuelFetchResult = { status: 'ok'; duel: DuelBoard } | { status: 'missing' } | { status: 'error' };
export type DuelAnswerResult = { ok: true; answer: DuelAnswer } | { ok: false; status: number; code?: DuelRejectCode };

const REJECT_CODES: readonly DuelRejectCode[] = ['already-answered', 'own-duel', 'copied', 'network-limit', 'full'];

/** `?duel=<slug>`: null sem o parâmetro, `invalid` quando não é um slug. */
export function readDuelSlug(search: string): string | null | 'invalid' {
  const raw = new URLSearchParams(search).get('duel');
  if (raw === null) return null;
  return isShareSlug(raw) ? raw : 'invalid';
}

const PLAYER_KEY = 'sdq-duel-player';

/** Identificador anônimo deste navegador nos duelos (AD-181): criado uma vez e guardado; sem storage, um por página. */
let sessionPlayer: string | null = null;
export function duelPlayerId(storage: Storage | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): string {
  try {
    const saved = storage?.getItem(PLAYER_KEY);
    if (isDuelPlayerId(saved)) return saved;
  } catch {
    /* sem storage: vale o da página */
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const fresh = sessionPlayer ?? Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  sessionPlayer = fresh;
  try {
    storage?.setItem(PLAYER_KEY, fresh);
  } catch {
    /* idem */
  }
  return fresh;
}

function body(problemId: string, graph: ArchitectureGraph, name: string): string {
  return JSON.stringify({ v: 1, problemId, graph, name, player: duelPlayerId(), lang: getLocale() === 'en' ? 'en' : 'pt-BR' });
}

function linkOf(url: unknown, slug: string): string {
  return typeof url === 'string' && /^https?:\/\//.test(url) ? url : `${location.origin}/duelo/${slug}`;
}

function parseBoard(data: Record<string, unknown>, slug: string): DuelBoard | null {
  const challenger = parseDuelEntry(data.challenger);
  if (!challenger || typeof data.problemId !== 'string') return null;
  const board = Array.isArray(data.board) ? data.board.map(parseDuelEntry).filter((e): e is DuelEntry => e !== null) : [];
  const responses = typeof data.responses === 'number' ? data.responses : board.length;
  return { slug, problemId: data.problemId, challenger, board, responses, url: linkOf(data.url, slug) };
}

export async function createDuel(problemId: string, graph: ArchitectureGraph, name: string, fetchImpl: FetchLike = fetch): Promise<DuelCreateResult> {
  try {
    const res = await fetchImpl('/api/share?duel=new', { method: 'POST', headers: { 'content-type': 'application/json' }, body: body(problemId, graph, name) });
    if (!res.ok) return { ok: false, status: res.status };
    const data = (await res.json()) as Record<string, unknown>;
    const challenger = parseDuelEntry(data.challenger);
    if (!isShareSlug(data.slug) || !challenger) return { ok: false, status: 502 };
    return { ok: true, slug: data.slug, url: linkOf(data.url, data.slug), challenger };
  } catch {
    return { ok: false, status: 0 };
  }
}

export async function fetchDuel(slug: string, fetchImpl: FetchLike = fetch): Promise<DuelFetchResult> {
  try {
    const res = await fetchImpl(`/api/share?duel=${encodeURIComponent(slug)}`);
    if (res.status === 404) return { status: 'missing' };
    if (!res.ok) return { status: 'error' };
    const duel = parseBoard((await res.json()) as Record<string, unknown>, slug);
    return duel ? { status: 'ok', duel } : { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

export async function answerDuel(slug: string, problemId: string, graph: ArchitectureGraph, name: string, fetchImpl: FetchLike = fetch): Promise<DuelAnswerResult> {
  try {
    const res = await fetchImpl(`/api/share?duel=${encodeURIComponent(slug)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body(problemId, graph, name) });
    if (!res.ok) {
      const code = res.status === 409 ? ((await res.json().catch(() => null)) as { code?: unknown } | null)?.code : undefined;
      return REJECT_CODES.includes(code as DuelRejectCode) ? { ok: false, status: res.status, code: code as DuelRejectCode } : { ok: false, status: res.status };
    }
    const data = (await res.json()) as Record<string, unknown>;
    const board = parseBoard(data, slug);
    const you = parseDuelEntry(data.you);
    const winner = data.winner === 'challenger' || data.winner === 'rival' || data.winner === 'tie' ? data.winner : null;
    if (!board || !you || !winner || !isValidSharedGraph(data.challengerGraph)) return { ok: false, status: 502 };
    return { ok: true, answer: { ...board, you, winner, challengerGraph: data.challengerGraph, place: typeof data.place === 'number' ? data.place : 1 } };
  } catch {
    return { ok: false, status: 0 };
  }
}

const NAME_KEY = 'sdq-duel-name';

export function rememberedDuelName(storage: Storage | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): string {
  try {
    return storage?.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function rememberDuelName(name: string, storage: Storage | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): void {
  try {
    storage?.setItem(NAME_KEY, name);
  } catch {
    /* sem storage, o apelido só não fica lembrado */
  }
}
