import { describe, expect, it, vi } from 'vitest';
import { MISSION_FIXTURES } from '@sdq/shared';
import { answerDuel, createDuel, duelPlayerId, fetchDuel, readDuelSlug } from './duel-api';

const entry = { name: 'Ana', at: '2026-12-14T00:00:00Z', score: 80, status: 'PASS', seal: true, stars: 2, starsTotal: 3, costUsd: 3000, p99Ms: 60, availabilityPct: 99.9 };
const graph = MISSION_FIXTURES['url-shortener/great']!;
const json = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('duelo no cliente (AD-178)', () => {
  it('lê o ?duel= da URL', () => {
    expect(readDuelSlug('?duel=abcDEF12')).toBe('abcDEF12');
    expect(readDuelSlug('?duel=../x')).toBe('invalid');
    expect(readDuelSlug('?d=abcDEF12')).toBeNull();
  });

  it('cria mandando só grafo, missão, apelido e idioma', async () => {
    const f = json(201, { slug: 'abcDEF12', url: 'https://x/duelo/abcDEF12', challenger: entry });
    const r = await createDuel('url-shortener', graph, 'Ana', f);
    expect(r).toMatchObject({ ok: true, slug: 'abcDEF12', url: 'https://x/duelo/abcDEF12' });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/share?duel=new');
    expect(Object.keys(JSON.parse(String(init.body))).sort()).toEqual(['graph', 'lang', 'name', 'player', 'problemId', 'v']);
  });

  it('placar inexistente é missing; resposta fora do formato é erro', async () => {
    expect(await fetchDuel('abcDEF12', json(404, {}))).toEqual({ status: 'missing' });
    expect(await fetchDuel('abcDEF12', json(200, { problemId: 'url-shortener', challenger: { ...entry, score: 999 } }))).toEqual({ status: 'error' });
    const ok = await fetchDuel('abcDEF12', json(200, { problemId: 'url-shortener', challenger: entry, board: [entry], responses: 1 }));
    expect(ok).toMatchObject({ status: 'ok', duel: { responses: 1 } });
  });

  it('responder devolve o placar com o desenho do desafiante; sem servidor, ok=false', async () => {
    const r = await answerDuel('abcDEF12', 'url-shortener', graph, '', json(201, { problemId: 'url-shortener', challenger: entry, challengerGraph: graph, you: { ...entry, name: '' }, winner: 'tie', place: 1, responses: 1, board: [] }));
    expect(r.ok && r.answer.winner).toBe('tie');
    expect(await answerDuel('abcDEF12', 'url-shortener', graph, '', vi.fn(async () => Promise.reject(new Error('x'))))).toEqual({ ok: false, status: 0 });
  });

  it('o mesmo identificador anônimo vai em todo envio deste navegador (AD-181)', async () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as unknown as Storage;
    const id = duelPlayerId(storage);
    expect(id).toMatch(/^[a-f0-9]{32}$/);
    expect(duelPlayerId(storage)).toBe(id);
    const f = json(201, {});
    await answerDuel('abcDEF12', 'url-shortener', graph, '', f);
    await createDuel('url-shortener', graph, '', f);
    const players = f.mock.calls.map((c) => JSON.parse(String((c as unknown as [string, RequestInit])[1].body)).player);
    expect(new Set(players).size).toBe(1);
  });

  it('recusa do servidor chega com o motivo para a tela traduzir', async () => {
    for (const code of ['already-answered', 'own-duel', 'copied', 'network-limit', 'full']) {
      expect(await answerDuel('abcDEF12', 'url-shortener', graph, '', json(409, { code }))).toEqual({ ok: false, status: 409, code });
    }
    expect(await answerDuel('abcDEF12', 'url-shortener', graph, '', json(409, { code: 'outro' }))).toEqual({ ok: false, status: 409 });
  });
});
