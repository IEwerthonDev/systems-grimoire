import { expect, test, type Page } from '@playwright/test';

/** Paletas (AD-144): estado no <html> e o token resolvido no fundo do canvas, não pixel. */
const PARCHMENT_ABYSS = '#ebe2cd';
const AMETHYST_ABYSS = '#0a0810';
const EMBER_ABYSS = '#100708';
const FROST_ABYSS = '#05090e';
const SEPIA_ABYSS = '#e4d5bb';

const rgb = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

const palette = (page: Page) => page.evaluate(() => document.documentElement.dataset.palette ?? null);
const canvasBg = (page: Page) => page.getByTestId('blueprint-canvas').evaluate((el) => getComputedStyle(el).backgroundColor);

async function openLab(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
}

async function openSettings(page: Page): Promise<void> {
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('settings-open').click();
  await expect(page.getByTestId('settings-palette')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
});

test('Pergaminho escolhida no Laboratório troca ao vivo e volta depois de recarregar', { tag: '@smoke' }, async ({ page }) => {
  await openLab(page);
  expect(await canvasBg(page)).toBe(rgb(AMETHYST_ABYSS));
  await openSettings(page);
  await page.locator('[data-palette-option="parchment"]').click();
  await expect.poll(() => palette(page)).toBe('parchment');
  await expect.poll(() => canvasBg(page)).toBe(rgb(PARCHMENT_ABYSS));
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light');

  await page.reload();
  await expect(page.getByTestId('blueprint-canvas')).toBeVisible();
  expect(await palette(page)).toBe('parchment');
  await expect.poll(() => canvasBg(page)).toBe(rgb(PARCHMENT_ABYSS));
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sdq-user-preferences') ?? '{}').palette)).toBe('parchment');
});

test('o seletor anda com as setas do teclado e o modo daltônico liga junto com a paleta', async ({ page }) => {
  await openLab(page);
  await openSettings(page);
  await page.getByTestId('settings-palette-obsidian').check();
  await page.getByTestId('settings-palette-obsidian').focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => palette(page)).toBe('vigil');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => palette(page)).toBe('obsidian');
  await page.getByTestId('settings-cvd-toggle').check();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.states)).toBe('cvd');
  const ok = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--g-ok').trim());
  expect(ok).toBe('#5cc8ff');
});

test('Ctrl+K troca a paleta pelo nome', async ({ page }) => {
  await openLab(page);
  await page.getByTestId('blueprint-canvas').click({ position: { x: 20, y: 20 } });
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Vigília');
  await page.keyboard.press('Enter');
  await expect.poll(() => palette(page)).toBe('vigil');
});

test('com prefers-contrast: more e sem escolha, entra a Obsidiana', async ({ page }) => {
  await page.emulateMedia({ contrast: 'more' } as Parameters<Page['emulateMedia']>[0]);
  await openLab(page);
  expect(await palette(page)).toBeNull();
  expect(await canvasBg(page)).toBe(rgb('#000000'));
});

test('o link compartilhado usa a paleta de quem vê', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-user-preferences', JSON.stringify({ palette: 'parchment' })));
  await page.route('**/api/share?slug=*', (route) =>
    route.fulfill({
      json: {
        slug: 'abcDEF12',
        design: { v: 1, problemId: 'url-shortener', title: 'Link do e2e', graph: { nodes: [{ id: 'c', type: 'client_web', label: 'Web', position: { x: 0, y: 0 } }], edges: [] } },
      },
    }),
  );
  await page.goto('/play?d=abcDEF12');
  await expect(page.getByTestId('shared-view')).toBeVisible();
  expect(await palette(page)).toBe('parchment');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--g-abyss').trim())).toBe(PARCHMENT_ABYSS);
});

test('uma paleta nova (Brasa) vem do seletor em grupos, pela busca, e fica depois de recarregar', async ({ page }) => {
  await openLab(page);
  await openSettings(page);
  await expect(page.locator('[data-palette-group]')).toHaveCount(3);
  await page.getByTestId('settings-palette-search').fill('bras');
  await expect(page.locator('[data-palette-option]:visible')).toHaveCount(1);
  await page.locator('[data-palette-option="ember"]').click();
  await expect.poll(() => palette(page)).toBe('ember');
  await expect.poll(() => canvasBg(page)).toBe(rgb(EMBER_ABYSS));
  await page.reload();
  await expect(page.getByTestId('blueprint-canvas')).toBeVisible();
  expect(await palette(page)).toBe('ember');
  await expect.poll(() => canvasBg(page)).toBe(rgb(EMBER_ABYSS));
});

test('passar o mouse num cartão mostra a paleta sem gravar; sair volta', async ({ page }) => {
  await openLab(page);
  await openSettings(page);
  await page.locator('[data-palette-option="sepia"]').hover();
  await expect.poll(() => palette(page)).toBe('sepia');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sdq-user-preferences') ?? '{}').palette ?? null)).toBeNull();
  await page.getByTestId('settings-panel').locator('.sdq-settings-panel__row').first().hover();
  await expect.poll(() => palette(page)).toBeNull();
  expect(await canvasBg(page)).toBe(rgb(AMETHYST_ABYSS));
});

test('seguir o sistema: a escura no modo escuro, a clara no claro, trocando ao vivo', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openLab(page);
  await openSettings(page);
  await page.getByTestId('settings-system-toggle').check();
  await page.getByTestId('settings-system-dark').selectOption('frost');
  await page.getByTestId('settings-system-light').selectOption('sepia');
  await expect.poll(() => palette(page)).toBe('frost');
  await expect.poll(() => canvasBg(page)).toBe(rgb(FROST_ABYSS));
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => palette(page)).toBe('sepia');
  await expect.poll(() => canvasBg(page)).toBe(rgb(SEPIA_ABYSS));
  await page.reload();
  await expect(page.getByTestId('blueprint-canvas')).toBeVisible();
  expect(await palette(page)).toBe('sepia');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sdq-user-preferences') ?? '{}'))).toMatchObject({ paletteMode: 'system', systemDark: 'frost', systemLight: 'sepia' });
});

test('tamanho do texto 125 % cresce o painel sem rolagem lateral e volta antes do primeiro paint', async ({ page }) => {
  await openLab(page);
  await openSettings(page);
  const zoomOf = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).zoom);
  expect(await zoomOf('.sdq-settings-panel > *')).toBe('1');
  await page.getByTestId('settings-text-scale-select').selectOption('125');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.textScale)).toBe('125');
  expect(await zoomOf('.sdq-settings-panel > *')).toBe('1.25');
  expect(await zoomOf('.sdq-cv-panel__body > *')).toBe('1.25');
  expect(await page.getByTestId('blueprint-canvas').evaluate((el) => getComputedStyle(el).zoom)).toBe('1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.reload();
  await expect(page.getByTestId('blueprint-canvas')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.dataset.textScale)).toBe('125');
});

test('grade do canvas oculta e brilho suave valem na hora e depois de recarregar', async ({ page }) => {
  await openLab(page);
  const grid = () => page.getByTestId('blueprint-canvas').evaluate((el) => getComputedStyle(el).getPropertyValue('--sdq-canvas-grid').trim());
  const glow = () => page.evaluate(() => Number(getComputedStyle(document.documentElement).getPropertyValue('--g-glow').trim()));
  expect(await grid()).not.toBe('transparent');
  expect(await glow()).toBe(1);
  await openSettings(page);
  await page.getByTestId('settings-grid-select').selectOption('hidden');
  await page.getByTestId('settings-glow-select').selectOption('soft');
  await expect.poll(grid).toBe('transparent');
  await expect.poll(glow).toBe(0.25);
  await page.reload();
  await expect(page.getByTestId('blueprint-canvas')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.dataset.grid)).toBe('hidden');
  expect(await grid()).toBe('transparent');
  expect(await glow()).toBe(0.25);
});

test('Surpreenda-me troca para outra paleta e Ctrl+K lista todas', async ({ page }) => {
  await openLab(page);
  await openSettings(page);
  await page.getByTestId('settings-palette-surprise').click();
  await expect.poll(() => palette(page)).not.toBeNull();
  expect(await palette(page)).not.toBe('amethyst');
  await page.keyboard.press('Escape');
  await page.getByTestId('blueprint-canvas').click({ position: { x: 20, y: 20 } });
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Paleta:');
  const names = await page.locator('.sdq-cmd__item').allTextContents();
  expect(names.filter((n) => n.includes('Paleta:')).length).toBeGreaterThanOrEqual(18);
});

test('ao abrir as Configurações, a paleta escolhida aparece na grade sem precisar rolar', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-user-preferences', JSON.stringify({ palette: 'snowfall' })));
  await openLab(page);
  await openSettings(page);
  await expect(page.locator('[data-palette-option="snowfall"]')).toBeInViewport({ ratio: 0.9 });
  expect(await page.getByTestId('settings-palette-scroll').evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});
