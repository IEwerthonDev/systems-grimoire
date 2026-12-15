import { createHash } from 'node:crypto';
import { createClient } from '@vercel/kv';
import { parseDuelEntry, parseSharePublish, parseShareVerdict, parseStoredDuel, type DuelEntry, type SharedDesign, type ShareVerdict, type StoredDuel } from '@sdq/shared';

/** O que o KV guarda por slug: o desenho e, desde a AD-135, o veredito calculado ao publicar. */
export interface StoredShare {
  design: SharedDesign;
  verdict?: ShareVerdict;
}

/** Desenho e veredito vêm juntos no mesmo objeto do KV; o veredito é conferido à parte (não conta no teto do desenho). */
export function readStoredShare(raw: unknown): StoredShare | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { verdict, ...rest } = raw as Record<string, unknown>;
  const parsed = parseSharePublish(rest);
  if (!parsed.ok) return null;
  const v = verdict === undefined ? null : parseShareVerdict(verdict, parsed.design.graph);
  return v ? { design: parsed.design, verdict: v } : { design: parsed.design };
}

/** Onde os desenhos publicados ficam, sem prazo (link permanente). */
export interface ShareStore {
  get(slug: string): Promise<StoredShare | null>;
  /** Grava só se o slug ainda não existe; false = colisão. */
  create(slug: string, record: StoredShare): Promise<boolean>;
  slugForContent(hash: string): Promise<string | null>;
  rememberContent(hash: string, slug: string): Promise<void>;
  /** Duelo (AD-178): o desafiante grava só se o slug é novo; as respostas entram numa lista à parte. */
  getDuel(slug: string): Promise<StoredDuel | null>;
  createDuel(slug: string, duel: StoredDuel): Promise<boolean>;
  /** Acrescenta a resposta e devolve quantas o duelo tem. */
  addDuelResponse(slug: string, entry: DuelEntry): Promise<number>;
  duelResponses(slug: string): Promise<DuelEntry[]>;
  /**
   * Marca de quem já jogou o duelo (AD-181): grava `value` em `key` só se ainda não existe e devolve null; se já existe,
   * devolve o que estava lá (quem criou ou quem respondeu).
   */
  claimDuel(slug: string, key: string, value: string): Promise<string | null>;
}

/** As marcas de quem jogou vencem em 180 dias (o placar fica; quem volta depois disso pode responder de novo). */
export const DUEL_CLAIM_TTL_SEC = 180 * 24 * 3600;

export const SHARE_KEY = (slug: string): string => `share:d:${slug}`;
export const SHARE_CONTENT_KEY = (hash: string): string => `share:h:${hash}`;
export const DUEL_KEY = (slug: string): string => `share:duel:${slug}`;
export const DUEL_RESPONSES_KEY = (slug: string): string => `share:duel:${slug}:r`;
export const DUEL_CLAIM_KEY = (slug: string, key: string): string => `share:duel:${slug}:c:${key}`;

function readEntries(raw: unknown): DuelEntry[] {
  return Array.isArray(raw) ? raw.map((e) => parseDuelEntry(typeof e === 'string' ? safeJson(e) : e)).filter((e): e is DuelEntry => e !== null) : [];
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Impressão digital do desenho: o mesmo desenho publicado de novo devolve o mesmo slug. */
export function contentHash(design: SharedDesign): string {
  return createHash('sha256').update(JSON.stringify(design)).digest('base64url');
}

/** Formato no KV: o desenho de sempre (links antigos continuam iguais) com `verdict` ao lado. */
function toKvValue(record: StoredShare): Record<string, unknown> {
  return record.verdict ? { ...record.design, verdict: record.verdict } : { ...record.design };
}

export class InMemoryShareStore implements ShareStore {
  /** O que estaria no KV (desenho com o veredito ao lado), para os testes lerem como o KV leria. */
  readonly raw = new Map<string, unknown>();
  readonly contents = new Map<string, string>();

  async get(slug: string): Promise<StoredShare | null> {
    return readStoredShare(this.raw.get(slug));
  }

  async create(slug: string, record: StoredShare): Promise<boolean> {
    if (this.raw.has(slug)) return false;
    this.raw.set(slug, toKvValue(record));
    return true;
  }

  async slugForContent(hash: string): Promise<string | null> {
    return this.contents.get(hash) ?? null;
  }

  async rememberContent(hash: string, slug: string): Promise<void> {
    this.contents.set(hash, slug);
  }

  readonly duels = new Map<string, unknown>();
  readonly responses = new Map<string, unknown[]>();

  async getDuel(slug: string): Promise<StoredDuel | null> {
    return parseStoredDuel(this.duels.get(slug));
  }

  async createDuel(slug: string, duel: StoredDuel): Promise<boolean> {
    if (this.duels.has(slug)) return false;
    this.duels.set(slug, structuredClone(duel));
    return true;
  }

  async addDuelResponse(slug: string, entry: DuelEntry): Promise<number> {
    const list = this.responses.get(slug) ?? [];
    list.push(structuredClone(entry));
    this.responses.set(slug, list);
    return list.length;
  }

  async duelResponses(slug: string): Promise<DuelEntry[]> {
    return readEntries(this.responses.get(slug) ?? []);
  }

  readonly claims = new Map<string, string>();

  async claimDuel(slug: string, key: string, value: string): Promise<string | null> {
    const k = DUEL_CLAIM_KEY(slug, key);
    const had = this.claims.get(k);
    if (had !== undefined) return had;
    this.claims.set(k, value);
    return null;
  }
}

/** Os comandos do KV que o compartilhamento usa (1 comando do Upstash cada). */
export interface ShareKvClient {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, opts?: { nx?: boolean; ex?: number }): Promise<unknown>;
  rpush(key: string, ...values: unknown[]): Promise<number>;
  lrange<T>(key: string, start: number, stop: number): Promise<T[]>;
}

export class KvShareStore implements ShareStore {
  constructor(private readonly kv: ShareKvClient) {}

  async get(slug: string): Promise<StoredShare | null> {
    return readStoredShare(await this.kv.get<unknown>(SHARE_KEY(slug)));
  }

  async create(slug: string, record: StoredShare): Promise<boolean> {
    const set = await this.kv.set(SHARE_KEY(slug), toKvValue(record), { nx: true });
    return set != null;
  }

  async slugForContent(hash: string): Promise<string | null> {
    const slug = await this.kv.get<unknown>(SHARE_CONTENT_KEY(hash));
    return typeof slug === 'string' ? slug : null;
  }

  async rememberContent(hash: string, slug: string): Promise<void> {
    await this.kv.set(SHARE_CONTENT_KEY(hash), slug);
  }

  async getDuel(slug: string): Promise<StoredDuel | null> {
    return parseStoredDuel(await this.kv.get<unknown>(DUEL_KEY(slug)));
  }

  async createDuel(slug: string, duel: StoredDuel): Promise<boolean> {
    return (await this.kv.set(DUEL_KEY(slug), duel, { nx: true })) != null;
  }

  async addDuelResponse(slug: string, entry: DuelEntry): Promise<number> {
    return this.kv.rpush(DUEL_RESPONSES_KEY(slug), entry);
  }

  async duelResponses(slug: string): Promise<DuelEntry[]> {
    return readEntries(await this.kv.lrange<unknown>(DUEL_RESPONSES_KEY(slug), 0, -1));
  }

  async claimDuel(slug: string, key: string, value: string): Promise<string | null> {
    const k = DUEL_CLAIM_KEY(slug, key);
    if ((await this.kv.set(k, value, { nx: true, ex: DUEL_CLAIM_TTL_SEC })) != null) return null;
    const had = await this.kv.get<unknown>(k);
    return typeof had === 'string' ? had : 'answer';
  }
}

export function createKvShareStore(env: NodeJS.ProcessEnv = process.env): KvShareStore {
  const url = env.KV_REST_API_URL?.trim();
  const token = env.KV_REST_API_TOKEN?.trim();
  if (!url || !token) throw new Error('Vercel KV is not configured: set KV_REST_API_URL and KV_REST_API_TOKEN');
  return new KvShareStore(createClient({ url, token }) as unknown as ShareKvClient);
}
