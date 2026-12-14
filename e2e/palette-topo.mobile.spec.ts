import { expect, test, type Page } from '@playwright/test';

/** AD-148 no toque: botão ≥ 44 px ao lado do idioma, seletor cabe na tela, sem rolagem lateral. */
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('sdq-intro-seen', '1');
    window.localStorage.setItem('sdq-ultimato-intro-count', '99');
  });
});

for (const [path, testId] of [
  ['/', 'landing-palette-open'],
  ['/play', 'library-palette-open'],
  ['/play?ultimato=daily', 'run-palette-open'],
  ['/termos', 'palette-open'],
  ['/runas/pub_sub', 'palette-open'],
] as const) {
  test(`${path}: botão de toque e seletor dentro da tela`, { tag: '@smoke' }, async ({ page }) => {
    await page.goto(path);
    const btn = page.getByTestId(testId);
    await expect(btn).toBeVisible();
    const box = (await btn.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await btn.tap();
    const pop = page.getByTestId('palette-popover');
    await expect(pop).toBeVisible();
    const p = (await pop.boundingBox())!;
    const vw = page.viewportSize()!.width;
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x + p.width).toBeLessThanOrEqual(vw);
    const opt = (await page.getByTestId('palette-choice-amethyst').boundingBox())!;
    expect(opt.height).toBeGreaterThanOrEqual(44);
    expect(await noSideScroll(page)).toBe(true);
    await page.getByTestId('palette-choice-willow').tap();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.palette)).toBe('willow');
    expect(await noSideScroll(page)).toBe(true);
  });
}
