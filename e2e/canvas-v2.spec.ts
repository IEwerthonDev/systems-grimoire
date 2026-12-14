import { expect, test, type Page } from '@playwright/test';

async function openMission(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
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
  await expect(page.getByTestId('canvas-hud')).toBeVisible();
}

const nodeCount = (page: Page) => page.evaluate(() => window.__GAME_STATE__.graph.nodes.length);
const view = (page: Page) => page.evaluate(() => window.__GAME_STATE__.canvasView!);

async function seed(page: Page) {
  await page.evaluate(() => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    bp.setGraph({
      nodes: [
        { id: 'c', type: 'client_web', label: 'Web', position: { x: 40, y: 200 }, replicas: 1 },
        { id: 'gw', type: 'api_gateway', label: 'Portão', position: { x: 320, y: 200 }, replicas: 2 },
        { id: 'app', type: 'app_server', label: 'App Server', position: { x: 600, y: 200 }, replicas: 2 },
      ],
      edges: [
        { id: 'e1', from: 'c', to: 'gw', direction: 'forward' },
        { id: 'e2', from: 'gw', to: 'app', direction: 'forward' },
      ],
      simulation: bp.getGraph().simulation,
    });
  });
}

test.describe('canvas v2: mundo em cima, mão embaixo', () => {
  test('/ foca a busca do Grimório, busca por uso acha o Rate Limiter e Enter adiciona', async ({ page }) => {
    await openMission(page);
    await page.getByTestId('blueprint-canvas').click({ position: { x: 20, y: 20 } });
    await page.keyboard.press('/');
    await expect(page.getByTestId('palette-search')).toBeFocused();
    await page.keyboard.type('contador');
    await expect(page.locator('[data-palette-origin="search"]').first()).toHaveAttribute('data-component-type', 'rate_limiter');
    const before = await nodeCount(page);
    await page.keyboard.press('Enter');
    expect(await nodeCount(page)).toBe(before + 1);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('palette-search')).toHaveValue('');
  });

  test('Sugeridos pra esta missão aparece no topo do Grimório', async ({ page }) => {
    await openMission(page);
    await expect(page.getByTestId('palette-suggested').locator('[data-component-type="rate_limiter"]')).toBeVisible();
  });

  test('AD-116: a missão abre runas novas, as próximas ficam trancadas com a missão que as abre', async ({ page }) => {
    await openMission(page);
    const unlock = page.getByTestId('rune-unlock');
    await expect(unlock).toContainText('Runas novas!');
    await expect(unlock.locator('[data-rune="rate_limiter"]')).toBeVisible();
    await page.getByTestId('rune-unlock-close').click();
    await expect(unlock).toHaveCount(0);
    await expect(page.locator('.sdq-palette__browse [data-component-type="rate_limiter"] .sdq-palette__new').first()).toHaveText('nova');
    await page.getByTestId('palette-search').fill('pub/sub');
    const locked = page.locator('[data-palette-origin="search"][data-component-type="pub_sub"]').first();
    await expect(locked).toHaveAttribute('aria-disabled', 'true');
    await expect(locked.getByTestId('palette-locked-pub_sub')).toHaveText('Desbloqueia na missão 3');
    const before = await nodeCount(page);
    await locked.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('rune-locked-refused')).toContainText('desbloqueia na missão 3');
    expect(await nodeCount(page)).toBe(before);
  });

  test('AD-116: na horda o nó sobrecarregado perde vida, solta dano flutuante e recupera com o conserto', async ({ page }) => {
    await openMission(page);
    await page.evaluate(() => {
      const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
      bp.setGraph({
        nodes: [
          { id: 'c', type: 'client_web', label: 'Web', position: { x: 40, y: 200 }, replicas: 1 },
          { id: 'app', type: 'app_server', label: 'App Server', position: { x: 320, y: 200 }, replicas: 3 },
          { id: 'db', type: 'sql_db', label: 'SQL', position: { x: 600, y: 200 }, replicas: 1 },
        ],
        edges: [
          { id: 'e1', from: 'c', to: 'app', direction: 'forward' },
          { id: 'e2', from: 'app', to: 'db', direction: 'forward' },
        ],
        simulation: bp.getGraph().simulation,
      });
    });
    await page.getByTestId('sim-start').click();
    const hp = page.getByTestId('node-hp-db');
    await expect(hp).toBeVisible();
    await expect(page.getByTestId('node-hp-c')).toBeHidden();
    const hurt = Number(await hp.getAttribute('data-hp'));
    expect(hurt).toBeLessThan(50);
    await expect(hp).toHaveAttribute('data-tone', 'hot');
    await expect(page.getByTestId('fx-float').first()).toHaveText(/^−[\d.,k]+\/s$/, { timeout: 5000 });
    await page.evaluate(() => {
      const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { nodes: { id: string; replicas?: number }[] } } }).__BLUEPRINT__;
      const g = bp.getGraph();
      bp.setGraph({ ...g, nodes: g.nodes.map((n) => (n.id === 'db' ? { ...n, replicas: 64 } : n.id === 'app' ? { ...n, replicas: 40 } : n)) });
    });
    await expect.poll(async () => Number(await hp.getAttribute('data-hp'))).toBeGreaterThan(hurt);
  });

  test('AD-116: com movimento reduzido a vida aparece mas nenhum número voa', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    await openMission(page);
    await page.evaluate(() => {
      const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
      bp.setGraph({
        nodes: [
          { id: 'c', type: 'client_web', label: 'Web', position: { x: 40, y: 200 }, replicas: 1 },
          { id: 'db', type: 'sql_db', label: 'SQL', position: { x: 320, y: 200 }, replicas: 1 },
        ],
        edges: [{ id: 'e1', from: 'c', to: 'db', direction: 'forward' }],
        simulation: bp.getGraph().simulation,
      });
    });
    await page.getByTestId('sim-start').click();
    await expect(page.getByTestId('node-hp-db')).toBeVisible();
    // damage would float within the first ticks: run the page clock past them, no real sleep
    await page.clock.runFor(1800);
    await expect(page.getByTestId('fx-float')).toHaveCount(0);
  });

  test('Ctrl+K abre os comandos e adiciona um componente pelo nome do uso', async ({ page }) => {
    await openMission(page);
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-input')).toBeFocused();
    await page.keyboard.type('fila');
    const before = await nodeCount(page);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('command-palette')).toBeHidden();
    expect(await nodeCount(page)).toBe(before + 1);
  });

  test('atalhos M, L, 1/2/3, ], Ctrl+B, Shift+Enter e ? funcionam e não disparam digitando', async ({ page }) => {
    await openMission(page);
    await seed(page);
    await page.getByTestId('blueprint-canvas').click({ position: { x: 20, y: 20 } });

    await page.keyboard.press('m');
    await expect(page.getByTestId('canvas-minimap')).toBeVisible();
    await page.keyboard.press('m');
    await expect(page.getByTestId('canvas-minimap')).toBeHidden();

    await page.keyboard.press('l');
    expect((await view(page)).locked).toBe(true);
    await expect(page.getByTestId('canvas-lock')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('l');
    expect((await view(page)).locked).toBe(false);

    await page.keyboard.press('2');
    await expect(page.getByTestId('canvas-mode-disaster')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('canvas-tab-chaos')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('3');
    await expect(page.getByTestId('diagram-view')).toBeVisible();
    await expect(page.getByTestId('diagram-code')).toContainText('flowchart LR');
    await page.keyboard.press('1');
    await expect(page.getByTestId('diagram-view')).toBeHidden();
    await expect(page.getByTestId('canvas-mode-design')).toHaveAttribute('aria-pressed', 'true');

    const panel = page.getByTestId('canvas-panel');
    const wide = (await panel.boundingBox())!.width;
    await page.keyboard.press(']');
    expect((await panel.boundingBox())!.width).toBeLessThan(wide);
    await page.keyboard.press(']');
    expect((await panel.boundingBox())!.width).toBe(wide);

    await expect(page.getByTestId('component-palette')).toBeVisible();
    await page.keyboard.press('Control+b');
    await expect(page.getByTestId('component-palette')).toBeHidden();
    await page.keyboard.press('Control+b');
    await expect(page.getByTestId('component-palette')).toBeVisible();

    await page.keyboard.press('Shift+Enter');
    expect(await page.evaluate(() => window.__GAME_STATE__.graph.simulation?.running)).toBe(true);
    await page.keyboard.press('Shift+Enter');
    expect(await page.evaluate(() => window.__GAME_STATE__.graph.simulation?.running)).toBe(false);

    await page.keyboard.press('Shift+?');
    await expect(page.getByTestId('canvas-shortcuts')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('canvas-shortcuts')).toBeHidden();

    await page.getByTestId('palette-search').click();
    await page.keyboard.type('m2l');
    await expect(page.getByTestId('canvas-minimap')).toBeHidden();
    expect((await view(page)).locked).toBe(false);
    await expect(page.getByTestId('canvas-mode-design')).toHaveAttribute('aria-pressed', 'true');
  });

  test('roda do mouse aproxima no cursor; espaço + arrastar e botão do meio movem a vista', async ({ page }) => {
    await openMission(page);
    await seed(page);
    await expect(page.getByTestId('horde-life')).toBeVisible();
    const canvas = (await page.getByTestId('blueprint-canvas').boundingBox())!;
    const cx = canvas.x + canvas.width * 0.7;
    const cy = canvas.y + canvas.height * 0.4;
    const worldUnder = async () => {
      const v = await view(page);
      return { x: (cx - canvas.x - v.panX) / v.zoom, y: (cy - canvas.y - v.panY) / v.zoom };
    };
    const before = await worldUnder();
    const z0 = (await view(page)).zoom;
    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, -100);
    await expect.poll(async () => (await view(page)).zoom).toBeCloseTo(z0 + 0.1, 2);
    const after = await worldUnder();
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.y).toBeCloseTo(before.y, 0);
    await expect(page.getByTestId('canvas-zoom-value')).toHaveText(`${Math.round((z0 + 0.1) * 100)}%`);

    const p0 = await view(page);
    await page.keyboard.down('Space');
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 80, cy + 40, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Space');
    const p1 = await view(page);
    expect(Math.round(p1.panX - p0.panX)).toBe(80);
    expect(Math.round(p1.panY - p0.panY)).toBe(40);

    const node = page.locator('.sdq-node').first();
    const nb = (await node.boundingBox())!;
    const posBefore = await page.evaluate(() => window.__GAME_STATE__.graph.nodes[0]!.position);
    await page.mouse.move(nb.x + 30, nb.y + 20);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(nb.x - 30, nb.y + 20, { steps: 4 });
    await page.mouse.up({ button: 'middle' });
    const p2 = await view(page);
    expect(Math.round(p2.panX - p1.panX)).toBe(-60);
    expect(await page.evaluate(() => window.__GAME_STATE__.graph.nodes[0]!.position)).toEqual(posBefore);
  });

  for (const [w, h] of [
    [1440, 900],
    [1280, 800],
    [1180, 820],
  ]) {
    test(`${w}px: faixa da mão inteira, dica de atalhos sem corte`, async ({ page }) => {
      await openMission(page, w, h);
      const hand = (await page.getByTestId('canvas-hand').boundingBox())!;
      const canvas = (await page.getByTestId('blueprint-canvas').boundingBox())!;
      expect(hand.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
      for (const id of ['canvas-undo', 'canvas-redo', 'canvas-map', 'canvas-zoom-value', 'canvas-fit', 'canvas-lock']) {
        const b = (await page.getByTestId(id).boundingBox())!;
        expect(b, id).not.toBeNull();
        expect(b.x + b.width, id).toBeLessThanOrEqual(hand.x + hand.width + 1);
      }
      const cut = await page.getByTestId('canvas-hand-hint').evaluate((el) => el.scrollHeight - el.clientHeight);
      expect(cut).toBeLessThanOrEqual(0);
    });
  }

  test('1180 simulando: o Grimório recolhe e o desenho é reenquadrado', async ({ page }) => {
    await openMission(page, 1180, 820);
    await seed(page);
    await expect(page.getByTestId('component-palette')).toBeVisible();
    await page.getByTestId('sim-start').click();
    await expect(page.getByTestId('component-palette')).toBeHidden();
    await expect(page.getByTestId('canvas-left-grimoire')).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('canvas v2: cartão do nó e painel direito', () => {
  const visibleTabs = (page: Page) =>
    page.locator('[data-testid="canvas-tabs-main"] [role="tab"]:visible').evaluateAll((els) => {
      const sorted = [...els].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      return sorted.map((el) => (el as HTMLElement).dataset.tab);
    });

  test('abas: Inspetor · Achados · Métricas · Mentor; Desastre troca pra Falhas; Carga completa só sob pedido', async ({ page }) => {
    await openMission(page);
    await seed(page);
    // AD-114: the right panel starts closed in practice; the rail opens it.
    await page.getByTestId('canvas-rail-inspector').click();
    expect(await visibleTabs(page)).toEqual(['inspector', 'findings', 'metrics', 'mentor']);
    await expect(page.getByTestId('inspector-empty')).toBeVisible();
    await page.getByTestId('blueprint-canvas').click({ position: { x: 20, y: 20 } });
    await page.keyboard.press('2');
    expect(await visibleTabs(page)).toEqual(['chaos', 'findings', 'metrics', 'mentor']);
    await expect(page.getByTestId('chaos-target')).toContainText('Alvo:');
    await page.locator('[data-node-id="gw"] .sdq-node__head').click();
    await expect(page.getByTestId('chaos-target')).toContainText('Portão');
    await page.keyboard.press('1');
    expect(await visibleTabs(page)).toEqual(['inspector', 'findings', 'metrics', 'mentor']);
    await page.getByTestId('dock-load').click();
    await expect(page.getByTestId('canvas-tab-workload')).toBeVisible();
    await expect(page.getByTestId('mission-load-rps')).toContainText('5.000 RPS');
    await expect(page.getByTestId('canvas-tab-workload')).toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('canvas-tab-findings').click();
    await expect(page.getByTestId('canvas-tab-workload')).toBeHidden();
  });

  test('stepper e engrenagem só no nó selecionado; sem × no cartão; Del apaga e Desfazer volta', async ({ page }) => {
    await openMission(page);
    await seed(page);
    await expect(page.locator('[data-testid^="node-delete-"]')).toHaveCount(0);
    await expect(page.getByTestId('node-details-app')).toBeHidden();
    await page.locator('[data-node-id="app"] .sdq-node__head').click();
    await expect(page.getByTestId('node-details-app')).toBeVisible();
    await expect(page.getByTestId('replicas-app')).toHaveText('×2');
    await expect(page.getByTestId('node-details-gw')).toBeHidden();
    await expect(page.getByTestId('canvas-tab-inspector')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('inspector-name')).toHaveText('App Server');
    await page.getByTestId('node-details-app').click();
    await expect(page.getByTestId('inspector-config-section')).toBeVisible();
    await expect(page.getByTestId('config-popover')).toBeHidden();
    await page.getByTestId('blueprint-canvas').click({ position: { x: 20, y: 20 } });
    await page.locator('[data-node-id="app"] .sdq-node__head').click();
    await page.keyboard.press('Delete');
    expect(await nodeCount(page)).toBe(2);
    await page.getByTestId('node-deleted-undo').click();
    expect(await nodeCount(page)).toBe(3);
    await expect(page.locator('[data-node-id="app"]')).toBeVisible();
  });

  test('simulando, o cartão selecionado mostra Entrada, Saída, Sucesso e Latência legíveis a 68%', async ({ page }) => {
    await openMission(page);
    await seed(page);
    await page.getByTestId('sim-start').click();
    const metrics = page.getByTestId('node-metrics-app');
    await expect(page.getByTestId('node-line-app')).toBeVisible();
    await expect(metrics).toBeHidden();
    await page.locator('[data-node-id="app"] .sdq-node__head').click();
    await expect(metrics).toBeVisible();
    await expect(metrics).toContainText('Entrada');
    await expect(metrics).toContainText('Latência');
    await page.evaluate(() => {
      const bp = (window as unknown as { __BLUEPRINT__: { zoomBy(d: number): void; getZoom(): number } }).__BLUEPRINT__;
      bp.zoomBy(0.68 - bp.getZoom());
    });
    const px = await page.locator('[data-node-id="app"] .sdq-node__label').evaluate((el) => el.getBoundingClientRect().height);
    expect(px).toBeGreaterThanOrEqual(12);
  });

  test('na horda os cartões crescem menos que o vão de 160 px entre linhas: nenhum cobre o vizinho', async ({ page }) => {
    await openMission(page);
    for (const id of ['combat-intro-close', 'rune-unlock-close']) await page.getByTestId(id).click({ timeout: 2000 }).catch(() => undefined);
    await page.evaluate(() => {
      const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
      const ids = ['c', 'lb', 'app', 'cache', 'db', 'q', 'w'];
      const types = ['client_web', 'load_balancer', 'app_server', 'cache_redis', 'sql_db', 'message_queue', 'worker'];
      const links = [['c', 'lb'], ['lb', 'app'], ['app', 'cache'], ['app', 'db'], ['app', 'q'], ['q', 'w']];
      bp.setGraph({
        nodes: ids.map((id, i) => ({ id, type: types[i], label: id, replicas: 1, position: { x: Math.floor(i / 4) * 240, y: (i % 4) * 160 } })),
        edges: links.map(([from, to], i) => ({ id: `e${i}`, from, to, direction: 'forward' })),
        simulation: bp.getGraph().simulation,
      });
    });
    await page.getByTestId('sim-start').click();
    await expect(page.locator('[data-node-id="app"] .sdq-node__hp')).toBeVisible();
    const hits = await page.evaluate(() => {
      const cards = [...document.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]')].map((n) => ({ id: n.dataset.nodeId!, r: n.getBoundingClientRect() }));
      const out: string[] = [];
      for (let i = 0; i < cards.length; i++)
        for (let j = i + 1; j < cards.length; j++) {
          const a = cards[i]!.r;
          const b = cards[j]!.r;
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${cards[i]!.id}×${cards[j]!.id}`);
        }
      return out;
    });
    expect(hits).toEqual([]);
  });
});
