import { describe, expect, it } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createRateLimiter } from '../platform/rate-limit';
import { SHARE_PUBLISHES_PER_DAY } from '../platform/policies';
import { InMemoryShareStore, KvShareStore, type ShareKvClient } from '../share/store';
import { computeShareVerdict, parseSharePublish, SANDBOX_PROBLEM_ID, SHARE_PUBLISH_MAX_BYTES } from '@sdq/shared';
import { CARD_ASSETS } from '../share/card-assets';
import { layoutShareCard } from '../share/card-layout';
import { renderCardPng } from '../share/card-png';
import { renderCardSvg } from '../share/card-svg';
import { createShareRoute } from './api-share';

interface FakeRes {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}

type Route = ReturnType<typeof createShareRoute>;

function call(route: Route, req: { method: string; headers?: Record<string, string>; body?: unknown; query?: Record<string, string> }): Promise<FakeRes> {
  const out: FakeRes = { statusCode: 200, headers: {}, body: undefined };
  let sent = false;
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
      sent = true;
      return res;
    },
    send(body: unknown) {
      out.body = body;
      sent = true;
      return res;
    },
    get headersSent() {
      return sent;
    },
  } as unknown as VercelResponse;
  const headers = { host: 'systems-grimoire.vercel.app', 'x-real-ip': '10.0.0.1', ...req.headers };
  return route({ query: {}, ...req, headers } as unknown as VercelRequest, res).then(() => out);
}

const design = {
  v: 1,
  problemId: 'url-shortener',
  title: 'Meu <encurtador>',
  graph: {
    nodes: [
      { id: 'c', type: 'client_web', label: 'Usuários', position: { x: 0, y: 0 } },
      { id: 'a', type: 'app_server', label: 'API', position: { x: 300, y: 0 } },
    ],
    edges: [{ id: 'e1', from: 'c', to: 'a', direction: 'forward' }],
  },
};

function setup() {
  const store = new InMemoryShareStore();
  let n = 0;
  const route = createShareRoute({ env: {}, store, limiter: createRateLimiter({ kv: null }), randomByte: () => (n++ * 7) % 248 });
  return { route, store };
}

describe('api/share', () => {
  it('publishes, returns the short link and gives the same slug for the same drawing', async () => {
    const { route, store } = setup();
    const first = await call(route, { method: 'POST', body: design });
    expect(first.statusCode).toBe(201);
    const { slug, url } = first.body as { slug: string; url: string };
    expect(slug).toMatch(/^[0-9A-Za-z]{8}$/);
    expect(url).toBe(`https://systems-grimoire.vercel.app/d/${slug}`);
    expect((await store.get(slug))?.design.title).toBe('Meu <encurtador>');
    const again = await call(route, { method: 'POST', body: design });
    expect((again.body as { slug: string }).slug).toBe(slug);
    expect(store.raw.size).toBe(1);
  });

  it('refuses an invalid drawing with 400 and an oversized body with 413', async () => {
    const { route } = setup();
    expect((await call(route, { method: 'POST', body: { ...design, problemId: 'nope' } })).statusCode).toBe(400);
    expect((await call(route, { method: 'POST', body: design, headers: { 'content-length': String(70 * 1024) } })).statusCode).toBe(413);
  });

  it(`allows ${SHARE_PUBLISHES_PER_DAY} publishes per IP and day`, async () => {
    const store = new InMemoryShareStore();
    let now = 0;
    const route = createShareRoute({ env: {}, store, limiter: createRateLimiter({ kv: null, now: () => now }) });
    const statuses: number[] = [];
    for (let i = 0; i < SHARE_PUBLISHES_PER_DAY + 1; i += 1) {
      now += 61_000;
      statuses.push((await call(route, { method: 'POST', body: { ...design, title: `v${i}` } })).statusCode);
    }
    expect(statuses.slice(0, SHARE_PUBLISHES_PER_DAY).every((s) => s === 201)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
    expect((await call(route, { method: 'POST', body: design, headers: { 'x-real-ip': '10.0.0.2' } })).statusCode).toBe(201);
  });

  it('serves the design as JSON with long cache and 404 for unknown slugs', async () => {
    const { route } = setup();
    const { slug } = (await call(route, { method: 'POST', body: design })).body as { slug: string };
    const got = await call(route, { method: 'GET', query: { slug } });
    expect(got.statusCode).toBe(200);
    expect(got.headers['cache-control']).toContain('immutable');
    const body = got.body as { design: { problemId: string }; stats: { nodes: number } };
    expect(body.design.problemId).toBe('url-shortener');
    expect(body.stats.nodes).toBe(2);
    const missing = await call(route, { method: 'GET', query: { slug: 'zzzzzzzz' } });
    expect(missing.statusCode).toBe(404);
    expect(missing.headers['cache-control']).toBe('no-store');
    expect((await call(route, { method: 'GET', query: { slug: '../../x' } })).statusCode).toBe(404);
  });

  it('round-trips the canvas notes (AD-126): POST validates them, GET gives them back in order', async () => {
    const { route } = setup();
    const notes = [
      { id: 'n1', anchor: { kind: 'free' }, text: '**Aviso** primeiro' },
      { id: 'n2', anchor: { kind: 'node', id: 'a', dx: 10, dy: -40 }, text: '- item [doc](https://example.com)' },
      { id: 'n3', anchor: { kind: 'edge', id: 'e1' }, text: 'na conexão' },
    ];
    const posted = await call(route, { method: 'POST', body: { ...design, notes } });
    expect(posted.statusCode).toBe(201);
    const { slug } = posted.body as { slug: string };
    const got = await call(route, { method: 'GET', query: { slug } });
    expect((got.body as { design: { notes: unknown } }).design.notes).toEqual(notes);
    const bad = await call(route, { method: 'POST', body: { ...design, notes: { not: 'a list' } } });
    expect(bad.statusCode).toBe(400);
    const tooMany = await call(route, { method: 'POST', body: { ...design, notes: Array.from({ length: 41 }, (_, i) => ({ text: `n${i}` })) } });
    expect(tooMany.statusCode).toBe(400);
  });

  it('serves /d/<slug> as HTML with the Open Graph and Twitter metas and a friendly 404', async () => {
    const { route } = setup();
    const { slug } = (await call(route, { method: 'POST', body: design })).body as { slug: string };
    const page = await call(route, { method: 'GET', query: { slug, view: 'page' } });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    const html = String(page.body);
    const meta = (key: string) => new RegExp(`<meta (?:property|name)="${key.replace(/:/g, ':')}" content="([^"]*)">`).exec(html)?.[1];
    expect(html).toContain('<title>Meu &lt;encurtador&gt; · Systems Grimoire</title>');
    expect(meta('og:title')).toBe('Meu &lt;encurtador&gt; · Systems Grimoire');
    expect(meta('og:description')).toContain('2 peças · 1 conexão');
    // URL versionada (AD-143): arte nova, URL nova, para o X e a CDN buscarem de novo
    expect(meta('og:image')).toBe(`https://systems-grimoire.vercel.app/d/${slug}/og-v3.png`);
    expect(meta('og:image:width')).toBe('1200');
    expect(meta('og:image:height')).toBe('630');
    expect(meta('og:url')).toBe(`https://systems-grimoire.vercel.app/d/${slug}`);
    expect(meta('og:type')).toBe('website');
    expect(meta('twitter:card')).toBe('summary_large_image');
    expect(meta('twitter:image')).toBe(meta('og:image'));
    expect(meta('twitter:title')).toBe(meta('og:title'));
    expect(meta('twitter:description')).toBe(meta('og:description'));
    expect(meta('sg-open')).toBe(`/play?d=${slug}`);
    expect(html).toContain('<script src="/share-open.js"></script>');
    expect(html).not.toMatch(/<script>(?!<\/script>)/);
    const missing = await call(route, { method: 'GET', query: { slug: 'zzzzzzzz', view: 'page' }, headers: { 'accept-language': 'en-US' } });
    expect(missing.statusCode).toBe(404);
    expect(String(missing.body)).toContain('Design not found');
  });

  it('serves the 1200×630 PNG preview with an immutable cache', async () => {
    const { route } = setup();
    const { slug } = (await call(route, { method: 'POST', body: design })).body as { slug: string };
    const img = await call(route, { method: 'GET', query: { slug, view: 'image' } });
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['cache-control']).toContain('immutable');
    const png = img.body as Buffer;
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });

  it('a prévia desenha o veredito gravado no link (AD-135), não um calculado na hora', async () => {
    const { route, store } = setup();
    const { slug } = (await call(route, { method: 'POST', body: design })).body as { slug: string };
    const record = (await store.get(slug))!;
    const expected = await renderCardPng(renderCardSvg(layoutShareCard(record.design, { verdict: record.verdict })), CARD_ASSETS);
    const withoutVerdict = await renderCardPng(renderCardSvg(layoutShareCard(record.design)), CARD_ASSETS);
    const img = (await call(route, { method: 'GET', query: { slug, view: 'image' } })).body as Buffer;
    expect(Buffer.compare(img, Buffer.from(expected))).toBe(0);
    expect(Buffer.compare(img, Buffer.from(withoutVerdict))).not.toBe(0);
  });

  it('without KV answers 503, not a crash', async () => {
    const route = createShareRoute({ env: {}, limiter: createRateLimiter({ kv: null }) });
    expect((await call(route, { method: 'GET', query: { slug: 'abcdefgh' } })).statusCode).toBe(503);
  });
});

describe('KvShareStore', () => {
  it('writes with NX and no TTL, and ignores garbage read back', async () => {
    const data = new Map<string, unknown>();
    const calls: Array<{ key: string; opts?: unknown }> = [];
    const kv: ShareKvClient = {
      async get<T>(key: string) {
        return (data.get(key) ?? null) as T | null;
      },
      async set(key, value, opts) {
        calls.push({ key, opts });
        if (opts?.nx && data.has(key)) return null;
        data.set(key, value);
        return 'OK';
      },
      async rpush(key, ...values) {
        const list = (data.get(key) as unknown[] | undefined) ?? [];
        list.push(...values);
        data.set(key, list);
        return list.length;
      },
      async lrange<T>(key: string) {
        return ((data.get(key) as T[] | undefined) ?? []) as T[];
      },
    };
    const store = new KvShareStore(kv);
    const d = { v: 1 as const, problemId: 'url-shortener', graph: { nodes: [], edges: [] } };
    expect(await store.create('abcdefgh', { design: d })).toBe(true);
    expect(await store.create('abcdefgh', { design: d })).toBe(false);
    expect(calls[0]).toEqual({ key: 'share:d:abcdefgh', opts: { nx: true } });
    expect(await store.get('abcdefgh')).toEqual({ design: parseSharePublish(d).ok && (parseSharePublish(d) as { design: unknown }).design });
    data.set('share:d:broken00', { v: 1, problemId: 'url-shortener', graph: 'x' });
    expect(await store.get('broken00')).toBeNull();
  });
});

describe('veredito do link (AD-135)', () => {
  type Got = { verdict?: Record<string, unknown> & { findings: Array<{ code: string; severity: string; nodeIds: string[] }> } };
  const strip = (v: Record<string, unknown> | undefined) => {
    const { at: _at, ...rest } = v ?? {};
    return rest;
  };

  it('missão: o servidor grava nota, selo, status e os 3 achados mais graves junto do desenho', async () => {
    const { route, store } = setup();
    const { slug } = (await call(route, { method: 'POST', body: design })).body as { slug: string };
    const stored = await store.get(slug);
    expect(stored?.verdict?.kind).toBe('mission');
    expect(stored?.verdict?.judgeVersion).toBe(2);
    expect(Date.parse(stored!.verdict!.at)).not.toBeNaN();
    const got = (await call(route, { method: 'GET', query: { slug } })).body as Got;
    const v = got.verdict!;
    expect(v).toEqual(stored!.verdict);
    expect(typeof v.score).toBe('number');
    expect(['PASS', 'PARTIAL', 'FAIL']).toContain(v.status);
    expect(typeof v.seal).toBe('boolean');
    /* só API sem banco: não passa e tem bloqueador */
    expect(v.status).toBe('FAIL');
    expect(v.seal).toBe(false);
    expect(v.findings.length).toBeGreaterThan(0);
    expect(v.findings.length).toBeLessThanOrEqual(3);
    const rank = v.findings.map((f) => (f.severity === 'blocker' ? 0 : 1));
    expect(rank).toEqual([...rank].sort());
    for (const f of v.findings) for (const id of f.nodeIds) expect(['c', 'a']).toContain(id);
    expect(strip(v)).toEqual(strip(computeShareVerdict(design.problemId, design.graph as never, new Date()) as never));
  });

  it('o cliente nunca manda nota: veredito, nota e selo no corpo do POST são ignorados', async () => {
    const { route, store } = setup();
    const forged = { ...design, score: 100, seal: true, status: 'PASS', verdict: { judgeVersion: 2, kind: 'mission', score: 100, seal: true, status: 'PASS', blockers: 0, majors: 0, findings: [], at: '2026-01-01T00:00:00.000Z' } };
    const { slug } = (await call(route, { method: 'POST', body: forged })).body as { slug: string };
    const stored = await store.get(slug);
    expect(stored?.verdict?.score).not.toBe(100);
    expect(stored?.verdict?.status).toBe('FAIL');
    expect(stored?.verdict?.at).not.toBe('2026-01-01T00:00:00.000Z');
    expect(JSON.stringify(stored?.design)).not.toContain('"score"');
    /* o mesmo desenho sem os campos forjados é o mesmo link: o veredito não entra na impressão digital */
    expect(((await call(route, { method: 'POST', body: design })).body as { slug: string }).slug).toBe(slug);
  });

  it('Laboratório: sem nota, selo nem status; só a contagem do diagnóstico', async () => {
    const { route } = setup();
    const lab = { ...design, problemId: SANDBOX_PROBLEM_ID, graph: { ...design.graph, nodes: [...design.graph.nodes, { id: 'db', type: 'sql_db', label: 'Banco', position: { x: 600, y: 0 } }] } };
    const { slug } = (await call(route, { method: 'POST', body: lab })).body as { slug: string };
    const v = ((await call(route, { method: 'GET', query: { slug } })).body as Got).verdict!;
    expect(v.kind).toBe('lab');
    expect(v).not.toHaveProperty('score');
    expect(v).not.toHaveProperty('seal');
    expect(v).not.toHaveProperty('status');
    expect(Number.isInteger(v.blockers) && Number.isInteger(v.majors)).toBe(true);
    /* banco que nenhum cliente alcança: NO_SINK é grave, UNREACHABLE é aviso, e o achado aponta o banco */
    expect(v.blockers).toBeGreaterThan(0);
    expect(v.majors).toBeGreaterThan(0);
    expect(v.findings[0]!.severity).toBe('blocker');
    expect(v.findings.flatMap((f) => f.nodeIds)).toContain('db');
  });

  it('link publicado antes (sem veredito no KV): o GET calcula na hora e não regrava', async () => {
    const { route, store } = setup();
    store.raw.set('OLDlink1', { v: 1, problemId: SANDBOX_PROBLEM_ID, graph: design.graph });
    const got = (await call(route, { method: 'GET', query: { slug: 'OLDlink1' } })).body as Got;
    expect(got.verdict?.kind).toBe('lab');
    expect(strip(got.verdict)).toEqual(strip(computeShareVerdict(SANDBOX_PROBLEM_ID, design.graph as never, new Date()) as never));
    expect(store.raw.get('OLDlink1')).not.toHaveProperty('verdict');
  });

  it('veredito estragado no KV não derruba o link, e não conta no teto de 64 KB do desenho', async () => {
    const { route, store } = setup();
    store.raw.set('BADverd1', { v: 1, problemId: 'url-shortener', graph: design.graph, verdict: { kind: 'mission', score: 'x' } });
    const got = await call(route, { method: 'GET', query: { slug: 'BADverd1' } });
    expect(got.statusCode).toBe(200);
    expect((got.body as Got).verdict?.kind).toBe('mission');
    const title = 'x'.repeat(10);
    const big = { v: 1, problemId: SANDBOX_PROBLEM_ID, title, graph: design.graph, notes: [{ id: 'n', anchor: { kind: 'free' }, text: 'y'.repeat(1) }] };
    const pad = SHARE_PUBLISH_MAX_BYTES - JSON.stringify(big).length - 40;
    const nodes = [...design.graph.nodes, { id: 'p', type: 'app_server', label: 'z'.repeat(Math.min(200, pad)), position: { x: 1, y: 1 } }];
    store.raw.set('BIGone01', { ...big, graph: { ...design.graph, nodes }, verdict: computeShareVerdict(SANDBOX_PROBLEM_ID, design.graph as never, new Date()) });
    expect((await call(route, { method: 'GET', query: { slug: 'BIGone01' } })).statusCode).toBe(200);
  });
});
