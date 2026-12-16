import { test } from '@playwright/test';
import { playLandingDemo } from './landing-demo-support';

test.describe('demo jogável da landing no toque (AD-185)', () => {
  test('toque: a demo inteira e o CTA abre o tutorial da missão 1', { tag: '@smoke' }, async ({ page }) => {
    await page.addInitScript(() => {
      try {
        window.localStorage.clear();
      } catch {
        /* iframes isolados não têm localStorage */
      }
    });
    await playLandingDemo(page, { tap: true });
  });
});
