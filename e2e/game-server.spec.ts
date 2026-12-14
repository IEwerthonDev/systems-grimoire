import { expect, test, type Page } from '@playwright/test';

/** Game Server (AD-165): runa só do Laboratório; estado no ArchitectureGraph, não pixel. */
const nodes = (page: Page) => page.evaluate(() => window.__GAME_STATE__.graph.nodes.map((n) => ({ id: n.id, type: n.type, config: n.config })));

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
});

test('no Laboratório o Game Server entra pelo Grimório e o Inspetor muda o tick no grafo', async ({ page }) => {
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  await page.getByTestId('palette-search').fill('game server');
  await page.locator('[data-palette-origin="search"][data-component-type="game_server"]').first().focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await nodes(page)).find((n) => n.type === 'game_server')?.config).toEqual({ kind: 'game_server', tickRate: 30, playersPerMatch: 10, vcpu: 4 });

  const id = (await nodes(page)).find((n) => n.type === 'game_server')!.id;
  await page.locator(`[data-node-id="${id}"] .sdq-node__head`).click();
  await page.getByTestId(`node-details-${id}`).click();
  await expect(page.getByTestId('config-game-per-replica')).toContainText('53');
  await page.getByTestId('config-game-tick').selectOption('128');
  await expect.poll(async () => (await nodes(page)).find((n) => n.id === id)?.config).toMatchObject({ tickRate: 128 });
  await expect(page.getByTestId('config-game-per-replica')).toContainText('12');
});

test('numa missão o Game Server não aparece no Grimório', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('sdq-progress', JSON.stringify({ v: 2, quests: { 'url-shortener': { problemId: 'url-shortener', bestScore: 90, bestVerdict: 'PASS', bestXp: 90, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true } }, incidents: {}, achievements: {}, counters: { comparisons: 0, survivedEvents: [] } }));
  });
  await page.goto('/play');
  await page.getByTestId('problem-study-rate-limiter').click();
  await expect(page.getByTestId('canvas-hud')).toBeVisible();
  await page.getByTestId('palette-search').fill('game server');
  await expect(page.locator('[data-component-type="game_server"]')).toHaveCount(0);
});

/** Laboratório com Cliente → LB → Game Server (2 réplicas), simulação ligada. */
async function seedGame(page: Page, algorithm: 'session' | 'round_robin'): Promise<void> {
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  await page.evaluate((algo) => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    bp.setGraph({
      nodes: [
        { id: 'c', type: 'client_web', label: 'Jogadores', position: { x: 40, y: 260 }, replicas: 1 },
        { id: 'lb', type: 'load_balancer', label: 'Load Balancer', position: { x: 340, y: 260 }, replicas: 1, config: { kind: 'lb', algorithm: algo, healthCheck: true } },
        { id: 'gs', type: 'game_server', label: 'Game Server', position: { x: 640, y: 260 }, replicas: 2, config: { kind: 'game_server', tickRate: 30, playersPerMatch: 10, vcpu: 4 } },
      ],
      edges: [
        { id: 'e1', from: 'c', to: 'lb', direction: 'forward' },
        { id: 'e2', from: 'lb', to: 'gs', direction: 'forward' },
      ],
      simulation: bp.getGraph().simulation,
    });
  }, algorithm);
  await page.keyboard.press('f');
  await page.getByTestId('sim-start').click();
  await expect.poll(() => page.locator('[data-node-id="gs"] [data-testid="node-load-gs"]').textContent()).toMatch(/\d+%/);
}

const scaleState = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector<HTMLElement>('[data-testid="game-scale-gs"]')!;
    const use = (k: string) => Number(document.querySelector<HTMLElement>(`[data-testid="game-scale-${k}-gs"]`)!.dataset.use);
    return { hidden: box.hidden, phase: box.dataset.phase, minute: Number(box.dataset.minute), from: box.dataset.from, to: box.dataset.to, old: use('old'), new: use('new') };
  });

test('escalar o Game Server (AD-167): as antigas seguem cheias e as novas vazias, e equilibram com as partidas novas', async ({ page }) => {
  await seedGame(page, 'session');
  await page.locator('[data-node-id="gs"] .sdq-node__head').click();
  const before = Number((await page.locator('[data-testid="node-load-gs"]').textContent())!.match(/(\d+)%/)![1]);
  await page.getByTestId('node-footer-gs').getByRole('button', { name: 'Aumentar réplicas' }).click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.graph.nodes.find((n) => n.id === 'gs')!.replicas)).toBe(3);
  await expect.poll(() => scaleState(page).then((s) => s.hidden)).toBe(false);
  const start = await scaleState(page);
  expect(start).toMatchObject({ phase: 'moving', from: '2', to: '3' });
  expect(before).toBeGreaterThan(0);
  expect(start.old).toBeGreaterThan(start.new);
  await expect.poll(() => scaleState(page).then((s) => s.phase), { timeout: 10_000 }).toBe('balanced');
  const end = await scaleState(page);
  expect(end.old).toBe(end.new);
  await expect.poll(() => scaleState(page).then((s) => s.hidden), { timeout: 10_000 }).toBe(true);
});

test('com movimento reduzido o quadro fica parado no minuto 0 e diz quando equilibra', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seedGame(page, 'session');
  await page.locator('[data-node-id="gs"] .sdq-node__head').click();
  const before = Number((await page.locator('[data-testid="node-load-gs"]').textContent())!.match(/(\d+)%/)![1]);
  await page.getByTestId('node-footer-gs').getByRole('button', { name: 'Aumentar réplicas' }).click();
  await expect.poll(() => scaleState(page).then((s) => s.hidden)).toBe(false);
  const s = await scaleState(page);
  expect(s).toMatchObject({ phase: 'static', minute: 0, from: '2', to: '3', new: 0 });
  /* 2 → 3 réplicas: no minuto 0 as 2 antigas seguem com o uso de antes de escalar; a nova começa vazia */
  expect(Math.abs(s.old - before)).toBeLessThanOrEqual(2);
  await expect(page.getByTestId('game-scale-gs')).toContainText('min 7 de 20');
});
