import { expect, test, type Page } from '@playwright/test';

/** AD-148: botão da paleta no topo da landing e do Quadro. Estado no <html> e o token resolvido, não pixel. */
const palette = (page: Page) => page.evaluate(() => document.documentElement.dataset.palette ?? null);
const abyss = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--g-abyss').trim());
const landingBg = (page: Page) => page.getByTestId('landing').evaluate((el) => getComputedStyle(el).backgroundColor);
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('sdq-user-preferences') ?? '{}').palette ?? null);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
});

test('landing: escolher Pergaminho pelo topo troca o fundo, grava e volta depois de recarregar', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/');
  const btn = page.getByTestId('landing-palette-open');
  await expect(btn).toBeVisible();
  const before = await landingBg(page);
  await btn.click();
  await expect(page.getByTestId('palette-popover')).toBeVisible();
  await expect(page.locator('[data-palette-choice="amethyst"]')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('palette-choice-parchment').click();
  await expect.poll(() => palette(page)).toBe('parchment');
  expect(await abyss(page)).toBe('#ebe2cd');
  await expect.poll(() => landingBg(page)).not.toBe(before);
  expect(await stored(page)).toBe('parchment');
  await expect(btn).toBeFocused();

  await page.reload();
  expect(await palette(page)).toBe('parchment');
  expect(await abyss(page)).toBe('#ebe2cd');
});

test('/en e teclado: seta abre, seta anda, Esc fecha sem gravar e devolve o foco', async ({ page }) => {
  await page.goto('/en');
  const btn = page.getByTestId('landing-palette-open');
  await expect(btn).toHaveAttribute('aria-label', 'Change the color palette');
  await btn.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('palette-popover')).toContainText('Amethyst');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => palette(page)).toBe('ember');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('palette-popover')).toHaveCount(0);
  await expect.poll(() => palette(page)).toBeNull();
  expect(await stored(page)).toBeNull();
  await expect(btn).toBeFocused();
});

test('/play: a escolha no Quadro é a mesma das Configurações', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/play');
  const btn = page.getByTestId('library-palette-open');
  await expect(btn).toBeVisible();
  await expect(page.getByTestId('library-ultimatum')).toBeVisible();
  await btn.click();
  await page.getByTestId('palette-choice-frost').click();
  await expect.poll(() => palette(page)).toBe('frost');
  expect(await abyss(page)).toBe('#05090e');

  await page.getByTestId('library-sandbox-cta').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('settings-open').click();
  await expect(page.getByTestId('settings-palette-frost')).toBeChecked();
});

test('/play?ultimato=daily: a corrida aberta por link também tem o botão da paleta no topo', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-ultimato-intro-count', '99'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/play?ultimato=daily');
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__?.phase ?? null)).toBe('canvas');
  const btn = page.getByTestId('run-palette-open');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveAttribute('aria-label', 'Trocar a paleta de cores');
  await btn.click();
  await page.getByTestId('palette-choice-parchment').click();
  await expect.poll(() => palette(page)).toBe('parchment');
  expect(await stored(page)).toBe('parchment');
  await expect(btn).toBeFocused();
});

for (const path of ['/termos', '/404.html', '/runas', '/runas/pub_sub']) {
  test(`${path}: botão da paleta no topo, escolha gravada vale depois de recarregar`, async ({ page }) => {
    await page.goto(path);
    const btn = page.locator('.pg-top [data-palette-open]');
    await expect(btn).toBeVisible();
    await btn.click();
    await page.getByTestId('palette-choice-parchment').click();
    await expect.poll(() => palette(page)).toBe('parchment');
    expect(await stored(page)).toBe('parchment');
    await page.reload();
    expect(await palette(page)).toBe('parchment');
    expect(await abyss(page)).toBe('#ebe2cd');
  });
}
