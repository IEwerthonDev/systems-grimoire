import { describe, expect, it } from 'vitest';
import { buildApp } from '../main';

describe('local /api/share mirror', () => {
  it('publishes, serves /d/<slug> with the metas and renders the preview from disk assets', async () => {
    const app = await buildApp({ env: {} });
    const body = {
      v: 1,
      problemId: 'url-shortener',
      graph: { nodes: [{ id: 'a', type: 'app_server', label: 'API', position: { x: 0, y: 0 } }], edges: [] },
    };
    const pub = await app.inject({ method: 'POST', url: '/api/share', payload: body, headers: { host: 'localhost:3000' } });
    expect(pub.statusCode).toBe(201);
    const { slug, url } = pub.json() as { slug: string; url: string };
    expect(url).toBe(`http://localhost:3000/d/${slug}`);
    const page = await app.inject({ method: 'GET', url: `/d/${slug}`, headers: { host: 'localhost:3000' } });
    expect(page.body).toContain(`<meta property="og:image" content="http://localhost:3000/d/${slug}/og-v3.png">`);
    /* a URL versionada das metas e a antiga (links já colados) servem a mesma prévia */
    const img = await app.inject({ method: 'GET', url: `/d/${slug}/og-v3.png` });
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.rawPayload.subarray(1, 4).toString()).toBe('PNG');
    const old = await app.inject({ method: 'GET', url: `/d/${slug}/og.png` });
    expect(Buffer.compare(old.rawPayload, img.rawPayload)).toBe(0);
    expect((await app.inject({ method: 'GET', url: '/api/share?slug=zzzzzzzz' })).statusCode).toBe(404);
    await app.close();
  });
});
