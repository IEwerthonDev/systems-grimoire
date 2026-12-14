import { expect, test, type Page } from '@playwright/test';

/** Notas do canvas e tour do link (AD-126). `/api/share*` mockado como no share-link.spec. */
const SLUG = 'notES126';

const graph = {
  nodes: [
    { id: 'c', type: 'client_web', label: 'Usuários', position: { x: 0, y: 0 } },
    { id: 'l', type: 'load_balancer', label: 'Balanceador', position: { x: 300, y: 0 } },
    { id: 'a', type: 'app_server', label: 'API', position: { x: 600, y: 0 } },
  ],
  edges: [
    { id: 'e1', from: 'c', to: 'l', direction: 'forward' },
    { id: 'e2', from: 'l', to: 'a', direction: 'forward' },
  ],
};
const notes = [
  { id: 'n1', anchor: { kind: 'free' }, text: '**Aviso:** nota solta, sem posição.' },
  { id: 'n2', anchor: { kind: 'node', id: 'l' }, text: '- balanceia\n- [doc](https://example.com/doc)' },
  { id: 'n3', anchor: { kind: 'edge', id: 'e2' }, text: 'Conexão da API <script>alert(1)</script>' },
];
const design = { v: 1, problemId: 'url-shortener', title: 'Notas do e2e', graph, notes };

type Box = { x: number; y: number; width: number; height: number };

async function mockShared(page: Page): Promise<void> {
  await page.route('**/api/share?slug=*', (route) => route.fulfill({ json: { slug: SLUG, design } }));
}

async function noHorizontalScroll(page: Page): Promise<void> {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll).toBeLessThanOrEqual(width);
}

/** Um ponto do canvas sem peça, conexão, nota nem painel por cima. */
async function emptyCanvasPoint(page: Page): Promise<{ x: number; y: number }> {
  const point = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="blueprint-canvas"]')!;
    for (let y = window.innerHeight - 120; y > 80; y -= 37) {
      for (let x = 260; x < window.innerWidth - 80; x += 41) {
        const el = document.elementFromPoint(x, y);
        if (!el || !root.contains(el)) continue;
        if (el.closest('.sdq-node, [data-edge-id], .sdq-note, .sdq-blueprint-zoom, svg')) continue;
        return { x, y };
      }
    }
    return null;
  });
  expect(point).not.toBeNull();
  return point!;
}

/** Caixa que envolve todas as peças desenhadas no canvas. */
async function drawingBox(page: Page): Promise<{ top: number; bottom: number; left: number; right: number }> {
  return page.evaluate(() => {
    const rects = [...document.querySelectorAll('.sdq-node')].map((el) => el.getBoundingClientRect());
    return {
      top: Math.min(...rects.map((r) => r.top)),
      bottom: Math.max(...rects.map((r) => r.bottom)),
      left: Math.min(...rects.map((r) => r.left)),
      right: Math.max(...rects.map((r) => r.right)),
    };
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
});

test('cria nota solta e presa, a nota acompanha a peça, desfazer volta e o Compartilhar manda as notas', { tag: '@smoke' }, async ({ page }) => {
  let posted: { notes?: Array<{ anchor: { kind: string; id?: string }; text: string }>; graph?: { nodes: unknown[] } } | null = null;
  await page.route('**/api/share', async (route) => {
    posted = route.request().postDataJSON() as typeof posted;
    await route.fulfill({ status: 201, json: { slug: SLUG, url: `https://systems-grimoire.vercel.app/d/${SLUG}` } });
  });
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect(page.getByTestId('sim-start')).toBeVisible();
  await page.evaluate((g) => (window as unknown as { __BLUEPRINT__: { setGraph(x: unknown): void } }).__BLUEPRINT__.setGraph(g), graph);
  await expect(page.locator('.sdq-node')).toHaveCount(3);
  /* setGraph não move a câmera: F enquadra o desenho na área livre (fora do Grimório e do painel da direita) */
  await page.keyboard.press('f');
  await expect(page.locator('.sdq-blueprint-world--slide')).toHaveCount(0);

  // solta: N sem seleção, clique no canvas, escreve e salva
  await page.keyboard.press('n');
  await expect(page.getByTestId('note-place-hint')).toBeVisible();
  const spot = await emptyCanvasPoint(page);
  await page.mouse.click(spot.x, spot.y);
  await page.getByTestId('canvas-note-editor').fill('**solta** aqui');
  await page.getByTestId('canvas-note-save').click();
  await expect(page.getByTestId('canvas-note')).toHaveCount(1);
  await expect(page.getByTestId('canvas-note').locator('strong')).toHaveText('solta');
  let state = await page.evaluate(() => window.__GAME_STATE__.notes);
  expect(state).toHaveLength(1);
  expect(state![0]!.anchor.kind).toBe('free');

  // presa: seleciona a peça e usa o botão Nota (a ferramenta da barra)
  /* a nota salva traz a câmera até ela e a API pode parar atrás do painel da direita: enquadra de novo */
  await expect(page.locator('.sdq-blueprint-world--slide')).toHaveCount(0);
  await page.keyboard.press('f');
  await page.getByTestId('blueprint-node-a').click({ position: { x: 60, y: 20 } });
  await page.getByTestId('canvas-note-tool').click();
  await page.getByTestId('canvas-note-editor').fill('API presa');
  await page.getByTestId('canvas-note-editor').press('Control+Enter');
  await expect(page.getByTestId('canvas-note')).toHaveCount(2);
  state = await page.evaluate(() => window.__GAME_STATE__.notes);
  expect(state![1]).toMatchObject({ anchor: { kind: 'node', id: 'a' }, text: 'API presa' });

  // mover a peça: a nota presa anda junto, a solta fica
  const pinned = page.locator(`[data-note-id="${state![1]!.id}"]`);
  const free = page.locator(`[data-note-id="${state![0]!.id}"]`);
  const card = page.getByTestId('blueprint-node-a');
  /* a nota nova fora da área livre traz a câmera (deslize de 260 ms): mede depois que ela para */
  await expect(page.locator('.sdq-blueprint-world--slide')).toHaveCount(0);
  const [noteBefore, freeBefore, cardBefore] = [(await pinned.boundingBox())!, (await free.boundingBox())!, (await card.boundingBox())!];
  await page.mouse.move(cardBefore.x + 60, cardBefore.y + 20);
  await page.mouse.down();
  await page.mouse.move(cardBefore.x + 100, cardBefore.y + 90, { steps: 6 });
  await page.mouse.up();
  const [noteAfter, freeAfter, cardAfter] = [(await pinned.boundingBox())!, (await free.boundingBox())!, (await card.boundingBox())!];
  expect(Math.abs(cardAfter.y - cardBefore.y)).toBeGreaterThan(30);
  expect(Math.abs(noteAfter.x - noteBefore.x - (cardAfter.x - cardBefore.x))).toBeLessThan(2);
  expect(Math.abs(noteAfter.y - noteBefore.y - (cardAfter.y - cardBefore.y))).toBeLessThan(2);
  expect(freeAfter).toEqual(freeBefore);

  // apagar a nota e desfazer (o arraste pode levar a nota para trás do painel da direita: enquadra antes)
  await page.keyboard.press('f');
  await expect(page.locator('.sdq-blueprint-world--slide')).toHaveCount(0);
  await pinned.getByTestId('canvas-note-delete').click();
  await expect(page.getByTestId('canvas-note')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('canvas-note')).toHaveCount(2);

  // o rascunho local guarda as notas
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sdq-draft') ?? 'null')?.notes?.length ?? null)).toBe(2);

  // Compartilhar manda as notas no POST
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('share-design').click();
  await expect(page.getByTestId('share-link-ready')).toBeVisible();
  expect(posted!.notes).toHaveLength(2);
  expect(posted!.notes![1]!.anchor).toMatchObject({ kind: 'node', id: 'a' });
  expect(posted!.graph!.nodes).toHaveLength(3);
});

test('nota ao clicar numa peça (AD-168): com a ferramenta Nota o clique prende a nota, de novo abre a mesma; no link a peça abre o leitor', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect(page.getByTestId('sim-start')).toBeVisible();
  await page.evaluate((g) => (window as unknown as { __BLUEPRINT__: { setGraph(x: unknown): void } }).__BLUEPRINT__.setGraph(g), graph);
  await expect(page.locator('.sdq-node')).toHaveCount(3);
  await page.keyboard.press('f');
  await expect(page.locator('.sdq-blueprint-world--slide')).toHaveCount(0);

  // clique comum só seleciona
  await page.getByTestId('blueprint-node-l').click({ position: { x: 60, y: 20 } });
  await expect(page.getByTestId('canvas-note-editor')).toHaveCount(0);

  // N com nada selecionado arma a ferramenta; o clique na peça prende a nota nela
  const spot = await emptyCanvasPoint(page);
  await page.mouse.click(spot.x, spot.y);
  await page.getByTestId('canvas-note-tool').click();
  await expect(page.getByTestId('note-place-hint')).toContainText(/peça ou conexão/);
  await page.getByTestId('blueprint-node-l').click({ position: { x: 60, y: 20 } });
  await expect(page.getByTestId('note-place-hint')).toBeHidden();
  await page.getByTestId('canvas-note-editor').fill('Balanceia por sessão');
  await page.getByTestId('canvas-note-save').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.notes)).toMatchObject([{ anchor: { kind: 'node', id: 'l' }, text: 'Balanceia por sessão' }]);
  const pos = await page.evaluate(() => window.__GAME_STATE__.graph.nodes.find((n) => n.id === 'l')!.position);

  // de novo: abre a mesma nota, não cria outra, e a peça não sai do lugar
  await expect(page.locator('.sdq-blueprint-world--slide')).toHaveCount(0);
  const spot2 = await emptyCanvasPoint(page);
  await page.mouse.click(spot2.x, spot2.y);
  await page.getByTestId('canvas-note-tool').click();
  await page.getByTestId('blueprint-node-l').click({ position: { x: 60, y: 20 } });
  await expect(page.getByTestId('canvas-note-editor')).toHaveValue('Balanceia por sessão');
  await page.getByTestId('canvas-note-editor').press('Escape');
  expect(await page.evaluate(() => window.__GAME_STATE__.notes?.length)).toBe(1);
  expect(await page.evaluate(() => window.__GAME_STATE__.graph.nodes.find((n) => n.id === 'l')!.position)).toEqual(pos);
});

test('no link só-leitura, clicar na peça com nota abre o leitor nela (AD-168)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockShared(page);
  await page.goto(`/play?d=${SLUG}`);
  await expect(page.getByTestId('shared-view')).toBeVisible();
  await expect(page.getByTestId('note-marker')).toHaveCount(3);
  await page.getByTestId('blueprint-node-a').click({ position: { x: 60, y: 20 } });
  await expect(page.getByTestId('note-reader')).toBeHidden();
  await page.getByTestId('blueprint-node-l').click({ position: { x: 60, y: 20 } });
  await expect(page.getByTestId('note-reader')).toBeVisible();
  await expect(page.getByTestId('note-reader-count')).toHaveText('2 / 3');
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.tour?.noteId)).toBe('n2');
});

test('?d= mostra marcadores numerados; o tour centraliza cada nota e o fork leva as notas', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockShared(page);
  await page.goto(`/play?d=${SLUG}`);
  await expect(page.getByTestId('shared-view')).toBeVisible();
  const markers = page.getByTestId('note-marker');
  await expect(markers).toHaveText(['1', '2', '3']);
  await expect(page.getByTestId('canvas-note')).toHaveCount(0);
  expect(await page.evaluate(() => window.__GAME_STATE__.tour)).toEqual({ open: false, index: 0, total: 3, noteId: null });

  /** O marcador da nota aberta fica perto do meio da área que o painel e o leitor deixam livre. */
  const centred = async (noteId: string): Promise<void> => {
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.tour?.noteId)).toBe(noteId);
    await expect
      .poll(async () => {
        const m = (await page.locator(`[data-testid="note-marker"][data-note-id="${noteId}"]`).boundingBox()) as Box;
        const panel = (await page.getByTestId('shared-view').boundingBox()) as Box;
        const reader = (await page.getByTestId('note-reader').boundingBox()) as Box;
        const cx = m.x + m.width / 2;
        const cy = m.y + m.height / 2;
        const left = panel.x + panel.width;
        const top = reader.y + reader.height;
        return Math.abs(cx - (left + 1440) / 2) < 40 && Math.abs(cy - (top + 900) / 2) < 40;
      })
      .toBe(true);
  };

  await page.getByTestId('shared-tour').click();
  await expect(page.getByTestId('note-reader')).toBeVisible();
  await expect(page.getByTestId('note-reader-count')).toHaveText('1 / 3');
  await expect(page.getByTestId('note-reader-body').locator('strong')).toHaveText('Aviso:');
  await page.getByTestId('note-reader-next').click();
  await expect(page.getByTestId('note-reader-count')).toHaveText('2 / 3');
  await centred('n2');
  await expect(page.getByTestId('note-reader-body').locator('a')).toHaveAttribute('rel', 'noopener noreferrer');
  await page.getByTestId('note-reader-next').click();
  await centred('n3');
  await expect(page.getByTestId('note-reader-body')).toContainText('<script>alert(1)</script>');
  await expect(page.getByTestId('note-reader-next')).toBeDisabled();
  await page.getByTestId('note-reader-prev').click();
  await centred('n2');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('note-reader')).toBeHidden();
  expect(await page.evaluate(() => window.__GAME_STATE__.tour?.open)).toBe(false);

  // clicar num marcador abre a nota dele
  await markers.nth(2).click();
  await expect(page.getByTestId('note-reader-count')).toHaveText('3 / 3');
  await page.getByTestId('note-reader-close').click();

  await page.getByTestId('shared-fork').click();
  await expect(page.getByTestId('shared-view')).toHaveCount(0);
  await expect(page.getByTestId('canvas-note')).toHaveCount(3);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.notes?.map((n) => n.id))).toEqual(['n1', 'n2', 'n3']);
});

for (const [width, height] of [
  [390, 844],
  [844, 390],
  [820, 1180],
  [1440, 900],
] as const) {
  test(`notas no link em ${width}×${height}: desenho livre do painel e da folha, marcadores ≥ 44 px, sem rolagem lateral`, { tag: '@smoke' }, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockShared(page);
    await page.goto(`/play?d=${SLUG}`);
    await expect(page.getByTestId('shared-view')).toBeVisible();
    await expect(page.getByTestId('note-marker')).toHaveCount(3);
    await noHorizontalScroll(page);
    const phone = width < 600 || height < 500;
    const panel = (await page.getByTestId('shared-view').boundingBox()) as Box;
    // o painel não cobre o desenho (no celular em pé ele é uma folha embaixo)
    await expect
      .poll(async () => {
        const d = await drawingBox(page);
        const overlapX = Math.min(d.right, panel.x + panel.width) - Math.max(d.left, panel.x);
        const overlapY = Math.min(d.bottom, panel.y + panel.height) - Math.max(d.top, panel.y);
        return overlapX <= 0 || overlapY <= 0;
      })
      .toBe(true);
    for (const marker of await page.getByTestId('note-marker').all()) {
      const b = (await marker.boundingBox()) as Box;
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    // AD-137: o que aparece do marcador (post-it ou ponto) nunca cobre o nome de uma peça
    await expect
      .poll(() =>
        page.evaluate(() => {
          const names = [...document.querySelectorAll('.sdq-node__label')].map((el) => el.getBoundingClientRect());
          return [...document.querySelectorAll<HTMLElement>('[data-testid="note-marker"]')].filter((m) => {
            const r = m.querySelector(m.classList.contains('sdq-note-marker--dot') ? '.sdq-note-dot' : '.sdq-postit')!.getBoundingClientRect();
            return names.some((n) => r.left < n.right - 1 && n.left < r.right - 1 && r.top < n.bottom - 1 && n.top < r.bottom - 1);
          }).length;
        }),
      )
      .toBe(0);

    await page.getByTestId('shared-tour').click();
    await expect(page.getByTestId('note-reader')).toBeVisible();
    await noHorizontalScroll(page);
    const reader = (await page.getByTestId('note-reader').boundingBox()) as Box;
    expect(reader.x).toBeGreaterThanOrEqual(0);
    expect(reader.x + reader.width).toBeLessThanOrEqual(width);
    expect(reader.y + reader.height).toBeLessThanOrEqual(height + 1);
    for (const id of ['note-reader-prev', 'note-reader-next', 'note-reader-close']) {
      const b = (await page.getByTestId(id).boundingBox()) as Box;
      expect(b.height, id).toBeGreaterThanOrEqual(44);
    }
    if (phone) {
      // a nota abre numa folha embaixo e a câmera reenquadra o desenho acima dela
      expect(reader.y + reader.height).toBeGreaterThanOrEqual(height - 1);
      await expect(page.getByTestId('shared-view')).toBeHidden();
      await page.getByTestId('note-reader-next').click();
      await expect(page.getByTestId('note-reader-count')).toHaveText('2 / 3');
      await expect
        .poll(async () => {
          const d = await drawingBox(page);
          const sheet = (await page.getByTestId('note-reader').boundingBox()) as Box;
          return d.top >= 0 && d.bottom <= sheet.y && d.left >= 0 && d.right <= width;
        })
        .toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('note-reader')).toBeHidden();
    await expect(page.getByTestId('shared-view')).toBeVisible();
  });
}

test('o canvas nunca rola: foco ou scrollIntoView fora da vista não desloca a câmera', async ({ page }) => {
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect(page.getByTestId('sim-start')).toBeVisible();
  await page.evaluate((g) => (window as unknown as { __BLUEPRINT__: { setGraph(x: unknown): void } }).__BLUEPRINT__.setGraph(g), graph);
  await expect(page.locator('.sdq-node')).toHaveCount(3);
  const card = page.getByTestId('blueprint-node-a');
  const before = (await card.boundingBox())!;
  const scroll = await page.evaluate(() => {
    const root = document.querySelector<HTMLElement>('[data-testid="blueprint-canvas"]')!;
    root.scrollTo(400, 200);
    document.querySelector('[data-testid="blueprint-node-a"]')!.scrollIntoView({ inline: 'start', block: 'start' });
    return { left: root.scrollLeft, top: root.scrollTop };
  });
  expect(scroll).toEqual({ left: 0, top: 0 });
  expect(await card.boundingBox()).toEqual(before);
});
