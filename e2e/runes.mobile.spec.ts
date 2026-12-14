import { expect, test, type Page } from '@playwright/test';

/** Runas (AD-100) no celular e no tablet: página sem rolagem lateral e a ficha por cima do canvas. */
const prints = process.env.H_PRINTS;
const shot = async (page: Page, name: string) => {
  if (prints) await page.screenshot({ path: `${prints}/${name}-${test.info().project.name}.png` });
};
const hscroll = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollWidth > innerWidth + 1);

test('índice e fichas cabem na tela, sem rolagem lateral', async ({ page }) => {
  await page.goto('/runas');
  await expect(page.locator('.rn-card')).toHaveCount(28);
  expect(await hscroll(page)).toBe(false);
  await shot(page, 'indice');
  for (const id of ['waf', 'pub_sub', 'cache_redis', 'websocket_gateway']) {
    await page.goto(`/runas/${id}`);
    await expect(page.locator('h1')).toBeVisible();
    expect(await hscroll(page), id).toBe(false);
    if (id === 'waf') await shot(page, 'ficha-waf');
    if (id === 'pub_sub') await shot(page, 'ficha-pubsub');
  }
});

test('ficha abre por cima do canvas a partir do Inspetor e fechar mantém o desenho', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
  await page.goto('/play/sandbox');
  await expect(page.getByTestId('component-palette')).toBeAttached();
  await page.evaluate(() => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    bp.setGraph({
      nodes: [
        { id: 'c', type: 'client_mobile', label: 'App', position: { x: 40, y: 120 }, replicas: 1 },
        { id: 'ps', type: 'pub_sub', label: 'Pub/Sub', position: { x: 300, y: 120 }, replicas: 1 },
      ],
      edges: [{ id: 'e1', from: 'c', to: 'ps', direction: 'forward' }],
      simulation: bp.getGraph().simulation,
    });
  });
  const before = await page.evaluate(() => window.__GAME_STATE__.graph.nodes.length);
  await page.locator('[data-node-id="ps"] .sdq-node__head').tap();
  await expect(page.getByTestId('inspector-rune-learn')).toBeVisible();
  await page.getByTestId('inspector-rune-learn').tap();
  const drawer = page.getByTestId('rune-drawer');
  await expect(drawer.locator('h2.rn-sheet__name')).toHaveText('Pub/Sub');
  const box = (await drawer.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  await shot(page, 'drawer-canvas');
  await page.getByTestId('rune-drawer-close').tap();
  await expect(drawer).toBeHidden();
  expect(await page.evaluate(() => window.__GAME_STATE__.graph.nodes.length)).toBe(before);
});

test('achado e carta do Ultimato levam à ficha também no celular', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    window.localStorage.setItem('sdq-intro-seen', '1');
    window.localStorage.setItem('sdq-e2e-wave-ms', '600');
  });
  await page.goto('/play/sandbox');
  await expect(page.getByTestId('component-palette')).toBeAttached();
  await page.evaluate(() => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    bp.setGraph({
      nodes: [
        { id: 'c', type: 'client_web', label: 'Web', position: { x: 20, y: 80 }, replicas: 1 },
        { id: 'app', type: 'app_server', label: 'App', position: { x: 20, y: 220 }, replicas: 1 },
        { id: 'db', type: 'sql_db', label: 'Banco', position: { x: 20, y: 360 }, replicas: 1 },
      ],
      edges: [
        { id: 'e1', from: 'c', to: 'app', direction: 'forward' },
        { id: 'e2', from: 'app', to: 'db', direction: 'forward' },
      ],
      simulation: bp.getGraph().simulation,
    });
  });
  await page.locator('[data-node-id="db"] .sdq-node__head').tap();
  await page.getByTestId('canvas-tab-findings').tap();
  const link = page.locator('[data-testid="finding-rune-SPOF"] a').first();
  await expect(link).toBeVisible();
  await link.scrollIntoViewIfNeeded();
  await shot(page, 'achado');
  await link.tap();
  await expect(page.getByTestId('rune-drawer')).toBeVisible();

  await page.goto('/play?ultimato=123');
  test.skip(!(await page.getByTestId('rogue-hud').waitFor({ timeout: 10_000 }).then(() => true, () => false)), 'Ultimato desligado neste build');
  const rogue = () => page.evaluate(() => window.__SDQ_E2E__!.getGameState().rogue ?? null);
  for (let i = 0; i < 6 && (await rogue())?.status === 'building'; i++) {
    const before = JSON.stringify((await rogue())?.lastWave ?? null);
    await page.getByTestId('rogue-start-wave').evaluate((el: HTMLElement) => el.click());
    await expect.poll(async () => JSON.stringify((await rogue())?.lastWave ?? null)).not.toBe(before);
    const skip = page.getByTestId('rogue-wave-skip');
    if (await skip.isVisible().catch(() => false)) await skip.click();
  }
  await expect.poll(async () => (await rogue())?.status, { timeout: 15_000 }).toBe('crossroads');
  const card = page.locator('[data-testid^="rogue-card-"] a[data-rune]').first();
  await card.scrollIntoViewIfNeeded();
  await shot(page, 'carta');
  await card.tap();
  await expect(page.getByTestId('rune-drawer')).toBeVisible();
});
