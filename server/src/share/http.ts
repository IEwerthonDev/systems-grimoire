import { createHmac, randomBytes } from 'node:crypto';
import {
  computeDuelScore,
  computeShareStats,
  computeShareVerdict,
  DUEL_BOARD_TOP,
  DUEL_MAX_RESPONSES,
  duelWinner,
  isShareSlug,
  makeShareSlug,
  parseDuelBody,
  parseSharePublish,
  rankDuelEntries,
  sameDuelDesign,
  type DuelEntry,
  type DuelRejectCode,
  type SharedDesign,
  type ShareVerdict,
  type StoredDuel,
} from '@sdq/shared';
import { logRouteError } from '../observability/route-error-log';
import { clientIp } from '../platform/client-ip';
import { layoutShareCard } from './card-layout';
import { renderCardPng, type CardAssets } from './card-png';
import { renderCardSvg } from './card-svg';
import { layoutDuelCard } from './card-duel';
import { duelPath, pagePath, renderDuelPage, renderNotFoundPage, renderSharePage } from './page';
import { contentHash, type ShareStore, type StoredShare } from './store';

/** O link é permanente: a CDN pode guardar a resposta de um slug que existe por um ano. */
export const IMMUTABLE = 'public, max-age=86400, s-maxage=31536000, immutable';
const SLUG_ATTEMPTS = 5;

export type ShareHttpResponse =
  | { status: number; kind: 'json'; headers: Record<string, string>; body: Record<string, unknown> }
  | { status: number; kind: 'html'; headers: Record<string, string>; body: string }
  | { status: number; kind: 'png'; headers: Record<string, string>; body: Uint8Array };

export interface ShareRequest {
  method?: string;
  query: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ShareDeps {
  store: ShareStore;
  assets: () => CardAssets;
  env?: NodeJS.ProcessEnv;
  randomByte?: () => number;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function json(status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): ShareHttpResponse {
  return { status, kind: 'json', headers, body };
}

/**
 * Origem pública para as URLs absolutas das metas: `SHARE_PUBLIC_ORIGIN` quando definida; senão o
 * host da requisição (na Vercel é o domínio servido), sempre https fora de localhost.
 */
export function publicOrigin(headers: ShareRequest['headers'], env: NodeJS.ProcessEnv = process.env): string {
  const fixed = env.SHARE_PUBLIC_ORIGIN?.trim().replace(/\/+$/, '');
  if (fixed && /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(fixed)) return fixed;
  const host = (first(headers['x-forwarded-host']) ?? first(headers.host) ?? '').split(',')[0]!.trim();
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return 'https://systems-grimoire.vercel.app';
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  return `${local ? 'http' : 'https'}://${host}`;
}

function defaultRandomByte(): () => number {
  let pool = randomBytes(0);
  let i = 0;
  return () => {
    if (i >= pool.length) {
      pool = randomBytes(64);
      i = 0;
    }
    return pool[i++]!;
  };
}

/**
 * Grava o desenho com o veredito determinístico do juiz (AD-135: calculado aqui, nunca vindo do cliente) e
 * devolve o slug; o mesmo desenho já publicado volta com o slug de antes.
 */
export async function publishDesign(design: SharedDesign, store: ShareStore, randomByte: () => number, now: Date = new Date()): Promise<string> {
  const hash = contentHash(design);
  const known = await store.slugForContent(hash);
  if (known && (await store.get(known))) return known;
  const verdict = computeShareVerdict(design.problemId, design.graph, now);
  const record: StoredShare = verdict ? { design, verdict } : { design };
  for (let attempt = 0; attempt < SLUG_ATTEMPTS; attempt += 1) {
    const slug = makeShareSlug(randomByte);
    if (await store.create(slug, record)) {
      await store.rememberContent(hash, slug);
      return slug;
    }
  }
  throw new Error('share slug collision');
}

function langOf(headers: ShareRequest['headers']): 'pt-BR' | 'en' {
  const accept = first(headers['accept-language'])?.toLowerCase() ?? '';
  return accept.startsWith('en') ? 'en' : 'pt-BR';
}

async function loadDesign(store: ShareStore, slug: string | undefined): Promise<StoredShare | null> {
  if (!isShareSlug(slug)) return null;
  return store.get(slug);
}

/**
 * O veredito gravado ao publicar; link de antes da AD-135 (sem veredito) calcula na hora, determinístico e sem IA.
 * Não grava de volta: o KV só aceita criar (`nx`), e recalcular sai igual.
 */
function verdictOf(record: StoredShare): ShareVerdict | null {
  return record.verdict ?? computeShareVerdict(record.design.problemId, record.design.graph, new Date());
}

/**
 * `POST /api/share` publica; `GET /api/share?slug=` devolve o desenho (JSON);
 * `?view=page` é o HTML de `/d/<slug>` e `?view=image` a prévia PNG 1200×630 (rewrites do vercel.json).
 */
export async function handleShareRequest(req: ShareRequest, deps: ShareDeps): Promise<ShareHttpResponse> {
  const method = (req.method ?? 'GET').toUpperCase();
  const origin = publicOrigin(req.headers, deps.env);
  const duel = first(req.query.duel);
  if (duel !== undefined) return handleDuelRequest(method, duel, req, deps, origin);
  if (method === 'POST') {
    const parsed = parseSharePublish(req.body);
    if (!parsed.ok) return json(400, { error: 'Invalid request', message: parsed.error });
    try {
      const slug = await publishDesign(parsed.design, deps.store, deps.randomByte ?? defaultRandomByte());
      return json(201, { slug, url: `${origin}${pagePath(slug)}` });
    } catch (err) {
      logRouteError('POST /api/share', err);
      return json(503, { error: 'Service unavailable', message: 'Share store unavailable' });
    }
  }

  const slug = first(req.query.slug);
  const view = first(req.query.view);
  let record: StoredShare | null;
  try {
    record = await loadDesign(deps.store, slug);
  } catch (err) {
    logRouteError('GET /api/share', err);
    return json(503, { error: 'Service unavailable', message: 'Share store unavailable' });
  }

  const design = record?.design ?? null;
  if (view === 'page') {
    if (!design) return { status: 404, kind: 'html', headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: renderNotFoundPage(langOf(req.headers)) };
    return { status: 200, kind: 'html', headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': IMMUTABLE }, body: renderSharePage(design, slug!, origin) };
  }
  if (view === 'image') {
    if (!record || !design) return json(404, { error: 'Not found', message: 'No design with this slug' });
    const png = await renderCardPng(renderCardSvg(layoutShareCard(design, { verdict: verdictOf(record) })), deps.assets());
    return { status: 200, kind: 'png', headers: { 'Content-Type': 'image/png', 'Cache-Control': IMMUTABLE }, body: png };
  }
  if (!record || !design) return json(404, { error: 'Not found', message: 'No design with this slug' });
  const verdict = verdictOf(record);
  return json(200, { slug, design, stats: computeShareStats(design.graph), ...(verdict ? { verdict } : {}), url: `${origin}${pagePath(slug!)}` }, { 'Cache-Control': IMMUTABLE });
}

const NO_STORE = { 'Cache-Control': 'no-store' };

/** Quantas respostas (com a criação) uma mesma rede pode dar num duelo: casa e escritório dividem IP. */
export const DUEL_ANSWERS_PER_IP = 3;

const DUEL_REJECT_MESSAGE: Record<DuelRejectCode, string> = {
  'already-answered': 'This browser already answered this duel',
  'own-duel': 'You created this duel; send the link to someone else',
  copied: "The design is the challenger's own design",
  'network-limit': `This network already sent ${DUEL_ANSWERS_PER_IP} plays to this duel`,
  full: `This duel already has ${DUEL_MAX_RESPONSES} answers`,
};

function duelReject(code: DuelRejectCode): ShareHttpResponse {
  return json(409, { error: 'Duel refused', code, message: DUEL_REJECT_MESSAGE[code] }, NO_STORE);
}

/** Nem o id do navegador nem o IP ficam no KV em claro: HMAC por duelo. */
function duelMark(slug: string, kind: 'p' | 'ip', value: string, env: NodeJS.ProcessEnv | undefined): string {
  const secret = env?.AUTH_SECRET?.trim() || 'sdq-duel';
  return `${kind}:${createHmac('sha256', secret).update(`${slug}:${kind}:${value}`).digest('base64url').slice(0, 22)}`;
}

/**
 * Uma resposta por navegador e por duelo (AD-181), com o IP como reforço para quem limpa o navegador: quem criou marca o
 * próprio navegador como dono e gasta uma das vagas da rede.
 */
async function claimDuelPlay(store: ShareStore, slug: string, role: 'owner' | 'answer', player: string | undefined, ip: string, env: NodeJS.ProcessEnv | undefined): Promise<DuelRejectCode | null> {
  if (player) {
    const had = await store.claimDuel(slug, duelMark(slug, 'p', player, env), role);
    if (had !== null) return had === 'owner' ? 'own-duel' : 'already-answered';
  }
  const ipMark = duelMark(slug, 'ip', ip, env);
  for (let slot = 1; slot <= DUEL_ANSWERS_PER_IP; slot += 1) {
    if ((await store.claimDuel(slug, `${ipMark}:${slot}`, role)) === null) return null;
  }
  return role === 'owner' ? null : 'network-limit';
}

async function createDuel(store: ShareStore, duel: StoredDuel, randomByte: () => number): Promise<string> {
  for (let attempt = 0; attempt < SLUG_ATTEMPTS; attempt += 1) {
    const slug = makeShareSlug(randomByte);
    if (await store.createDuel(slug, duel)) return slug;
  }
  throw new Error('duel slug collision');
}

/**
 * Duelo assíncrono (AD-178/AD-179), na mesma função do link: `POST ?duel=new` cria (o grafo do desafiante fica guardado
 * e só volta para quem responde), `POST ?duel=<slug>` responde, `GET ?duel=<slug>` é o placar sem desenhos e
 * `?view=duel-page` o HTML de `/duelo/<slug>`. A nota é sempre recalculada aqui pelo motor; número do cliente não entra.
 */
async function handleDuelRequest(method: string, duel: string, req: ShareRequest, deps: ShareDeps, origin: string): Promise<ShareHttpResponse> {
  try {
    if (method === 'POST' && duel === 'new') {
      const parsed = parseDuelBody(req.body);
      if (!parsed.ok) return json(400, { error: 'Invalid request', message: parsed.error }, NO_STORE);
      const now = new Date();
      const score = computeDuelScore(parsed.problemId, parsed.graph, now)!;
      const challenger: DuelEntry = { ...score, name: parsed.name, at: now.toISOString() };
      const slug = await createDuel(deps.store, { v: 1, problemId: parsed.problemId, lang: parsed.lang, challenger, graph: parsed.graph }, deps.randomByte ?? defaultRandomByte());
      await claimDuelPlay(deps.store, slug, 'owner', parsed.player, clientIp(req.headers), deps.env);
      return json(201, { slug, url: `${origin}${duelPath(slug)}`, problemId: parsed.problemId, challenger }, NO_STORE);
    }
    if (!isShareSlug(duel)) return json(404, { error: 'Not found', message: 'No duel with this slug' }, NO_STORE);
    const stored = await deps.store.getDuel(duel);
    if (first(req.query.view) === 'duel-page') {
      if (!stored) return { status: 404, kind: 'html', headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: renderNotFoundPage(langOf(req.headers)) };
      return { status: 200, kind: 'html', headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': IMMUTABLE }, body: renderDuelPage(stored, duel, origin) };
    }
    if (first(req.query.view) === 'duel-image') {
      if (!stored) return json(404, { error: 'Not found', message: 'No duel with this slug' }, NO_STORE);
      const png = await renderCardPng(renderCardSvg(layoutDuelCard(stored, duel)), deps.assets());
      return { status: 200, kind: 'png', headers: { 'Content-Type': 'image/png', 'Cache-Control': IMMUTABLE }, body: png };
    }
    if (!stored) return json(404, { error: 'Not found', message: 'No duel with this slug' }, NO_STORE);
    if (method === 'POST') {
      const parsed = parseDuelBody(req.body);
      if (!parsed.ok) return json(400, { error: 'Invalid request', message: parsed.error }, NO_STORE);
      if (parsed.problemId !== stored.problemId) return json(400, { error: 'Invalid request', message: 'duel is for another mission' }, NO_STORE);
      const before = await deps.store.duelResponses(duel);
      if (before.length >= DUEL_MAX_RESPONSES) return duelReject('full');
      if (sameDuelDesign(parsed.graph, stored.graph)) return duelReject('copied');
      const refused = await claimDuelPlay(deps.store, duel, 'answer', parsed.player, clientIp(req.headers), deps.env);
      if (refused) return duelReject(refused);
      const now = new Date();
      const you: DuelEntry = { ...computeDuelScore(stored.problemId, parsed.graph, now)!, name: parsed.name, at: now.toISOString() };
      const count = await deps.store.addDuelResponse(duel, you);
      const ranked = rankDuelEntries([...before, you]);
      return json(
        201,
        {
          slug: duel,
          problemId: stored.problemId,
          challenger: stored.challenger,
          challengerGraph: stored.graph,
          you,
          winner: duelWinner(stored.challenger, you),
          place: ranked.indexOf(you) + 1,
          responses: count,
          board: ranked.slice(0, DUEL_BOARD_TOP),
          url: `${origin}${duelPath(duel)}`,
        },
        NO_STORE,
      );
    }
    const responses = await deps.store.duelResponses(duel);
    return json(
      200,
      { slug: duel, problemId: stored.problemId, lang: stored.lang, challenger: stored.challenger, board: rankDuelEntries(responses).slice(0, DUEL_BOARD_TOP), responses: responses.length, url: `${origin}${duelPath(duel)}` },
      NO_STORE,
    );
  } catch (err) {
    logRouteError(`${method} /api/share (duel)`, err);
    return json(503, { error: 'Service unavailable', message: 'Share store unavailable' }, NO_STORE);
  }
}
