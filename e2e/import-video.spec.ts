import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

/** Import de YAML (AD-173) e vídeo vertical (AD-175): estado no ArchitectureGraph e no __GAME_STATE__, não pixel. */
const COMPOSE = `services:
  proxy:
    image: nginx:1.25
    ports: ["80:80"]
    depends_on: [api]
  api:
    build: ./api
    deploy:
      replicas: 3
    environment:
      DATABASE_URL: postgres://app@db:5432/app
      CACHE_URL: redis://cache:6379
  db:
    image: postgres:16
  cache:
    image: redis:7
  mystery:
    image: acme/mystery:1
`;

const graph = (page: Page) =>
  page.evaluate(() => {
    const g = window.__GAME_STATE__.graph;
    const label = new Map(g.nodes.map((n) => [n.id, n.label]));
    return {
      nodes: g.nodes.map((n) => ({ type: n.type, label: n.label, replicas: n.replicas ?? 1 })),
      edges: g.edges.map((e) => `${label.get(e.from)} -> ${label.get(e.to)}`).sort(),
    };
  });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
});

test('colar um compose no Laboratório monta as runas, réplicas e setas no canvas', { tag: '@smoke' }, async ({ page }) => {
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('import-yaml').click();
  const dialog = page.getByTestId('import-yaml-dialog');
  await expect(dialog).toBeVisible();
  await page.getByTestId('import-yaml-text').fill(COMPOSE);
  await expect(page.getByTestId('import-yaml-preview')).toContainText('6');
  await expect(page.getByTestId('import-yaml-warning')).toContainText('mystery');
  await expect(dialog).not.toContainText(/nginx|postgres|redis/i);
  await page.getByTestId('import-yaml-apply').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('import-yaml-done')).toBeVisible();

  const g = await graph(page);
  expect(g.nodes).toEqual(
    expect.arrayContaining([
      { type: 'client_web', label: 'Usuários', replicas: 1 },
      { type: 'reverse_proxy', label: 'proxy', replicas: 1 },
      { type: 'app_server', label: 'api', replicas: 3 },
      { type: 'sql_db', label: 'db', replicas: 1 },
      { type: 'cache_redis', label: 'cache', replicas: 1 },
      { type: 'app_server', label: 'mystery', replicas: 1 },
    ]),
  );
  expect(g.edges).toEqual(['Usuários -> proxy', 'api -> cache', 'api -> db', 'proxy -> api']);
  await expect(page.locator('.sdq-node')).toHaveCount(6);

  await page.keyboard.press('Control+z');
  await expect.poll(() => graph(page).then((x) => x.nodes.length)).toBe(0);
});

test('YAML quebrado mostra a linha e não deixa montar', async ({ page }) => {
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('import-yaml').click();
  await page.getByTestId('import-yaml-text').fill('services:\n  api:\n    image: [a, b\n');
  await expect(page.getByTestId('import-yaml-error')).toContainText('3');
  await expect(page.getByTestId('import-yaml-apply')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('import-yaml-dialog')).toHaveCount(0);
});

test('Vídeo vertical gera um arquivo de vídeo com duração', async ({ page }) => {
  test.setTimeout(120_000);
  test.skip(!(await page.evaluate(() => typeof MediaRecorder !== 'undefined')), 'navegador sem MediaRecorder: coberto pelo teste do aviso');
  await page.evaluate(() =>
    (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__.setGraph({
      nodes: [
        { id: 'c', type: 'client_web', label: 'Usuários', position: { x: 0, y: 0 }, replicas: 1 },
        { id: 'lb', type: 'load_balancer', label: 'LB', position: { x: 300, y: 0 }, replicas: 1 },
        { id: 'app', type: 'app_server', label: 'API', position: { x: 600, y: 0 }, replicas: 2 },
        { id: 'db', type: 'sql_db', label: 'Pedidos', position: { x: 900, y: 0 }, replicas: 1 },
      ],
      edges: [
        { id: 'e1', from: 'c', to: 'lb', direction: 'forward' },
        { id: 'e2', from: 'lb', to: 'app', direction: 'forward' },
        { id: 'e3', from: 'app', to: 'db', direction: 'forward' },
      ],
      simulation: (window as unknown as { __BLUEPRINT__: { getGraph(): { simulation: unknown } } }).__BLUEPRINT__.getGraph().simulation,
    }),
  );
  await page.getByTestId('canvas-more').click();
  const downloading = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByTestId('video-export').click();
  await expect(page.getByTestId('video-export')).toHaveAttribute('aria-busy', 'true');
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^systems-grimoire-\d{4}-\d{2}-\d{2}\.(webm|mp4)$/);
  const state = await page.evaluate(() => window.__GAME_STATE__.videoExport);
  expect(state).toMatchObject({ status: 'done' });
  expect(state!.bytes).toBeGreaterThan(10_000);
  expect(state!.durationMs).toBeGreaterThan(8_000);
  expect(state!.mimeType).toMatch(/^video\/(webm|mp4)$/);
  await expect(page.getByTestId('video-export-ready')).toBeVisible();

  const bytes = await readFile((await download.path())!);
  const seconds = await page.evaluate(
    async ({ b64, type }) => {
      const bin = atob(b64);
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const video = document.createElement('video');
      video.muted = true;
      video.src = URL.createObjectURL(new Blob([buf], { type }));
      await new Promise((resolve, reject) => {
        video.onloadedmetadata = resolve;
        video.onerror = reject;
      });
      if (!Number.isFinite(video.duration)) {
        await new Promise((resolve) => {
          video.ondurationchange = () => Number.isFinite(video.duration) && resolve(null);
          video.currentTime = 1e9;
        });
      }
      return { duration: video.duration, width: video.videoWidth, height: video.videoHeight };
    },
    { b64: bytes.toString('base64'), type: state!.mimeType },
  );
  expect(seconds.duration).toBeGreaterThan(0);
  expect([seconds.width, seconds.height]).toEqual([1080, 1920]);
});

test('sem MediaRecorder (WebKit do Linux, Safari antigo) o clique diz que este navegador não grava vídeo, sem falhar calado', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'MediaRecorder', { value: undefined, configurable: true });
  });
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await page.evaluate(() =>
    (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void } }).__BLUEPRINT__.setGraph({
      nodes: [{ id: 'app', type: 'app_server', label: 'API', position: { x: 0, y: 0 }, replicas: 1 }],
      edges: [],
    }),
  );
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('video-export').click();
  await expect(page.getByTestId('video-export-failed')).toContainText('não grava vídeo do canvas');
  expect(await page.evaluate(() => window.__GAME_STATE__.videoExport?.status)).toBe('unsupported');
  await expect(page.getByTestId('video-export')).not.toHaveAttribute('aria-busy', 'true');
});
