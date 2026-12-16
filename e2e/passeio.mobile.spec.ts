import { expect, test, type Page } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';
import { installLeakProbe, quiet, snapshot } from './leak-probe';

/**
 * Celular: girar o aparelho (em pé ↔ deitado) com a horda rodando e sair pelo Início, na missão e no Laboratório.
 * No Quadro nada sobra (horda, efeitos, sons, timers) e nenhum erro de console nem pageerror.
 */
async function canvas(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  const intro = page.getByTestId('combat-intro-close');
  if (await intro.isVisible().catch(() => false)) await intro.click();
}

async function rotate(page: Page): Promise<void> {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
}

async function leaveToBoard(page: Page): Promise<void> {
  await page.evaluate(() => document.querySelector<HTMLElement>('[data-testid="phase-back"]')?.click());
  await expect(page.getByTestId('problem-library')).toBeVisible();
}

test('girar com a horda rodando e sair pelo Início: Quadro limpo, sem erro', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(`console: ${m.text()}`);
  });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    window.localStorage.setItem('sdq-intro-seen', '1');
    window.localStorage.setItem('sdq-locale', 'pt-BR');
  });
  await installLeakProbe(page);
  await page.goto('/play');
  await expect(page.getByTestId('problem-library')).toBeVisible();
  const base = await snapshot(page);

  for (const entry of ['problem-tutorial-url-shortener', 'library-sandbox-cta'] as const) {
    await page.getByTestId(entry).click();
    await canvas(page);
    if (entry === 'library-sandbox-cta') {
      await page.evaluate((g) => window.__SDQ_E2E__!.setGraph({ ...g, simulation: { ...(g.simulation ?? {}), running: true, speed: 1, traffic: 1, readRatio: 90, rps: 20000 } } as typeof g), MISSION_FIXTURES['url-shortener/bad']!);
    }
    await expect.poll(async () => (await snapshot(page)).running).toBe(true);
    await rotate(page);
    await canvas(page);
    await rotate(page);
    await leaveToBoard(page);
    await quiet(page, 1600);
    const s = await snapshot(page);
    expect({ entry, running: s.running, fxNodes: s.fxNodes, fxState: s.fxState, orphans: s.orphans }).toEqual({ entry, running: false, fxNodes: 0, fxState: false, orphans: 0 });
    expect(s.intervals).toBeLessThanOrEqual(base.intervals);
    await quiet(page, 1500);
    expect((await snapshot(page)).sfx).toBe(s.sfx);
  }
  expect(errors).toEqual([]);
});
