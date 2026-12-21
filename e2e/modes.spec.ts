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
}

/** Records, every frame from the first one with the cards, where the two mode cards are (AD-180). */
async function watchModeCards(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const frames: number[][] = [];
    (window as unknown as { __modeFrames: number[][] }).__modeFrames = frames;
    const t0 = performance.now();
    const tick = (): void => {
      const a = document.querySelector('[data-testid="library-mode-missions"]');
      const b = document.querySelector('[data-testid="library-ultimatum"]');
      if (a && b) {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        frames.push([ra.y + window.scrollY, ra.height, rb.y + window.scrollY, rb.height]);
      }
      if (performance.now() - t0 < 2500) requestAnimationFrame(tick);
      else (window as unknown as { __modeDone: boolean }).__modeDone = true;
    };
    requestAnimationFrame(tick);
  });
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
      /* AD-190: é recado, não some sozinho; Esc fecha */
      await page.evaluate(() => new Promise((r) => setTimeout(r, 6000)));
      await expect(intro).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(intro).toHaveCount(0);
    });

    test('Quadro: os dois cartões lado a lado (empilhados em pé), Ultimato aberto sem selo, aviso fecha no × e não bloqueia', async ({ page }) => {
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

    test('Quadro: os cartões nascem alinhados e não saltam enquanto a vitrine e as fontes carregam (repetido)', async ({ page }) => {
      await fresh(page);
      await watchModeCards(page);
      for (let run = 0; run < 3; run++) {
        await page.goto('/play');
        await expect(page.getByTestId('library-modes')).toBeVisible();
        await expect(page.getByTestId('library-arena-caption-live')).not.toHaveText(/^\s*$/);
        await page.waitForFunction(() => document.fonts.status === 'loaded' && (window as unknown as { __modeDone?: boolean }).__modeDone === true);
        const frames = await page.evaluate(() => (window as unknown as { __modeFrames: number[][] }).__modeFrames);
        expect(frames.length).toBeGreaterThan(5);
        const [y0, h0, y1, h1] = frames[0]!;
        if (size.width >= 760) {
          expect(Math.abs(y0! - y1!)).toBeLessThan(1);
          expect(Math.abs(h0! - h1!)).toBeLessThan(1);
        }
        for (const f of frames) {
          expect(Math.abs(f[0]! - y0!)).toBeLessThan(1);
          expect(Math.abs(f[1]! - h0!)).toBeLessThan(1);
          expect(Math.abs(f[2]! - y1!)).toBeLessThan(1);
          expect(Math.abs(f[3]! - h1!)).toBeLessThan(1);
        }
      }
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
