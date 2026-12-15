import { describe, expect, it } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { DUEL_MAX_RESPONSES, MISSION_FIXTURES, SANDBOX_PROBLEM_ID } from '@sdq/shared';
import { createRateLimiter } from '../platform/rate-limit';
import { InMemoryShareStore, KvShareStore, type ShareKvClient } from '../share/store';
import { layoutDuelCard } from '../share/card-duel';
import { renderCardSvg } from '../share/card-svg';
import { createShareRoute } from './api-share';

interface FakeRes {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}

type Route = ReturnType<typeof createShareRoute>;

function call(route: Route, req: { method: string; body?: unknown; query?: Record<string, string>; ip?: string }): Promise<FakeRes> {
  const out: FakeRes = { statusCode: 200, headers: {}, body: undefined };
  const res = {
    setHeader(k: string, v: string) {
      out.headers[k.toLowerCase()] = String(v);
      return res;
    },
    status(code: number) {
      out.statusCode = code;
      return res;
    },
    json(body: unknown) {
      out.body = body;
      return res;
    },
    send(body: unknown) {
      out.body = body;
      return res;
    },
    headersSent: false,
  } as unknown as VercelResponse;
  const { ip = '10.0.0.9', ...rest } = req;
  const headers = { host: 'systems-grimoire.vercel.app', 'x-real-ip': ip };
  return route({ query: {}, ...rest, headers } as unknown as VercelRequest, res).then(() => out);
}

const great = MISSION_FIXTURES['url-shortener/great']!;
const bad = MISSION_FIXTURES['url-shortener/bad']!;

function setup() {
  const store = new InMemoryShareStore();
  let n = 0;
  let now = 0;
  const route = createShareRoute({ env: {}, store, limiter: createRateLimiter({ kv: null, now: () => (now += 61_000) }), randomByte: () => (n++ * 11) % 248 });
  return { route, store };
}

type Created = { slug: string; url: string; challenger: { score: number; name: string } };
type Answered = { winner: string; you: { score: number }; challenger: { score: number }; challengerGraph: { nodes: unknown[] }; place: number; responses: number; board: Array<{ name: string }> };

describe('duelo assíncrono (AD-178, AD-179)', () => {
  it('cria o duelo com a nota recalculada no servidor, ignorando o número que o cliente mandou', async () => {
    const { route, store } = setup();
    const res = await call(route, { method: 'POST', query: { duel: 'new' }, body: { v: 1, problemId: 'url-shortener', graph: bad, name: 'Ana', score: 100, costUsd: 1 } });
    expect(res.statusCode).toBe(201);
    const body = res.body as Created;
    expect(body.url).toBe(`https://systems-grimoire.vercel.app/duelo/${body.slug}`);
    expect(body.challenger.score).toBeLessThan(50);
    expect(body.challenger.name).toBe('Ana');
    expect((await store.getDuel(body.slug))?.graph.nodes).toHaveLength(bad.nodes.length);
  });

  it('o placar público não mostra o desenho do desafiante; quem responde vê os dois e o vencedor', async () => {
    const { route } = setup();
    const { slug } = (await call(route, { method: 'POST', query: { duel: 'new' }, body: { v: 1, problemId: 'url-shortener', graph: bad, name: 'Ana' } })).body as Created;
    const board = await call(route, { method: 'GET', query: { duel: slug } });
    expect(board.statusCode).toBe(200);
    expect(board.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(board.body)).not.toContain('"nodes"');
    const answer = await call(route, { method: 'POST', query: { duel: slug }, body: { v: 1, problemId: 'url-shortener', graph: great, name: 'Bia' } });
    expect(answer.statusCode).toBe(201);
    const a = answer.body as Answered;
    expect(a.winner).toBe('rival');
    expect(a.you.score).toBe(100);
    expect(a.challengerGraph.nodes).toHaveLength(bad.nodes.length);
    expect(a.place).toBe(1);
    const after = (await call(route, { method: 'GET', query: { duel: slug } })).body as { responses: number; board: Array<{ name: string }> };
    expect(after.responses).toBe(1);
    expect(after.board[0]!.name).toBe('Bia');
  });

  it('Laboratório não tem duelo; resposta para outra missão, slug inexistente e duelo cheio são recusados', async () => {
    const { route, store } = setup();
    expect((await call(route, { method: 'POST', query: { duel: 'new' }, body: { v: 1, problemId: SANDBOX_PROBLEM_ID, graph: bad } })).statusCode).toBe(400);
    const { slug } = (await call(route, { method: 'POST', query: { duel: 'new' }, body: { v: 1, problemId: 'url-shortener', graph: bad } })).body as Created;
    expect((await call(route, { method: 'POST', query: { duel: slug }, body: { v: 1, problemId: 'rate-limiter', graph: bad } })).statusCode).toBe(400);
    expect((await call(route, { method: 'GET', query: { duel: 'zzzzzzzz' } })).statusCode).toBe(404);
    expect((await call(route, { method: 'GET', query: { duel: '../x' } })).statusCode).toBe(404);
    const entry = (await store.getDuel(slug))!.challenger;
    for (let i = 0; i < DUEL_MAX_RESPONSES; i += 1) await store.addDuelResponse(slug, entry);
    expect((await call(route, { method: 'POST', query: { duel: slug }, body: { v: 1, problemId: 'url-shortener', graph: great } })).statusCode).toBe(409);
  });

  it('a página /duelo/<slug> tem a prévia com a nota do desafiante, sem as runas, e abre o app no duelo', async () => {
    const { route } = setup();
    const { slug } = (await call(route, { method: 'POST', query: { duel: 'new' }, body: { v: 1, problemId: 'url-shortener', graph: great, name: 'Ana <b>', lang: 'en' } })).body as Created;
    const page = await call(route, { method: 'GET', query: { duel: slug, view: 'duel-page' } });
    expect(page.statusCode).toBe(200);
    const html = String(page.body);
    expect(html).toContain('<meta property="og:title" content="Duel: ');
    expect(html).toContain('Ana &lt;b&gt; scored 100/100');
    expect(html).toContain(`<meta property="og:image" content="https://systems-grimoire.vercel.app/duelo/${slug}/og-v1.png">`);
    expect(html).toContain('<meta property="og:image:width" content="1200">');
    expect(html).toContain(`<meta name="sg-open" content="/play?duel=${slug}">`);
    expect(html).not.toContain('og-v3');
    expect((await call(route, { method: 'GET', query: { duel: 'AAAAAAAA', view: 'duel-page' } })).statusCode).toBe(404);
  });

  it('no KV, o desafiante grava com NX e as respostas numa lista à parte', async () => {
    const data = new Map<string, unknown>();
    const kv: ShareKvClient = {
      async get<T>(key: string) {
        return (data.get(key) ?? null) as T | null;
      },
      async set(key, value, opts) {
        if (opts?.nx && data.has(key)) return null;
        data.set(key, JSON.parse(JSON.stringify(value)));
        return 'OK';
      },
      async rpush(key, ...values) {
        const list = (data.get(key) as unknown[] | undefined) ?? [];
        list.push(...values.map((v) => JSON.stringify(v)));
        data.set(key, list);
        return list.length;
      },
      async lrange<T>(key: string) {
        return ((data.get(key) as T[] | undefined) ?? []) as T[];
      },
    };
    const store = new KvShareStore(kv);
    const route = createShareRoute({ env: {}, store, limiter: createRateLimiter({ kv: null }), randomByte: () => 7 });
    const { slug } = (await call(route, { method: 'POST', query: { duel: 'new' }, body: { v: 1, problemId: 'url-shortener', graph: bad } })).body as Created;
    expect(data.has(`share:duel:${slug}`)).toBe(true);
    await call(route, { method: 'POST', query: { duel: slug }, body: { v: 1, problemId: 'url-shortener', graph: great } });
    expect((data.get(`share:duel:${slug}:r`) as unknown[]).length).toBe(1);
    expect((await store.duelResponses(slug))[0]!.score).toBe(100);
  });

  describe('uma resposta por jogador e nada de copiar o desafiante (AD-181)', () => {
    const ok = MISSION_FIXTURES['url-shortener/ok']!;
    const player = (n: number): string => `player-${String(n).padStart(12, '0')}`;
    const send = (route: Route, slug: string, graph: unknown, extra: { player?: string; ip?: string } = {}) =>
      call(route, { method: 'POST', query: { duel: slug }, ip: extra.ip, body: { v: 1, problemId: 'url-shortener', graph, ...(extra.player ? { player: extra.player } : {}) } });

    async function duelOf(route: Route): Promise<string> {
      const res = await call(route, { method: 'POST', query: { duel: 'new' }, ip: '1.1.1.1', body: { v: 1, problemId: 'url-shortener', graph: great, player: player(0) } });
      return (res.body as Created).slug;
    }

    it('o mesmo navegador responde uma vez só, mesmo trocando de rede', async () => {
      const { route } = setup();
      const slug = await duelOf(route);
      expect((await send(route, slug, ok, { player: player(1), ip: '2.2.2.2' })).statusCode).toBe(201);
      const again = await send(route, slug, bad, { player: player(1), ip: '3.3.3.3' });
      expect(again.statusCode).toBe(409);
      expect(again.body).toMatchObject({ code: 'already-answered' });
      expect(((await call(route, { method: 'GET', query: { duel: slug } })).body as { responses: number }).responses).toBe(1);
    });

    it('quem criou não responde o próprio duelo', async () => {
      const { route } = setup();
      const slug = await duelOf(route);
      const res = await send(route, slug, ok, { player: player(0), ip: '9.9.9.9' });
      expect(res.statusCode).toBe(409);
      expect(res.body).toMatchObject({ code: 'own-duel' });
    });

    it('a mesma rede responde no máximo 3 vezes contando a criação, mesmo limpando o navegador', async () => {
      const { route } = setup();
      const slug = await duelOf(route);
      expect((await send(route, slug, ok, { player: player(1), ip: '1.1.1.1' })).statusCode).toBe(201);
      expect((await send(route, slug, bad, { ip: '1.1.1.1' })).statusCode).toBe(201);
      const fourth = await send(route, slug, ok, { player: player(3), ip: '1.1.1.1' });
      expect(fourth.statusCode).toBe(409);
      expect(fourth.body).toMatchObject({ code: 'network-limit' });
      expect((await send(route, slug, ok, { player: player(4), ip: '4.4.4.4' })).statusCode).toBe(201);
    });

    it('o desenho do desafiante, com outros ids, rótulos e posições, é recusado; não gasta a vez de quem tentou', async () => {
      const { route } = setup();
      const slug = await duelOf(route);
      const renamed = new Map(great.nodes.map((n, i) => [n.id, `copia-${i}`]));
      const copy = {
        ...great,
        nodes: [...great.nodes].reverse().map((n) => ({ ...n, id: renamed.get(n.id)!, label: `${n.label} (meu)`, position: { x: n.position.x + 300, y: n.position.y * 2 } })),
        edges: great.edges.map((e, i) => ({ ...e, id: `seta-${i}`, from: renamed.get(e.from)!, to: renamed.get(e.to)! })),
      };
      const res = await send(route, slug, copy, { player: player(5), ip: '5.5.5.5' });
      expect(res.statusCode).toBe(409);
      expect(res.body).toMatchObject({ code: 'copied' });
      expect((await send(route, slug, ok, { player: player(5), ip: '5.5.5.5' })).statusCode).toBe(201);
    });

    it('no KV as marcas são HMAC (sem IP nem id em claro) e vencem com prazo', async () => {
      const data = new Map<string, unknown>();
      const ttl = new Map<string, number | undefined>();
      const kv: ShareKvClient = {
        async get<T>(key: string) {
          return (data.get(key) ?? null) as T | null;
        },
        async set(key, value, opts) {
          if (opts?.nx && data.has(key)) return null;
          data.set(key, JSON.parse(JSON.stringify(value)));
          ttl.set(key, opts?.ex);
          return 'OK';
        },
        async rpush(key, ...values) {
          const list = (data.get(key) as unknown[] | undefined) ?? [];
          list.push(...values.map((v) => JSON.stringify(v)));
          data.set(key, list);
          return list.length;
        },
        async lrange<T>(key: string) {
          return ((data.get(key) as T[] | undefined) ?? []) as T[];
        },
      };
      const route = createShareRoute({ env: { AUTH_SECRET: 's' }, store: new KvShareStore(kv), limiter: createRateLimiter({ kv: null }), randomByte: () => 7 });
      const slug = await duelOf(route);
      expect((await send(route, slug, ok, { player: player(1), ip: '2.2.2.2' })).statusCode).toBe(201);
      expect((await send(route, slug, ok, { player: player(1), ip: '2.2.2.3' })).body).toMatchObject({ code: 'already-answered' });
      const marks = [...data.keys()].filter((k) => k.startsWith(`share:duel:${slug}:c:`));
      expect(marks.length).toBeGreaterThanOrEqual(4);
      expect(marks.join()).not.toMatch(/2\.2\.2\.2|player-/);
      for (const k of marks) expect(ttl.get(k)).toBeGreaterThan(30 * 24 * 3600);
    });
  });

  describe('prévia PNG do duelo (AD-182)', () => {
    it('a rota devolve um PNG 1200×630 com cache longo; duelo que não existe é 404', async () => {
      const { route } = setup();
      const { slug } = (await call(route, { method: 'POST', query: { duel: 'new' }, body: { v: 1, problemId: 'url-shortener', graph: great, name: 'Ana' } })).body as Created;
      const img = await call(route, { method: 'GET', query: { duel: slug, view: 'duel-image' } });
      expect(img.statusCode).toBe(200);
      expect(img.headers['content-type']).toBe('image/png');
      expect(img.headers['cache-control']).toContain('immutable');
      const png = img.body as Buffer;
      expect([...png.subarray(1, 4)].map((b) => String.fromCharCode(b)).join('')).toBe('PNG');
      expect(png.readUInt32BE(16)).toBe(1200);
      expect(png.readUInt32BE(20)).toBe(630);
      expect((await call(route, { method: 'GET', query: { duel: 'AAAAAAAA', view: 'duel-image' } })).statusCode).toBe(404);
    });

    it('mostra missão, nota a bater e apelido, sem nenhuma runa, seta ou rótulo do desenho do desafiante (PT e EN)', async () => {
      const { route, store } = setup();
      const { slug } = (await call(route, { method: 'POST', query: { duel: 'new' }, body: { v: 1, problemId: 'url-shortener', graph: great, name: 'Ana' } })).body as Created;
      const stored = (await store.getDuel(slug))!;
      const pt = layoutDuelCard(stored, slug);
      const words = pt.texts.map((t) => t.text);
      expect(words).toContain('Duelo');
      expect(words).toContain('Nota a bater');
      expect(words).toContain(String(stored.challenger.score));
      expect(words.some((w) => w.startsWith('Ana · 3/3 estrelas'))).toBe(true);
      expect(words.some((w) => /Encurtador/.test(w))).toBe(true);
      expect(pt.glyphs).toHaveLength(0);
      expect(pt.links).toHaveLength(0);
      const svg = renderCardSvg(pt);
      expect(svg).not.toMatch(/rune-/);
      for (const n of great.nodes) if (n.label.length > 3) expect(svg).not.toContain(n.label);
      const en = layoutDuelCard({ ...stored, lang: 'en' }, slug).texts.map((t) => t.text);
      expect(en).toContain('Score to beat');
      expect(en).toContain('Can you design it better?');
      for (const t of pt.texts) {
        expect(t.size).toBeGreaterThanOrEqual(30);
        expect(t.x - (t.anchor === 'middle' ? t.width / 2 : t.anchor === 'end' ? t.width : 0)).toBeGreaterThanOrEqual(16);
      }
    });
  });
});
