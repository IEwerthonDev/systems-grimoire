import { expect, test, type Page } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';
import { handleShareRequest } from '../server/src/share/http';
import { InMemoryShareStore } from '../server/src/share/store';
import { installLeakProbe, quiet, snapshot } from './leak-probe';

/**
 * Passeio por todas as trocas de tela numa aba só, com a horda rodando onde ela existe: missão → Quadro, Laboratório
 * (import YAML, vídeo vertical cortado no meio) → missão, entrevistador, Ultimato → Quadro, link `?d=`, duelo, landing e
 * volta, idioma e paleta trocados no meio da horda. Em cada volta ao Quadro: nenhum efeito, overlay ou timer sobrando, e
 * no fim zero erro de console e zero pageerror.
 */
const SLUG = 'abcDEF12';
const shared = {
  v: 1,
  problemId: 'url-shortener',
  title: 'Encurtador do passeio',
  graph: MISSION_FIXTURES['url-shortener/bad']!,
};
const COMPOSE = `services:
  api:
    image: acme/api:1
    ports: ["80:8080"]
    depends_on: [db]
  db:
    image: postgres:16
`;

/** Overlays de tela que não podem sobrar no Quadro depois de sair da sessão. */
const OVERLAYS = [
  'combat-intro',
  'settings-panel',
  'import-yaml-dialog',
  'video-export-ready',
  'live-interview-question',
  'rogue-hud',
  'shared-view',
  'duel-invite',
  'phase-back',
  'sim-controls',
  'ultimato-intro',
  'palette-popover',
].map((id) => `[data-testid="${id}"]`).join(', ');

async function routeApis(page: Page, store: InMemoryShareStore): Promise<void> {
  await page.route('**/api/share?slug=*', (route) => route.fulfill({ json: { slug: SLUG, design: shared } }));
  await page.route('**/api/share?duel=*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const res = await handleShareRequest(
      { method: req.method(), query: Object.fromEntries(url.searchParams), headers: { host: 'systems-grimoire.vercel.app' }, body: req.method() === 'POST' ? req.postDataJSON() : undefined },
      { store, assets: () => ({ wasm: new Uint8Array(), fonts: [] }) },
    );
    await route.fulfill({ status: res.status, contentType: 'application/json', body: JSON.stringify(res.body) });
  });
  await page.route('**/api/mentor', (route) => route.fulfill({ status: 503, json: { error: 'Service unavailable' } }));
}

async function canvas(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  const intro = page.getByTestId('combat-intro-close');
  if (await intro.isVisible().catch(() => false)) await intro.click();
}

async function horde(page: Page): Promise<void> {
  const start = page.getByTestId('sim-start');
  if ((await start.getAttribute('data-running')) !== 'true') await start.click();
  await expect.poll(async () => (await snapshot(page)).running).toBe(true);
}

async function home(page: Page): Promise<void> {
  await page.getByTestId('phase-back').click();
  await expect(page.getByTestId('problem-library')).toBeVisible();
}

test('passeio por todas as telas: nada sobra no Quadro, nenhum timer cresce, nenhum erro', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  /* "Failed to load resource" é o log do navegador para resposta 4xx/5xx da rede (o preview não tem servidor de /api), não erro de código */
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(`console: ${m.text()}`);
  });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    window.localStorage.setItem('sdq-intro-seen', '1');
    if (!window.localStorage.getItem('sdq-locale')) window.localStorage.setItem('sdq-locale', 'pt-BR');
    window.localStorage.setItem('sdq-ultimato-intro-count', '9');
    window.localStorage.setItem('sdq-e2e-wave-ms', '60000');
  });
  await installLeakProbe(page);
  await routeApis(page, new InMemoryShareStore());

  await page.goto('/');
  await page.getByTestId('landing-play-guest').click();
  await expect(page.getByTestId('problem-library')).toBeVisible();
  const base = await snapshot(page);
  const visited: string[] = [];
  const clean = async (where: string): Promise<void> => {
    visited.push(where);
    await quiet(page, 1600);
    const s = await snapshot(page);
    expect.soft({ where, running: s.running, fxNodes: s.fxNodes, fxState: s.fxState, orphans: s.orphans, boss: s.boss }).toEqual({ where, running: false, fxNodes: 0, fxState: false, orphans: 0, boss: false });
    expect.soft(await page.locator(OVERLAYS).count(), `${where}: overlay órfão`).toBe(0);
    expect.soft(s.intervals, `${where}: setInterval vivos`).toBeLessThanOrEqual(base.intervals);
    const sounds = s.sfx;
    await quiet(page, 1500);
    expect.soft((await snapshot(page)).sfx, `${where}: som depois de sair`).toBe(sounds);
  };

  /* 1. tutorial da F1 em combate; idioma e paleta trocados com a horda rodando */
  await page.getByTestId('problem-tutorial-url-shortener').click();
  await canvas(page);
  await horde(page);
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('settings-open').click();
  await page.getByTestId('settings-locale-select').selectOption('en');
  await page.locator('[data-palette-option="parchment"]').click();
  await page.getByTestId('settings-locale-select').selectOption('pt-BR');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await snapshot(page)).running).toBe(true);
  await home(page);
  await clean('missão → Quadro');

  /* 2. Laboratório: horda, import YAML, vídeo vertical cortado no meio → missão */
  await page.getByTestId('library-sandbox-cta').click();
  await canvas(page);
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('import-yaml').click();
  await page.getByTestId('import-yaml-text').fill(COMPOSE);
  await page.getByTestId('import-yaml-apply').click();
  await expect(page.getByTestId('import-yaml-dialog')).toHaveCount(0);
  await horde(page);
  if (await page.evaluate(() => typeof MediaRecorder !== 'undefined')) {
    await page.getByTestId('canvas-more').click();
    await page.getByTestId('video-export').click();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.videoExport?.status ?? null)).toBe('recording');
  }
  await home(page);
  await clean('Laboratório → Quadro');
  await page.getByTestId('problem-study-url-shortener').click();
  await canvas(page);
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['url-shortener/ok']!);

  /* 3. entrevistador ao vivo aberto, com a horda */
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('live-interview-open').click();
  await page.getByTestId('live-interview-start').click();
  await expect(page.getByTestId('live-interview-question')).toBeVisible();
  await horde(page);
  await home(page);
  await clean('missão com entrevistador → Quadro');

  /* 4. Ultimato com a onda ao vivo */
  await page.getByTestId('library-arena-ultimatum').click();
  const ultimato = await page.getByTestId('rogue-hud').waitFor({ timeout: 10_000 }).then(() => true, () => false);
  if (ultimato) {
    await page.getByTestId('rogue-start-wave').click();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.rogue?.live?.clock ?? 0), { timeout: 15_000 }).toBeGreaterThan(1);
    await home(page);
    await clean('Ultimato → Quadro');
  }

  /* 5. link só-leitura ?d= (a horda roda sozinha nele) e volta */
  await page.goto(`/play?d=${SLUG}`);
  await expect(page.getByTestId('shared-view')).toBeVisible();
  await expect.poll(async () => (await snapshot(page)).running).toBe(true);
  await page.getByTestId('shared-exit').click();
  await expect(page.getByTestId('problem-library')).toBeVisible();
  await clean('link ?d= → Quadro');

  /* 6. duelo aceito por link, com a horda, e volta */
  const slug = await page.evaluate(async (graph) => {
    const res = await fetch('/api/share?duel=new', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ v: 1, problemId: 'url-shortener', graph, name: 'Ana', player: 'a'.repeat(32), lang: 'pt-BR' }) });
    return ((await res.json()) as { slug: string }).slug;
  }, MISSION_FIXTURES['url-shortener/ok']!);
  await page.goto(`/play?duel=${slug}`);
  await expect(page.getByTestId('duel-invite')).toBeVisible();
  await canvas(page);
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['url-shortener/bad']!);
  await horde(page);
  await home(page);
  await clean('duelo → Quadro');

  /* 7. landing pelo logo do Quadro, voltar pelo navegador e entrar de novo */
  await page.getByTestId('library-brand').click();
  await expect(page.getByTestId('landing')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('problem-library')).toBeVisible();
  await clean('landing → Quadro');

  expect(visited.length).toBeGreaterThanOrEqual(ultimato ? 7 : 6);
  expect(errors).toEqual([]);
});
