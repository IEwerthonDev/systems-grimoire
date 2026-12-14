import { expect, test, type Page } from '@playwright/test';

/**
 * Runas (AD-100): página pública por runa, ficha num painel por cima do canvas sem perder o desenho e links
 * naturais a partir dos achados e das cartas do Ultimato. `H_PRINTS=<pasta>` grava os prints da revisão.
 */
const prints = process.env.H_PRINTS;
const shot = async (page: Page, name: string) => {
  if (prints) await page.screenshot({ path: `${prints}/${name}-desktop.png` });
};

async function openMission(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    window.localStorage.setItem('sdq-intro-seen', '1');
    window.localStorage.setItem('sdq-progress', JSON.stringify({ v: 2, quests: { 'url-shortener': { problemId: 'url-shortener', bestScore: 90, bestVerdict: 'PASS', bestXp: 90, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true } }, incidents: {}, achievements: {}, counters: { comparisons: 0, survivedEvents: [] } }));
  });
  await page.goto('/play');
  await page.getByTestId('problem-study-rate-limiter').click();
  // AD-114: practice opens straight on the canvas
  await expect(page.getByTestId('canvas-hud')).toBeVisible();
}

async function seed(page: Page) {
  await page.evaluate(() => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    bp.setGraph({
      nodes: [
        { id: 'c', type: 'client_web', label: 'Web', position: { x: 40, y: 200 }, replicas: 1 },
        { id: 'waf', type: 'waf', label: 'WAF', position: { x: 300, y: 200 }, replicas: 1 },
        { id: 'app', type: 'app_server', label: 'App Server', position: { x: 560, y: 200 }, replicas: 1 },
        { id: 'db', type: 'sql_db', label: 'Banco', position: { x: 820, y: 200 }, replicas: 1 },
      ],
      edges: [
        { id: 'e1', from: 'c', to: 'waf', direction: 'forward' },
        { id: 'e2', from: 'waf', to: 'app', direction: 'forward' },
        { id: 'e3', from: 'app', to: 'db', direction: 'forward' },
      ],
      simulation: bp.getGraph().simulation,
    });
  });
}

const graphOf = (page: Page) => page.evaluate(() => JSON.stringify(window.__GAME_STATE__.graph.nodes.map((n) => [n.id, n.position.x, n.position.y, n.replicas])));

test.describe('runas', () => {
  test('índice lista as runas por escola, a busca filtra e cada runa tem página própria em PT e EN', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/runas');
    await expect(page.locator('h1')).toHaveText('As runas do Grimório');
    await expect(page.locator('.rn-card')).toHaveCount(28);
    await expect(page).toHaveTitle(/Runas do Grimório/);
    await shot(page, 'indice');
    await page.getByTestId('runes-search').fill('evento');
    await expect(page.locator('.rn-card[data-rune="pub_sub"]')).toBeVisible();
    await expect(page.locator('.rn-card[data-rune="sql_db"]')).toBeHidden();
    await page.getByTestId('runes-search').fill('');
    await page.locator('.rn-card[data-rune="waf"] a').click();
    await expect(page).toHaveURL(/\/runas\/waf$/);
    await expect(page.locator('h1')).toHaveText('WAF');
    await expect(page.locator('[data-section="versus"]')).toContainText('rate limiter');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /firewall/);
    await shot(page, 'ficha-waf');
    await page.goto('/runas/pub_sub');
    await expect(page.locator('[data-section="versus"]')).toContainText('fila');
    await expect(page.locator('.rn-dg svg')).toBeVisible();
    await shot(page, 'ficha-pubsub');
    await page.getByRole('link', { name: 'English' }).click();
    await expect(page).toHaveURL(/\/en\/runes\/pub_sub$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('[data-section="versus"]')).toContainText('work queue');
  });

  test('"Como isso funciona?" abre a ficha por cima do canvas e fechar devolve o desenho intacto', async ({ page }) => {
    await openMission(page);
    await seed(page);
    const before = await graphOf(page);
    await page.evaluate(() => (window as unknown as { __BLUEPRINT__: { selectNode(id: string): void } }).__BLUEPRINT__.selectNode('waf'));
    await page.getByTestId('canvas-tab-inspector').click();
    await page.getByTestId('inspector-rune-learn').click();
    const drawer = page.getByTestId('rune-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('h2.rn-sheet__name')).toHaveText('WAF');
    await expect(page.getByTestId('rune-drawer-page')).toHaveAttribute('href', '/runas/waf');
    await expect(page.getByTestId('blueprint-canvas')).toBeVisible();
    expect(await graphOf(page)).toBe(before);
    await shot(page, 'drawer-canvas');
    await drawer.locator('a[data-rune="rate_limiter"]').first().click();
    await expect(drawer.locator('h2.rn-sheet__name')).toHaveText('Rate Limiter');
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    expect(await graphOf(page)).toBe(before);
    await expect(page).toHaveURL(/\/play/);
  });

  test('o Grimório abre o índice das runas e o "?" da peça abre a ficha dela', async ({ page }) => {
    await openMission(page);
    await page.getByTestId('palette-runes').click();
    await expect(page.getByTestId('rune-drawer').locator('.rn-card')).toHaveCount(28);
    await page.keyboard.press('Escape');
    await page.getByTestId('palette-search').fill('rate limiter');
    const tile = page.locator('[data-palette-origin="search"][data-component-type="rate_limiter"]').first();
    await tile.hover();
    await tile.getByTestId('palette-learn-rate_limiter').click();
    await expect(page.getByTestId('rune-drawer').locator('h2.rn-sheet__name')).toHaveText('Rate Limiter');
  });

  test('achado de SPOF no banco aponta pra ficha do banco', async ({ page }) => {
    await openMission(page);
    await seed(page);
    // AD-114: the right panel starts closed in practice; the rail opens it on the tab
    await page.getByTestId('canvas-rail-findings').click();
    const link = page.locator('[data-testid="finding-rune-SPOF"] a').first();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', /\/runas\/(sql_db|app_server)$/);
    await shot(page, 'achado');
    await link.click();
    await expect(page.getByTestId('rune-drawer')).toBeVisible();
    await expect(page.getByTestId('rune-drawer').locator('h2.rn-sheet__name')).toHaveText(/SQL Database|App Server/);
  });

  test('carta do Ultimato: a runa da contramedida vira link pra ficha', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      window.localStorage.setItem('sdq-intro-seen', '1');
      window.localStorage.setItem('sdq-e2e-wave-ms', '600');
    });
    await page.goto('/play?ultimato=123');
    test.skip(!(await page.getByTestId('rogue-hud').waitFor({ timeout: 10_000 }).then(() => true, () => false)), 'Ultimato desligado neste build');
    const rogue = () => page.evaluate(() => window.__SDQ_E2E__!.getGameState().rogue ?? null);
    for (let i = 0; i < 6 && (await rogue())?.status === 'building'; i++) {
      const before = JSON.stringify((await rogue())?.lastWave ?? null);
      await page.getByTestId('rogue-start-wave').click();
      await expect.poll(async () => JSON.stringify((await rogue())?.lastWave ?? null)).not.toBe(before);
      const skip = page.getByTestId('rogue-wave-skip');
      if (await skip.isVisible().catch(() => false)) await skip.click();
    }
    await expect.poll(async () => (await rogue())?.status, { timeout: 15_000 }).toBe('crossroads');
    const links = page.locator('[data-testid^="rogue-card-"] a[data-rune]');
    await expect.poll(() => links.count()).toBeGreaterThan(0);
    const first = links.first();
    const rune = await first.getAttribute('data-rune');
    await first.scrollIntoViewIfNeeded();
    await shot(page, 'carta');
    await first.click();
    await expect(page.getByTestId('rune-drawer')).toBeVisible();
    await expect(page.getByTestId('rune-drawer')).toHaveAttribute('data-rune', rune!);
    expect((await rogue())?.status).toBe('crossroads');
  });
});
