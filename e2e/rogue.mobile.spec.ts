import { expect, test, type Page } from '@playwright/test';

/**
 * Ultimato offers on touch (MOBILE.md §6 projects): the Encruzilhada and the Bênção cards over the canvas.
 * Phone upright = carousel with scroll-snap and position marks; sideways and tablet = the cards side by side.
 * Picking is by tap, "Ver o desenho" hides the offer, the way out stays outside the cards.
 */
const SEALED_F2 = JSON.stringify({ v: 2, quests: { 'url-shortener': { problemId: 'url-shortener', bestScore: 90, bestVerdict: 'PASS', bestXp: 90, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true }, 'rate-limiter': { problemId: 'rate-limiter', bestScore: 88, bestVerdict: 'PASS', bestXp: 88, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true } }, incidents: {}, achievements: {}, counters: { comparisons: 0, survivedEvents: [] } });

const rogue = (page: Page) => page.evaluate(() => window.__SDQ_E2E__!.getGameState().rogue ?? null);
const carousel = (page: Page): boolean => {
  const { width, height } = page.viewportSize()!;
  return width <= 720 && height > 500;
};

async function waveUntilOffer(page: Page): Promise<string> {
  for (let i = 0; i < 12; i++) {
    const s = await rogue(page);
    if (s && s.status !== 'building') return s.status;
    await page.getByTestId('rogue-start-wave').evaluate((b: HTMLButtonElement) => b.click());
    await expect.poll(async () => JSON.stringify((await rogue(page))?.lastWave ?? null)).not.toBe(JSON.stringify(s?.lastWave ?? null));
  }
  throw new Error('no offer reached');
}

async function checkLayout(page: Page, prefix: 'rogue-card' | 'rogue-boon') {
  const cards = page.locator(`[data-testid^="${prefix}-"][role="radio"]`);
  const n = await cards.count();
  expect(n).toBeGreaterThan(0);
  const boxes = await cards.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
  const vw = page.viewportSize()!.width;
  if (carousel(page)) {
    const snap = await page.locator('.sdq-ri__cards').evaluate((g) => getComputedStyle(g).scrollSnapType);
    expect(snap).toContain('x');
    if (n > 1) {
      expect(boxes[1]!.left).toBeGreaterThan(vw * 0.6);
      await expect(page.locator('.sdq-ri__dots')).toBeVisible();
      await expect(page.locator('.sdq-ri__dots button')).toHaveCount(n);
    }
  } else {
    for (const b of boxes) {
      expect(Math.abs(b.top - boxes[0]!.top)).toBeLessThan(16);
      expect(b.right).toBeLessThanOrEqual(vw + 1);
    }
  }
}

test('Ultimato no toque: cartas sobre o canvas, carrossel em pé, lado a lado deitado', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((progress) => {
    window.localStorage.setItem('sdq-progress', progress);
    window.localStorage.setItem('sdq-intro-seen', '1');
    window.localStorage.setItem('sdq-e2e-wave-ms', '600');
  }, SEALED_F2);
  await page.goto('/play?ultimato=123');
  test.skip(!(await page.getByTestId('rogue-hud').waitFor({ state: 'attached', timeout: 10_000 }).then(() => true, () => false)), 'Ultimato desligado neste build (VITE_ULTIMATUM_ENABLED)');

  expect(await waveUntilOffer(page)).toBe('crossroads');
  const screen = page.getByTestId('rogue-crossroads');
  await expect(screen).toBeVisible();
  await checkLayout(page, 'rogue-card');
  await expect(page.getByTestId('rogue-card-0-real')).toBeVisible();
  const group = page.locator('[role="radiogroup"]');
  for (const id of ['rogue-crossroads-cashout', 'rogue-crossroads-choose', 'rogue-crossroads-peek']) {
    await expect(page.getByTestId(id)).toBeVisible();
    expect(await group.locator(`[data-testid="${id}"]`).count()).toBe(0);
  }

  await page.getByTestId('rogue-crossroads-peek').tap();
  await expect(screen).toHaveAttribute('data-peek', '');
  await page.getByTestId('rogue-crossroads-peek').tap();
  await expect(screen).not.toHaveAttribute('data-peek', '');

  const card = page.getByTestId('rogue-card-0');
  await card.scrollIntoViewIfNeeded();
  await card.tap();
  await expect(card).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('rogue-crossroads-choose').tap();
  await expect.poll(async () => (await rogue(page))?.status).toBe('building');

  expect(await waveUntilOffer(page)).toBe('blessing');
  await expect(page.getByTestId('rogue-blessing')).toBeVisible();
  await checkLayout(page, 'rogue-boon');
  const boon = page.getByTestId('rogue-boon-0');
  await boon.scrollIntoViewIfNeeded();
  await boon.tap();
  await expect(page.getByTestId('rogue-blessing-accept')).toBeEnabled();
  await page.getByTestId('rogue-blessing-skip').tap();
  await expect.poll(async () => (await rogue(page))?.status).toBe('building');
});

test('Ultimato no toque: um botão só de tempo (AD-111): "Iniciar onda" cabe inteiro e não há "Soltar a horda" ao lado', async ({ page }) => {
  await page.addInitScript((progress) => {
    window.localStorage.setItem('sdq-progress', progress);
    window.localStorage.setItem('sdq-intro-seen', '1');
  }, SEALED_F2);
  await page.goto('/play?ultimato=123');
  test.skip(!(await page.getByTestId('rogue-hud').waitFor({ state: 'attached', timeout: 10_000 }).then(() => true, () => false)), 'Ultimato desligado neste build (VITE_ULTIMATUM_ENABLED)');
  await expect(page.getByTestId('rogue-start-wave')).toBeVisible();
  await expect(page.getByTestId('sim-start')).toBeHidden();
  const m = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[data-testid="rogue-start-wave"]')!;
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, bottom: r.bottom, fits: el.scrollWidth <= el.clientWidth + 1, vw: window.innerWidth, vh: window.innerHeight };
  });
  expect(m.left).toBeGreaterThanOrEqual(0);
  expect(m.right).toBeLessThanOrEqual(m.vw + 0.5);
  expect(m.bottom).toBeLessThanOrEqual(m.vh + 0.5);
  expect(m.fits).toBe(true);
});
