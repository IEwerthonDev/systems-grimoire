import { expect, type Page } from '@playwright/test';

type DemoState = { phase: string; step: number; replicas: number; hot: string[]; holds: boolean | null; ctaHref: string | null; app: { level: string; utilPct: number } | null };

export const demoState = (page: Page): Promise<DemoState | null> =>
  page.evaluate(() => (window as unknown as { __LANDING_DEMO__?: DemoState }).__LANDING_DEMO__ ?? null);

/** AD-185: joga a demo da landing inteira — horda → cai → réplica → aguenta → CTA abre o tutorial da F1. */
export async function playLandingDemo(page: Page, opts: { tap?: boolean; path?: string } = {}): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  /* o `vite preview` não tem /api: a sessão e as métricas respondem 500 só aqui, não em produção */
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.location().url.includes('/api/')) errors.push(m.text());
  });
  await page.goto(opts.path ?? '/');
  const demo = page.getByTestId('landing-demo');
  await demo.scrollIntoViewIfNeeded();
  await expect(demo).toBeVisible();
  const press = async (id: string): Promise<void> => {
    const el = page.getByTestId(id);
    if (opts.tap) await el.tap();
    else await el.click();
  };

  await press('landing-demo-release');
  await expect.poll(async () => (await demoState(page))?.phase).toBe('down');
  const down = (await demoState(page))!;
  expect(down.step).toBe(2);
  expect(down.hot).toEqual(['app']);
  expect(down.app!.level).toBe('hot');
  expect(down.app!.utilPct).toBeGreaterThan(100);
  await expect(page.getByTestId('landing-demo-node-app')).toHaveAttribute('data-state', 'hot');

  await press('landing-demo-replica');
  await expect.poll(async () => (await demoState(page))?.phase).toBe('fixed');
  expect((await demoState(page))!.replicas).toBe(2);

  await press('landing-demo-release');
  await expect.poll(async () => (await demoState(page))?.phase).toBe('won');
  const won = (await demoState(page))!;
  expect(won.holds).toBe(true);
  expect(won.hot).toEqual([]);
  expect(won.ctaHref).toBe('/play?tutorial=f1');

  await press('landing-demo-cta');
  await expect(page).toHaveURL(/\/play$/);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__?.problemId)).toBe('url-shortener');
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.guidedMode)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  await expect(page.getByTestId('demo-carry')).toBeVisible();
  expect(errors).toEqual([]);
}
