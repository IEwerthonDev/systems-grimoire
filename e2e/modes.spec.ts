import { expect, test, type Page } from '@playwright/test';

/**
 * AD-067: Missões and Ultimato side by side (landing and Quadro), Ultimato open from the start, and the
 * non-blocking intro when a run starts. Needs a build with VITE_ULTIMATUM_ENABLED=true.
 */
const SIZES = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile em pé', width: 390, height: 844 },
];

async function fresh(page: Page, introSeen = true, ultimatoIntroShown = 0): Promise<void> {
  await page.addInitScript(({ seen, shown }) => {
    if (!sessionStorage.getItem('sdq-e2e-init')) {
      localStorage.clear();
      if (seen) localStorage.setItem('sdq-intro-seen', '1');
      if (shown) localStorage.setItem('sdq-ultimato-intro-count', String(shown));
      sessionStorage.setItem('sdq-e2e-init', '1');
    }
  }, { seen: introSeen, shown: ultimatoIntroShown });
}

async function sideBySide(page: Page, a: string, b: string, stacked: boolean): Promise<void> {
  await expect(async () => {
    const ra = (await page.getByTestId(a).boundingBox())!;
    const rb = (await page.getByTestId(b).boundingBox())!;
    if (stacked) {
      expect(Math.abs(ra.width - rb.width)).toBeLessThan(2);
      expect(rb.y).toBeGreaterThan(ra.y);
    } else {
      expect(Math.abs(ra.y - rb.y)).toBeLessThan(2);
      expect(Math.abs(ra.height - rb.height)).toBeLessThan(2);
      expect(Math.abs(ra.width - rb.width)).toBeLessThan(2);
    }
  }).toPass({ timeout: 3000 });
}

for (const size of SIZES) {
  test.describe(`modos (${size.name})`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test('landing: Missões e Ultimato com o mesmo peso; Ultimato abre a corrida do dia com o aviso', { tag: '@smoke' }, async ({ page }) => {
      await fresh(page, false);
      await page.goto('/');
      const ult = page.getByTestId('landing-mode-ultimatum');
      test.skip((await ult.evaluate((el) => el.tagName)) !== 'A', 'Ultimato desligado neste build (VITE_ULTIMATUM_ENABLED)');
      await expect(page.getByTestId('landing-mode-missions')).toBeVisible();
      await sideBySide(page, 'landing-mode-missions', 'landing-mode-ultimatum', false);
      await ult.click();
      await expect(page).toHaveURL(/\/play\?ultimato=daily/);
      await expect(page.getByTestId('rogue-hud')).toBeVisible();
      const intro = page.getByTestId('ultimato-intro');
      await expect(intro).toBeVisible();
      await expect(intro).toHaveAttribute('role', 'status');
      await expect(intro).toBeHidden({ timeout: 9000 });
    });

    test('Quadro: os dois cartões lado a lado (empilhados em pé), Ultimato aberto sem selo, aviso some e não bloqueia', async ({ page }) => {
      await fresh(page);
      await page.goto('/play');
      await expect(page.getByTestId('library-modes')).toBeVisible();
      test.skip((await page.getByTestId('library-ultimatum').getAttribute('data-status')) !== 'open', 'Ultimato desligado neste build');
      await sideBySide(page, 'library-mode-missions', 'library-ultimatum', size.width < 760);
      await page.getByTestId('library-ultimatum-daily').click();
      await expect(page.getByTestId('rogue-hud')).toBeVisible();
      const intro = page.getByTestId('ultimato-intro');
      await expect(intro).toBeVisible();
      const box = (await intro.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1);
      const close = page.getByTestId('ultimato-intro-close');
      const r = (await close.boundingBox())!;
      expect(r.width).toBeGreaterThanOrEqual(43.5);
      expect(r.height).toBeGreaterThanOrEqual(43.5);
      await expect(page.getByTestId('rogue-start-wave')).toBeEnabled();
      await close.click();
      await expect(intro).toHaveCount(0);
    });

    test('aviso: "Treinar nas Missões" volta ao Quadro e a corrida fica para retomar', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await fresh(page);
      await page.goto('/play?ultimato=4242');
      await expect(page.getByTestId('rogue-hud')).toBeVisible().catch(() => test.skip(true, 'Ultimato desligado neste build'));
      await page.getByTestId('ultimato-intro-missions').click();
      await expect(page.getByTestId('problem-library')).toBeVisible();
      await expect(page.getByTestId('library-ultimatum-resume')).toBeVisible();
    });

    test('aviso: só nas 3 primeiras corridas novas; a 4ª começa sem ele', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await fresh(page, true, 2);
      await page.goto('/play?ultimato=5151');
      await expect(page.getByTestId('rogue-hud')).toBeVisible().catch(() => test.skip(true, 'Ultimato desligado neste build'));
      await page.getByTestId('ultimato-intro-close').click();
      await expect(page.getByTestId('ultimato-intro')).toHaveCount(0);
      await page.goto('/play?ultimato=5252');
      await expect(page.getByTestId('rogue-hud')).toBeVisible();
      await expect(page.getByTestId('rogue-start-wave')).toBeEnabled();
      await expect(page.getByTestId('ultimato-intro')).toHaveCount(0);
      expect(await page.evaluate(() => localStorage.getItem('sdq-ultimato-intro-count'))).toBe('3');
    });
  });
}
