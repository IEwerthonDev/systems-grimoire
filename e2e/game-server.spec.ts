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
