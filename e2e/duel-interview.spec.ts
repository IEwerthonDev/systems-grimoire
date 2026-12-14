import { expect, test, type Page } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';
import { handleShareRequest } from '../server/src/share/http';
import { InMemoryShareStore } from '../server/src/share/store';
import { closeVictory, routePassJudge } from './victory-support';

/**
 * Duelo assíncrono (AD-178/179) e entrevistador ao vivo (AD-176). O `/api/share` dos dois navegadores passa pelo
 * handler de verdade do servidor, com um KV em memória compartilhado: a nota do placar é a que o servidor recalcula.
 */
async function routeDuelServer(page: Page, store: InMemoryShareStore): Promise<void> {
  await page.route('**/api/share?duel=*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const res = await handleShareRequest(
      {
        method: req.method(),
        query: Object.fromEntries(url.searchParams),
        headers: { host: 'systems-grimoire.vercel.app' },
        body: req.method() === 'POST' ? req.postDataJSON() : undefined,
      },
      { store, assets: () => ({ wasm: new Uint8Array(), fonts: [] }) },
    );
    await route.fulfill({ status: res.status, contentType: 'application/json', body: JSON.stringify(res.body) });
  });
}

async function fresh(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (window.sessionStorage.getItem('sdq-duel-e2e')) return;
    window.sessionStorage.setItem('sdq-duel-e2e', '1');
    window.localStorage.clear();
    window.localStorage.setItem('sdq-intro-seen', '1');
  });
}

async function setGraph(page: Page, key: string): Promise<void> {
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES[key]!);
}

test('duelo de ponta a ponta: um desafia por link, o outro joga depois e o placar compara os dois', { tag: '@smoke' }, async ({ browser }) => {
  const store = new InMemoryShareStore();
  const ana = await browser.newContext();
  const bia = await browser.newContext();
  const a = await ana.newPage();
  const b = await bia.newPage();
  for (const page of [a, b]) {
    await fresh(page);
    await routeDuelServer(page, store);
  }

  await a.goto('/play');
  await a.getByTestId('problem-study-url-shortener').click();
  await expect.poll(() => a.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  await setGraph(a, 'url-shortener/ok');
  await a.getByTestId('canvas-more').click();
  await a.getByTestId('duel-challenge-open').click();
  await a.getByTestId('duel-name').fill('Ana');
  await a.getByTestId('duel-create').click();
  await expect(a.getByTestId('duel-ready')).toBeVisible();
  const link = await a.getByTestId('duel-link').inputValue();
  const slug = link.split('/duelo/')[1]!;
  expect(slug).toMatch(/^[0-9A-Za-z]{8}$/);
  const challenger = await a.evaluate(() => window.__GAME_STATE__.duel);
  expect(challenger).toMatchObject({ role: 'challenger', status: 'created', challenger: { name: 'Ana', score: 69, seal: false } });

  await b.goto(`/play?duel=${slug}`);
  await expect(b.getByTestId('duel-invite')).toContainText('Ana');
  await expect(b.getByTestId('duel-invite')).toContainText('69/100');
  await expect.poll(() => b.evaluate(() => window.__GAME_STATE__.graph.nodes.length)).toBe(0);
  await setGraph(b, 'url-shortener/great');
  await b.getByTestId('canvas-more').click();
  await b.getByTestId('duel-send').click();
  await b.getByTestId('duel-name').fill('Bia');
  await b.getByTestId('duel-send-confirm').click();
  /* o link adota o idioma de quem abre (o navegador do teste está em inglês) */
  await expect(b.getByTestId('duel-outcome')).toHaveText(/You won the duel!|Você venceu o duelo!/);
  await expect(b.getByTestId('duel-board').locator('tr[data-metric="score"] td[data-win="true"]')).toHaveText(/100\/100/);
  await expect(b.getByTestId('duel-open-rival')).toHaveAttribute('href', /^\/play#sdq1\./);
  const rival = await b.evaluate(() => window.__GAME_STATE__.duel);
  expect(rival).toMatchObject({ role: 'rival', status: 'answered', winner: 'rival', place: 1, responses: 1, you: { name: 'Bia', score: 100, seal: true, stars: 3 } });

  /* quem desafiou abre o próprio link mais tarde e vê o placar */
  await a.goto(`/play?duel=${slug}`);
  await expect(a.getByTestId('duel-invite')).toContainText(/1 (answer|resposta)\(s\), (the best at|a melhor com) 100\/100 \(Bia\)/);
  await ana.close();
  await bia.close();
});

test('número inventado pelo cliente não entra no placar do duelo', async ({ page }) => {
  const store = new InMemoryShareStore();
  await fresh(page);
  await routeDuelServer(page, store);
  await page.goto('/play');
  const created = await page.evaluate(async (graph) => {
    const res = await fetch('/api/share?duel=new', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ v: 1, problemId: 'url-shortener', graph, score: 100, seal: true, costUsd: 1 }) });
    return (await res.json()) as { challenger: { score: number; seal: boolean; costUsd: number } };
  }, MISSION_FIXTURES['url-shortener/bad']!);
  expect(created.challenger.score).toBeLessThan(50);
  expect(created.challenger.seal).toBe(false);
  expect(created.challenger.costUsd).toBeGreaterThan(1);
});

test('entrevistador ao vivo sem IA: pergunta no momento certo, avalia a justificativa e soma a nota de comunicação no resultado', async ({ page }) => {
  await fresh(page);
  await page.route('**/api/mentor', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"Service unavailable"}' }));
  await routePassJudge(page);
  await page.goto('/play');
  await page.getByTestId('problem-study-url-shortener').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  await setGraph(page, 'url-shortener/ok');
  /* a fileira do desktop segue com quatro abas (CANVAS-V2): o entrevistador entra pelo Mais ações */
  await expect(page.getByTestId('canvas-rail-interviewer')).toBeHidden();
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('live-interview-open').click();
  await expect(page.getByTestId('canvas-tab-interviewer')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('live-interview-start').click();
  await expect(page.getByTestId('live-interview-question')).toHaveAttribute('data-question-id', 'cost:*');
  await page.getByTestId('live-interview-answer').fill('Uns US$ 4 mil por mês, porque as réplicas do App Server e o banco pesam mais na conta.');
  await page.getByTestId('live-interview-send').click();
  await expect(page.getByTestId('live-interview-feedback')).toHaveAttribute('data-mode', 'rules');
  const first = await page.evaluate(() => window.__GAME_STATE__.liveInterview!.asked[0]!);
  expect(first).toMatchObject({ id: 'cost:*', mode: 'rules' });
  expect(first.score).toBeGreaterThanOrEqual(80);

  /* nada de novo no desenho: o entrevistador espera; pôs um cache: ele pergunta do cache */
  await expect(page.getByTestId('live-interview-question')).toHaveCount(0);
  await setGraph(page, 'url-shortener/great');
  await expect(page.getByTestId('live-interview-question')).toHaveAttribute('data-question-id', 'cache:cache');
  await page.getByTestId('live-interview-skip').click();
  await expect(page.getByTestId('live-interview-feedback')).toBeVisible();
  const state = await page.evaluate(() => window.__GAME_STATE__.liveInterview!);
  expect(state.asked.map((x) => x.id)).toEqual(['cost:*', 'cache:cache']);
  expect(state.communication).toBe(Math.round(first.score! / 2));
  expect(['unsupported', 'idle']).toContain(state.voice);

  await page.evaluate(() => (document.querySelector('[data-testid=submit-button]') as HTMLButtonElement).click());
  await closeVictory(page);
  await expect(page.getByTestId('live-interview-result')).toHaveAttribute('data-score', String(state.communication));
  await expect(page.getByTestId('live-interview-result')).toContainText('não muda a nota nem o selo');
});

test('na Entrevista (modo de 45 min) o Entrevistador é uma aba fixa, no lugar do Mentor', async ({ page }) => {
  await fresh(page);
  await page.goto('/play');
  await page.getByTestId('problem-interview-url-shortener').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.mode)).toBe('interview');
  await expect(page.getByTestId('canvas-tab-mentor')).toHaveCount(0);
  await expect(page.getByTestId('canvas-tab-interviewer')).toBeAttached();
  await expect(page.getByTestId('canvas-tab-interviewer')).not.toHaveAttribute('hidden', '');
});
