import { expect, test, type Page } from '@playwright/test';

/**
 * AD-172: themed sounds, with "Sons" and "Volume" in the Settings, kept between visits. Asserts what the game asked to
 * play (`__GAME_STATE__.sfx`), never the audio itself.
 */
const sfx = (page: Page) => page.evaluate(() => window.__GAME_STATE__.sfx ?? null);

async function openLab(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
}

async function reopenGrimoire(page: Page): Promise<void> {
  const rail = page.getByTestId('canvas-left-grimoire');
  if ((await page.evaluate(() => window.__GAME_STATE__.canvasView?.leftPanel)) === 'grimoire') await rail.click();
  await rail.click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.canvasView?.leftPanel)).toBe('grimoire');
}

async function openSettings(page: Page): Promise<void> {
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('settings-open').click();
  await expect(page.getByTestId('settings-sound-toggle')).toBeVisible();
}

test('@smoke sons: abrir o Grimório vira a página; mudo e volume ficam salvos e o mudo cala o jogo depois de recarregar', async ({ page }) => {
  await openLab(page);
  await reopenGrimoire(page);
  await expect.poll(async () => (await sfx(page))?.last).toBe('grimoire-open');

  await openSettings(page);
  await expect(page.getByTestId('settings-sound-volume')).toHaveValue('60');
  await page.getByTestId('settings-sound-volume').fill('30');
  await expect(page.getByTestId('settings-sound-volume-value')).toHaveText('30%');
  await page.getByTestId('settings-sound-toggle').uncheck();
  await expect(page.getByTestId('settings-sound-volume')).toBeDisabled();

  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  const prefs = await page.evaluate(() => JSON.parse(window.localStorage.getItem('sdq-user-preferences') ?? '{}') as { soundEnabled?: boolean; soundVolume?: number });
  expect(prefs).toMatchObject({ soundEnabled: false, soundVolume: 30 });
  await reopenGrimoire(page);
  expect(await sfx(page)).toBeNull();
  await openSettings(page);
  await expect(page.getByTestId('settings-sound-toggle')).not.toBeChecked();
  await expect(page.getByTestId('settings-sound-volume')).toHaveValue('30');
});

test('som ambiente: desligado de fábrica e sem baixar a síntese; ligado, calmo no desenho, tenso na horda, para com a aba escondida', async ({ page }) => {
  const chunks: string[] = [];
  page.on('request', (r) => {
    if (/ambient-kit/.test(r.url())) chunks.push(r.url());
  });
  await openLab(page);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.ambient ?? null)).toEqual({ mood: 'calm', playing: false });
  expect(chunks).toEqual([]);

  await openSettings(page);
  await expect(page.getByTestId('settings-ambient-toggle')).not.toBeChecked();
  await page.getByTestId('settings-ambient-toggle').check();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.ambient ?? null)).toEqual({ mood: 'calm', playing: true });
  expect(chunks.length).toBe(1);
  await page.keyboard.press('Escape');

  await page.evaluate(() => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    bp.setGraph({
      nodes: [
        { id: 'c', type: 'client_web', label: 'Web', position: { x: 40, y: 200 }, replicas: 1 },
        { id: 'app', type: 'app_server', label: 'App Server', position: { x: 320, y: 200 }, replicas: 2 },
      ],
      edges: [{ id: 'e1', from: 'c', to: 'app', direction: 'forward' }],
      simulation: bp.getGraph().simulation,
    });
  });
  await page.getByTestId('sim-start').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.ambient?.mood)).toBe('tense');

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.ambient?.playing)).toBe(false);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.ambient?.playing)).toBe(true);
});
