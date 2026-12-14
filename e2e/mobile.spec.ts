import { expect, test, type Page } from '@playwright/test';

/**
 * MOBILE.md §6: runs in the six mobile projects of playwright.config.ts (portrait, landscape, tablet,
 * with touch). Each test reads the band from the viewport, so one file covers every size.
 */

type Band = 'portrait' | 'landscape' | 'desktop';

const band = (page: Page): Band => {
  const { width, height } = page.viewportSize()!;
  if (width > height && height <= 500) return 'landscape';
  return width <= 900 ? 'portrait' : 'desktop';
};

async function openMission(page: Page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('sdq-intro-seen', '1');
      window.localStorage.setItem('sdq-progress', JSON.stringify({ v: 2, quests: { 'url-shortener': { problemId: 'url-shortener', bestScore: 90, bestVerdict: 'PASS', bestXp: 90, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true } }, incidents: {}, achievements: {}, counters: { comparisons: 0, survivedEvents: [] } }));
    } catch {
      /* sandboxed frame */
    }
  });
  await page.goto('/play');
  await page.getByTestId('problem-study-rate-limiter').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  await expect(page.getByTestId('component-palette')).toBeAttached();
}

async function seed(page: Page) {
  await page.evaluate(() => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    bp.setGraph({
      nodes: [
        { id: 'c', type: 'client_web', label: 'Web', position: { x: 40, y: 200 }, replicas: 1 },
        { id: 'gw', type: 'api_gateway', label: 'Portão', position: { x: 300, y: 200 }, replicas: 2 },
        { id: 'app', type: 'app_server', label: 'App Server', position: { x: 560, y: 100 }, replicas: 2 },
        { id: 'cache', type: 'cache_redis', label: 'Redis', position: { x: 560, y: 320 }, replicas: 1 },
      ],
      edges: [
        { id: 'e1', from: 'c', to: 'gw', direction: 'forward' },
        { id: 'e2', from: 'gw', to: 'app', direction: 'forward' },
        { id: 'e3', from: 'gw', to: 'cache', direction: 'forward' },
      ],
      simulation: bp.getGraph().simulation,
    });
  });
}

/** Same rules as docs/design/tools/mobile/audit.cjs, outside the canvas world. */
async function audit(page: Page) {
  return page.evaluate(() => {
    const vis = (el: Element) => {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !el.closest('[aria-hidden="true"]');
    };
    const small: string[] = [];
    for (const el of document.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea, [role="tab"], [role="button"]')) {
      if (!vis(el) || el.closest('.sdq-blueprint-world, svg')) continue;
      const r = el.getBoundingClientRect();
      const inlineLink = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
      if ((r.width < 43.5 || r.height < 43.5) && !inlineLink) small.push(`${el.getAttribute('aria-label') ?? el.textContent?.trim()} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    const tiny: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent?.trim() || !vis(el) || el.closest('svg, .sdq-blueprint-world, script, style')) continue;
      if (parseFloat(getComputedStyle(el).fontSize) < 12) tiny.push(n.textContent.trim().slice(0, 20));
    }
    return { hscroll: document.scrollingElement!.scrollWidth > innerWidth + 1, small, tiny };
  });
}

test.describe('mobile canvas (MOBILE.md §6)', () => {
  test('AD-116: Diagnóstico do dia em pé enquadra o desenho todo acima do cartão', async ({ page }) => {
    test.skip(band(page) !== 'portrait', 'o cartão cobre o pé do canvas só em pé');
    await openMission(page);
    await page.goto('/play');
    await page.getByTestId('library-diagnosis-cta').click();
    const card = page.getByTestId('diagnosis-check');
    await expect(card).toBeVisible();
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const top = document.querySelector('[data-testid="diagnosis-check"]')!.getBoundingClientRect().top;
          const nodes = [...document.querySelectorAll('.sdq-node')].map((n) => n.getBoundingClientRect());
          return nodes.length > 0 && nodes.every((r) => r.bottom <= top && r.top >= 0);
        }),
      )
      .toBe(true);
  });

  test('AD-116: barra de vida legível no cartão durante a horda', async ({ page }) => {
    await openMission(page);
    await page.evaluate(() => {
      const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
      bp.setGraph({
        nodes: [
          { id: 'c', type: 'client_web', label: 'Web', position: { x: 40, y: 0 }, replicas: 1 },
          { id: 'db', type: 'sql_db', label: 'SQL', position: { x: 40, y: 300 }, replicas: 1 },
        ],
        edges: [{ id: 'e1', from: 'c', to: 'db', direction: 'forward' }],
        simulation: bp.getGraph().simulation,
      });
    });
    /* a medida da missão chega depois do desenho e a linha "segura N%" cresce o dock: o botão sobe ~30 px.
       Clicar antes disso acertava às vezes o botão de Carga embaixo e a horda não começava. */
    await expect(page.getByTestId('horde-life')).toBeVisible();
    await page.getByTestId('sim-start').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __BLUEPRINT__: { getGraph(): { simulation?: { running?: boolean } } } }).__BLUEPRINT__.getGraph().simulation?.running)).toBe(true);
    const hp = page.getByTestId('node-hp-db');
    await expect(hp).toBeVisible();
    await expect(hp).toHaveAttribute('data-tone', 'hot');
    /* barra e cartão medidos no mesmo quadro: um Enquadrar entre duas medidas mudaria o zoom de uma só */
    const { bar, card } = await page.evaluate(() => {
      const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
      return { bar: box('[data-testid="node-hp-db"] .sdq-node__hp-bar').toJSON() as DOMRect, card: box('[data-testid="blueprint-node-db"]').toJSON() as DOMRect };
    });
    expect(bar.height).toBeGreaterThanOrEqual(4);
    expect(bar.width).toBeGreaterThan(card.width * 0.5);
  });

  test('no horizontal scroll, every control ≥ 44px and no interface text under 12px', { tag: '@smoke' }, async ({ page }) => {
    await openMission(page);
    await seed(page);
    const r = await audit(page);
    expect(r.hscroll).toBe(false);
    expect(r.small).toEqual([]);
    expect(r.tiny).toEqual([]);
  });

  test('the layout follows the band: tab bar in portrait, hands on the sides lying down', { tag: '@smoke' }, async ({ page }) => {
    await openMission(page);
    const b = band(page);
    const vp = page.viewportSize()!;
    if (b === 'portrait') {
      await expect(page.getByTestId('canvas-tabbar')).toBeVisible();
      const labels = await page.getByTestId('canvas-tabbar').locator(':scope > button').allInnerTexts();
      expect(labels.map((l) => l.replace(/\d+(\/\d+)?$/, '').trim())).toEqual(['Componentes', 'Missão', 'Painéis', 'Desastre']);
      await expect(page.getByTestId('canvas-tabbar').getByTestId('submit-button')).toBeVisible();
    } else if (b === 'landscape') {
      await expect(page.getByTestId('canvas-land')).toBeVisible();
      await expect(page.getByTestId('canvas-tabbar')).toBeHidden();
      const canvas = (await page.getByTestId('blueprint-canvas').boundingBox())!;
      expect((canvas.width * canvas.height) / (vp.width * vp.height)).toBeGreaterThanOrEqual(0.6);
      const submit = (await page.getByTestId('canvas-rhand').getByTestId('submit-button').boundingBox())!;
      expect(submit.x).toBeGreaterThan(vp.width / 2);
      expect(submit.y).toBeGreaterThan(vp.height / 2);
    } else {
      await expect(page.getByTestId('canvas-hud')).toBeVisible();
      await expect(page.getByTestId('canvas-hand-hint')).toBeHidden();
    }
  });

  test('tapping a card opens the component panel and the card stays in the free part of the canvas', async ({ page }) => {
    test.skip(band(page) === 'desktop', 'desktop keeps the fixed Inspector');
    await openMission(page);
    await seed(page);
    await page.locator('[data-node-id="app"] .sdq-node__head').tap();
    const panel = page.getByTestId('canvas-panel');
    await expect(panel).toHaveAttribute('data-sheet-open', 'true');
    await expect(page.getByTestId('canvas-tab-inspector')).toHaveAttribute('aria-selected', 'true');
    // the sheet slides in and the canvas pans the card clear: wait for the settled geometry, not a fixed time
    const portrait = band(page) === 'portrait';
    await expect
      .poll(async () => {
        const node = (await page.locator('[data-node-id="app"]').boundingBox())!;
        const sheet = (await panel.boundingBox())!;
        const canvas = (await page.getByTestId('blueprint-canvas').boundingBox())!;
        return {
          clearOfSheet: portrait ? node.y + node.height <= sheet.y + 1 : node.x + node.width <= sheet.x + 1,
          insideCanvas: node.y >= canvas.y - 1,
        };
      })
      .toEqual({ clearOfSheet: true, insideCanvas: true });
  });

  test('Esc closes the Grimório sheet or drawer on touch', async ({ page }) => {
    test.skip(band(page) === 'desktop', 'desktop Grimório is a column');
    await openMission(page);
    const opener = band(page) === 'landscape' ? 'canvas-land-grimoire' : 'tabbar-components';
    await page.getByTestId(opener).tap();
    await expect(page.getByTestId('component-palette')).not.toHaveClass(/sdq-palette--collapsed/);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('component-palette')).toHaveClass(/sdq-palette--collapsed/);
  });

  test('a pending connection is cancelled by touch: Cancel button or a tap on empty canvas, no edge created', async ({ page }) => {
    await openMission(page);
    await seed(page);
    const linking = () => page.evaluate(() => window.__GAME_STATE__.canvasInteraction.linkingFromId);
    const edges = () => page.evaluate(() => window.__GAME_STATE__.graph.edges.length);
    const before = await edges();
    const hint = page.getByTestId('blueprint-link-hint');
    const cancel = page.getByTestId('blueprint-link-cancel');

    await page.locator('[data-node-id="app"] [data-handle="out"]').tap();
    await expect.poll(linking).toBe('app');
    await expect(hint).toBeVisible();
    await expect(hint).toContainText('Toque em outro componente pra conectar');
    await expect(hint).not.toContainText('Esc');
    const box = (await cancel.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await cancel.tap();
    await expect.poll(linking).toBeNull();
    await expect(hint).toBeHidden();
    expect(await edges()).toBe(before);

    await page.locator('[data-node-id="app"] [data-handle="out"]').tap();
    await expect.poll(linking).toBe('app');
    const empty = await page.evaluate(() => {
      const host = document.getElementById('blueprint-root')!;
      const r = host.getBoundingClientRect();
      for (let y = r.top + 20; y < r.bottom - 20; y += 16) {
        for (let x = r.left + 20; x < r.right - 20; x += 16) {
          const el = document.elementFromPoint(x, y) as HTMLElement | null;
          if (!el || !host.contains(el)) continue;
          if (el.closest('.sdq-node, [data-edge-id], .sdq-blueprint-zoom, .sdq-blueprint-link-hint, button, a, [role="button"]')) continue;
          return { x, y };
        }
      }
      return null;
    });
    expect(empty).not.toBeNull();
    await page.touchscreen.tap(empty!.x, empty!.y);
    await expect.poll(linking).toBeNull();
    expect(await edges()).toBe(before);
  });

  test('Back cancels a pending connection on touch and stays in the game', async ({ page }) => {
    await openMission(page);
    await seed(page);
    const url = page.url();
    await page.locator('[data-node-id="app"] [data-handle="out"]').tap();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.canvasInteraction.linkingFromId)).toBe('app');
    await page.goBack();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.canvasInteraction.linkingFromId)).toBeNull();
    expect(page.url()).toBe(url);
    await expect(page.getByTestId('component-palette')).toBeAttached();
  });

  test('rotating keeps selection, open panel, running simulation and camera, without reloading', async ({ page }) => {
    const start = page.viewportSize()!;
    test.skip(band(page) !== 'portrait' || start.width > 600, 'one rotation round trip is enough (phone in portrait)');
    await openMission(page);
    await seed(page);
    await page.evaluate(() => ((window as unknown as { __noReload: number }).__noReload = 1));
    await page.locator('[data-node-id="app"] .sdq-node__head').tap();
    await expect(page.getByTestId('canvas-panel')).toHaveAttribute('data-sheet-open', 'true');
    await page.getByTestId('sim-start').evaluate((el: HTMLElement) => el.click());
    const before = await page.evaluate(() => ({
      sel: (window as unknown as { __BLUEPRINT__: { getSelectedNodeId(): string | null } }).__BLUEPRINT__.getSelectedNodeId(),
      running: window.__GAME_STATE__.graph.simulation?.running,
      zoom: window.__GAME_STATE__.canvasView?.zoom,
    }));
    expect(before).toMatchObject({ sel: 'app', running: true });

    for (const size of [{ width: start.height, height: start.width }, start]) {
      await page.setViewportSize(size);
      // the rotation relayouts in place (no reload): wait until the new layout is applied, then compare
      await expect
        .poll(async () => {
          const state = await page.evaluate(() => ({
            marker: (window as unknown as { __noReload?: number }).__noReload,
            sel: (window as unknown as { __BLUEPRINT__: { getSelectedNodeId(): string | null } }).__BLUEPRINT__.getSelectedNodeId(),
            running: window.__GAME_STATE__.graph.simulation?.running,
            zoom: window.__GAME_STATE__.canvasView?.zoom,
            sheet: document.querySelector<HTMLElement>('[data-testid="canvas-panel"]')!.dataset.sheetOpen,
            tab: document.querySelector('[data-testid="canvas-tab-inspector"]')!.getAttribute('aria-selected'),
            layout: document.documentElement.dataset.layout,
          }));
          const node = (await page.locator('[data-node-id="app"]').boundingBox())!;
          const canvas = (await page.getByTestId('blueprint-canvas').boundingBox())!;
          const nodeInCanvas =
            node.x + node.width > canvas.x && node.x < canvas.x + canvas.width && node.y + node.height > canvas.y && node.y < canvas.y + canvas.height;
          return { ...state, nodeInCanvas };
        })
        .toEqual({
          marker: 1,
          sel: 'app',
          running: true,
          zoom: before.zoom,
          sheet: 'true',
          tab: 'true',
          layout: size.width > size.height ? 'landscape' : 'portrait',
          nodeInCanvas: true,
        });
    }
  });

  test('o desenho carregado cabe no canvas com as alças: nada fica embaixo do dock nem do topo', async ({ page }) => {
    await openMission(page);
    await seed(page);
    const canvas = page.getByTestId('blueprint-canvas');
    /* a câmera enquadra de novo quando o canvas encolhe logo depois (o dock cresce com o desenho): espera assentar */
    await expect
      .poll(async () => {
        const c = (await canvas.boundingBox())!;
        const parts = await page.locator('.sdq-node, .sdq-node [data-handle]').evaluateAll((els) =>
          els.filter((el) => (el as HTMLElement).offsetParent !== null).map((el) => {
            const r = el.getBoundingClientRect();
            return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
          }),
        );
        return parts.every((r) => r.top >= c.y - 1 && r.bottom <= c.y + c.height + 1 && r.left >= c.x - 1 && r.right <= c.x + c.width + 1);
      })
      .toBe(true);
  });
});
