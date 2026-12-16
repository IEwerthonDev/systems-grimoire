import { expect, test } from '@playwright/test';
import { demoState, playLandingDemo } from './landing-demo-support';

test.describe('demo jogável da landing (AD-185)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try {
        window.localStorage.clear();
      } catch {
        /* iframes isolados não têm localStorage */
      }
    });
  });

  test('mouse: a demo inteira e o CTA abre o tutorial da missão 1', { tag: '@smoke' }, async ({ page }) => {
    await playLandingDemo(page);
  });

  test('EN em /en, com Reduzir movimento', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/en');
    await expect(page.locator('#lp-h-demo')).toHaveText('Get the game in 1 minute');
    await playLandingDemo(page, { path: '/en' });
    await expect(page.getByTestId('demo-carry')).toContainText('From the demo');
  });

  test('teclado: Tab até a horda, Enter, e o foco segue o passo', async ({ page }) => {
    await page.goto('/');
    const release = page.getByTestId('landing-demo-release');
    await release.focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await demoState(page))?.phase).toBe('down');
    await expect(page.getByTestId('landing-demo-replica')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await demoState(page))?.replicas).toBe(2);
    await page.keyboard.press('Shift+Tab');
    await expect(release).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await demoState(page))?.phase).toBe('won');
    await expect(page.getByTestId('landing-demo-cta')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__?.guidedMode)).toBe(true);
  });

  test('a demo não vem no HTML nem no preload: chega por import() quando a seção aparece', async ({ page, request }) => {
    const html = await (await request.get('/')).text();
    expect(html).toContain('data-testid="landing-demo"');
    expect(html).not.toMatch(/landing-demo-[\w-]+\.js/);
    await page.goto('/');
    await page.getByTestId('landing-demo').scrollIntoViewIfNeeded();
    await expect.poll(async () => (await demoState(page))?.phase).toBe('idle');
  });
});
