import { expect, test, type Page } from '@playwright/test';

/** AD-118: etiquetas, selos e cartões por cima do canvas nos seis tamanhos de MOBILE.md §6. */

type Rect = { left: number; top: number; right: number; bottom: number };

const overlap = (a: Rect, b: Rect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

async function openRateLimiter(page: Page) {
  await page.addInitScript(() => {
    try {
      if (sessionStorage.getItem('__seeded')) return;
      sessionStorage.setItem('__seeded', '1');
      window.localStorage.setItem('sdq-intro-seen', '1');
      window.localStorage.setItem('sdq-progress', JSON.stringify({ v: 2, quests: { 'url-shortener': { problemId: 'url-shortener', bestScore: 90, bestVerdict: 'PASS', bestXp: 90, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true } }, incidents: {}, achievements: {}, counters: { comparisons: 0, survivedEvents: [] } }));
    } catch {
      /* sandboxed frame */
    }
  });
  await page.goto('/play');
}

const rectOf = (page: Page, testId: string) =>
  page.evaluate((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
  }, testId);

test('runas novas nunca ficam por baixo do cartão de combate e sobrevivem ao "Entendi"', async ({ page }) => {
  await openRateLimiter(page);
  await page.getByTestId('problem-study-rate-limiter').click();
  await expect(page.getByTestId('combat-intro')).toBeVisible();
  const intro = (await rectOf(page, 'combat-intro'))!;
  const runes = await rectOf(page, 'rune-unlock');
  if (runes) expect(overlap(runes, intro)).toBe(false);
  const go = (await page.getByTestId('combat-intro-close').boundingBox())!;
  await page.touchscreen.tap(go.x + go.width / 2, go.y + go.height / 2);
  await expect(page.getByTestId('combat-intro')).toHaveCount(0);
  await expect(page.getByTestId('rune-unlock')).toBeVisible();
});

test('gargalo, selo de recusados e conector: nada estica, nada se cobre e o Enquadrar mostra tudo', { tag: '@smoke' }, async ({ page }) => {
  await openRateLimiter(page);
  await page.getByTestId('problem-study-rate-limiter').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  for (const id of ['combat-intro-close', 'rune-unlock-close']) await page.getByTestId(id).click({ timeout: 2000 }).catch(() => undefined);
  await page.evaluate(() => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    bp.setGraph({
      nodes: [
        { id: 'c', type: 'client_web', label: 'Web', position: { x: 0, y: 0 }, replicas: 1 },
        { id: 'app', type: 'app_server', label: 'App', position: { x: 700, y: 700 }, replicas: 1 },
        { id: 'db', type: 'sql_db', label: 'Banco', position: { x: 1400, y: 1400 }, replicas: 1 },
      ],
      edges: [
        { id: 'e1', from: 'c', to: 'app', direction: 'forward' },
        { id: 'e2', from: 'app', to: 'db', direction: 'forward' },
      ],
      simulation: bp.getGraph().simulation,
    });
  });
  await page.getByTestId('sim-start').click();
  await expect(page.locator('[data-node-id="app"] .sdq-fx-queue')).toBeVisible();
  await page.getByTestId('canvas-fit').click();
  await expect(page.locator('.sdq-blueprint--far')).toHaveCount(1);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const r = (el: Element) => el.getBoundingClientRect();
        const card = document.querySelector('[data-node-id="app"]')!;
        const flag = [...card.querySelectorAll('.sdq-node__flag')].find((f) => !(f as HTMLElement).hidden)!;
        const canvas = r(document.querySelector('[data-testid="blueprint-canvas"]')!);
        const q = r(card.querySelector('.sdq-fx-queue b')!);
        const f = r(flag);
        const h = r(card.querySelector('.sdq-node__handle--out')!);
        return {
          flagShort: f.height < r(card).height / 2,
          flagClearOfPort: !(f.left < h.right - 1 && h.left < f.right - 1 && f.top < h.bottom - 1 && h.top < f.bottom - 1),
          queueInside: q.left >= canvas.left && q.right <= canvas.right && q.top >= canvas.top && q.bottom <= canvas.bottom,
          flagInside: f.left >= canvas.left && f.right <= canvas.right && f.bottom <= canvas.bottom,
        };
      }),
    )
    .toEqual({ flagShort: true, flagClearOfPort: true, queueInside: true, flagInside: true });
});

test('Diagnóstico do dia não cobre o dock: "Soltar a horda" recebe o toque, aberto ou recolhido', async ({ page }) => {
  await openRateLimiter(page);
  await page.getByTestId('library-diagnosis-cta').click();
  const card = page.getByTestId('diagnosis-check');
  await expect(card).toBeVisible();
  const hit = () =>
    page.evaluate(() => {
      const ids = ['sim-start', 'sim-traffic'];
      return ids.every((id) => {
        const el = document.querySelector(`[data-testid="${id}"]`);
        if (!el || (el as HTMLElement).offsetParent === null) return true;
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return top != null && el.contains(top);
      });
    });
  await expect.poll(hit).toBe(true);
  const card0 = (await rectOf(page, 'diagnosis-check'))!;
  const canvas = (await rectOf(page, 'blueprint-canvas'))!;
  expect(card0.bottom).toBeLessThanOrEqual(canvas.bottom + 1);
  await page.getByTestId('diagnosis-toggle').click();
  await expect.poll(hit).toBe(true);
  await page.getByTestId('diagnosis-toggle').click();
  await page.getByTestId('sim-start').tap();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.graph.simulation?.running)).toBe(true);
  await expect.poll(hit).toBe(true);
  await page.getByTestId('canvas-fit').click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const occ = document.querySelector('[data-testid="diagnosis-check"]')!.getBoundingClientRect();
        return [...document.querySelectorAll('.sdq-node')].every((n) => {
          const r = n.getBoundingClientRect();
          return !(r.left < occ.right && occ.left < r.right && r.top < occ.bottom && occ.top < r.bottom);
        });
      }),
    )
    .toBe(true);
});

test('losangos de entrada e saída ficam no meio da borda, em qualquer tamanho de conector', async ({ page }) => {
  await openRateLimiter(page);
  await page.getByTestId('problem-study-rate-limiter').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  for (const id of ['combat-intro-close', 'rune-unlock-close']) await page.getByTestId(id).click({ timeout: 2000 }).catch(() => undefined);
  await page.evaluate(() => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    bp.setGraph({
      nodes: [
        { id: 'c', type: 'client_web', label: 'Web', position: { x: 0, y: 0 }, replicas: 1 },
        { id: 'app', type: 'app_server', label: 'App', position: { x: 0, y: 300 }, replicas: 1 },
      ],
      edges: [{ id: 'e1', from: 'c', to: 'app', direction: 'forward' }],
      simulation: bp.getGraph().simulation,
    });
  });
  await expect(page.locator('[data-node-id="app"]')).toBeVisible();
  const off = await page.evaluate(() => {
    const vertical = !!document.querySelector('.sdq-blueprint--v');
    return [...document.querySelectorAll('.sdq-node[data-node-id]')].flatMap((card) => {
      const c = card.getBoundingClientRect();
      return [...card.querySelectorAll('.sdq-node__handle')].map((h) => {
        const r = h.getBoundingClientRect();
        const along = vertical ? r.left + r.width / 2 - (c.left + c.right) / 2 : r.top + r.height / 2 - (c.top + c.bottom) / 2;
        return Math.abs(along);
      });
    });
  });
  expect(off.length).toBeGreaterThan(0);
  for (const d of off) expect(d).toBeLessThanOrEqual(1);
});

test('linha de status com o Diagnóstico aberto: visível inteira, dentro do canvas e fora do cartão', async ({ page }) => {
  await openRateLimiter(page);
  await page.getByTestId('library-diagnosis-cta').click();
  await expect(page.getByTestId('diagnosis-check')).toBeVisible();
  await page.getByTestId('sim-start').tap();
  await expect(page.locator('[data-testid="fx-status"][data-on]')).toHaveCount(1, { timeout: 15_000 });
  const m = await page.evaluate(() => {
    const r = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
    const s = r('[data-testid="fx-status"]');
    const d = r('[data-testid="diagnosis-check"]');
    const c = r('[data-testid="blueprint-canvas"]');
    const el = document.querySelector('[data-testid="fx-status"]')!;
    const mid = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2);
    return {
      clear: !(s.left < d.right - 1 && d.left < s.right - 1 && s.top < d.bottom - 1 && d.top < s.bottom - 1),
      inside: s.left >= c.left - 1 && s.right <= c.right + 1 && s.top >= c.top - 1 && s.bottom <= c.bottom + 1,
      readable: s.width >= 200 && parseFloat(getComputedStyle(el).fontSize) >= 13,
      onTop: mid != null && (el.contains(mid) || !document.querySelector('[data-testid="diagnosis-check"]')!.contains(mid)),
    };
  });
  expect(m).toEqual({ clear: true, inside: true, readable: true, onTop: true });
});

test('Enquadrar com a linha de status na tela deixa todos os cartões fora dela', async ({ page }) => {
  await openRateLimiter(page);
  await page.getByTestId('problem-study-rate-limiter').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  for (const id of ['combat-intro-close', 'rune-unlock-close']) await page.getByTestId(id).click({ timeout: 2000 }).catch(() => undefined);
  await page.evaluate(() => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    const ids = ['c', 'app', 'db'];
    const types = ['client_web', 'app_server', 'sql_db'];
    bp.setGraph({
      nodes: ids.map((id, i) => ({ id, type: types[i], label: id, position: { x: i * 120, y: i * 260 }, replicas: 1 })),
      edges: ids.slice(1).map((id, i) => ({ id: `e${i}`, from: ids[i], to: id, direction: 'forward' })),
      simulation: bp.getGraph().simulation,
    });
  });
  await page.getByTestId('sim-start').click();
  await expect(page.locator('[data-testid="fx-status"][data-on]')).toHaveCount(1, { timeout: 15_000 });
  const hits = await page.evaluate(() => {
    const fit = document.querySelector<HTMLButtonElement>('[data-testid="canvas-fit"]')!;
    fit.click();
    fit.click();
    const s = document.querySelector('[data-testid="fx-status"]')!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]')]
      .filter((n) => {
        const r = n.getBoundingClientRect();
        return r.left < s.right - 1 && s.left < r.right - 1 && r.top < s.bottom - 1 && s.top < r.bottom - 1;
      })
      .map((n) => n.dataset.nodeId);
  });
  expect(hits).toEqual([]);
});

test('selo "recusados/s" fica a pelo menos 4 px de qualquer outro cartão depois do Enquadrar', async ({ page }) => {
  await openRateLimiter(page);
  await page.getByTestId('problem-study-rate-limiter').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  for (const id of ['combat-intro-close', 'rune-unlock-close']) await page.getByTestId(id).click({ timeout: 2000 }).catch(() => undefined);
  await page.evaluate(() => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    bp.setGraph({
      nodes: [
        { id: 'c', type: 'client_web', label: 'Web', position: { x: 0, y: 0 }, replicas: 1 },
        { id: 'app', type: 'app_server', label: 'App', position: { x: 400, y: 0 }, replicas: 1 },
        { id: 'app2', type: 'app_server', label: 'App 2', position: { x: 400, y: 400 }, replicas: 1 },
        { id: 'db', type: 'sql_db', label: 'Banco', position: { x: 800, y: 0 }, replicas: 1 },
        { id: 'db2', type: 'sql_db', label: 'Banco 2', position: { x: 800, y: 400 }, replicas: 1 },
      ],
      edges: [
        { id: 'e1', from: 'c', to: 'app', direction: 'forward' },
        { id: 'e2', from: 'c', to: 'app2', direction: 'forward' },
        { id: 'e3', from: 'app', to: 'db', direction: 'forward' },
        { id: 'e4', from: 'app2', to: 'db2', direction: 'forward' },
      ],
      simulation: bp.getGraph().simulation,
    });
  });
  await page.getByTestId('sim-start').click();
  await expect(page.locator('[data-node-id="app"] .sdq-fx-queue')).toBeVisible();
  await page.getByTestId('canvas-fit').click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const cards = [...document.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]')].map((el) => ({ id: el.dataset.nodeId!, el, r: el.getBoundingClientRect() }));
        let min = Infinity;
        for (const c of cards)
          for (const q of c.el.querySelectorAll('.sdq-fx-queue b')) {
            const b = q.getBoundingClientRect();
            for (const o of cards) if (o.id !== c.id) min = Math.min(min, Math.max(o.r.left - b.right, b.left - o.r.right, o.r.top - b.bottom, b.top - o.r.bottom));
          }
        return min;
      }),
    )
    .toBeGreaterThanOrEqual(4);
});

test('"Carga da missão" cabe onde estiver: título sem palavra quebrada, barra e texto dentro do botão', async ({ page }) => {
  await openRateLimiter(page);
  await page.getByTestId('problem-study-rate-limiter').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  for (const id of ['combat-intro-close', 'rune-unlock-close']) await page.getByTestId(id).click({ timeout: 2000 }).catch(() => undefined);
  await page.evaluate(() => {
    const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
    bp.setGraph({
      nodes: [
        { id: 'c', type: 'client_web', label: 'Web', position: { x: 0, y: 0 }, replicas: 1 },
        { id: 'app', type: 'app_server', label: 'App', position: { x: 300, y: 0 }, replicas: 2 },
      ],
      edges: [{ id: 'e1', from: 'c', to: 'app', direction: 'forward' }],
      simulation: bp.getGraph().simulation,
    });
  });
  await expect(page.getByTestId('horde-life')).toBeVisible();
  const m = await page.evaluate(() => {
    const btn = document.querySelector<HTMLElement>('[data-testid="dock-load"]')!;
    const b = btn.getBoundingClientRect();
    const inside = [...btn.querySelectorAll<HTMLElement>('*')]
      .filter((el) => el.getBoundingClientRect().width > 0)
      .every((el) => {
        const r = el.getBoundingClientRect();
        return r.left >= b.left - 0.5 && r.right <= b.right + 0.5 && r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5;
      });
    const label = btn.querySelector('span')!;
    const range = document.createRange();
    range.selectNodeContents(label);
    const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    const words = label.textContent!.trim().split(/\s+/).length;
    const shown = [...btn.querySelectorAll<HTMLElement>('.sdq-load__life > span:not(.sdq-load__bar)')].filter((el) => el.getBoundingClientRect().width > 0);
    const oneLine = shown.every((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size === 1;
    });
    return { inside, wordPerLine: words > 1 && lines >= words, text: shown.length > 0 && shown.every((el) => el.textContent!.trim() !== '') && oneLine, noScroll: btn.scrollWidth <= btn.clientWidth + 1 };
  });
  expect(m).toEqual({ inside: true, wordPerLine: false, text: true, noScroll: true });
});

test('vazão e latência no cartão cabem inteiras, perto e no zoom distante, sem reticência', async ({ page }) => {
  await openRateLimiter(page);
  await page.getByTestId('problem-study-rate-limiter').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  for (const id of ['combat-intro-close', 'rune-unlock-close']) await page.getByTestId(id).click({ timeout: 2000 }).catch(() => undefined);
  const draw = (gap: number) =>
    page.evaluate((g) => {
      const bp = (window as unknown as { __BLUEPRINT__: { setGraph(g: unknown): void; getGraph(): { simulation: unknown } } }).__BLUEPRINT__;
      bp.setGraph({
        nodes: [
          { id: 'c', type: 'client_web', label: 'Web', position: { x: 0, y: 0 }, replicas: 1 },
          { id: 'lb', type: 'load_balancer', label: 'LB', position: { x: g, y: 0 }, replicas: 1 },
          { id: 'app', type: 'app_server', label: 'App', position: { x: 2 * g, y: 0 }, replicas: 1 },
          { id: 'db', type: 'sql_db', label: 'Banco', position: { x: 3 * g, y: 0 }, replicas: 1 },
        ],
        edges: [
          { id: 'e1', from: 'c', to: 'lb', direction: 'forward' },
          { id: 'e2', from: 'lb', to: 'app', direction: 'forward' },
          { id: 'e3', from: 'app', to: 'db', direction: 'forward' },
        ],
        simulation: bp.getGraph().simulation,
      });
    }, gap);
  const measure = () =>
    page.evaluate(() => {
      const bad: string[] = [];
      const lines = [...document.querySelectorAll<HTMLElement>('[data-testid^="node-line-"]')].filter((l) => !l.hidden && l.getBoundingClientRect().width > 0);
      for (const line of lines) {
        const card = line.closest<HTMLElement>('.sdq-node')!.getBoundingClientRect();
        const s = getComputedStyle(line);
        if (s.textOverflow === 'ellipsis' || line.scrollWidth > line.clientWidth + 1) bad.push(`${line.dataset.testid} transborda`);
        for (const span of line.querySelectorAll<HTMLElement>(':scope > span')) {
          if (span.hidden) continue;
          const r = span.getBoundingClientRect();
          if (r.left < card.left - 0.5 || r.right > card.right + 0.5) bad.push(`${line.dataset.testid} "${span.textContent}" sai do cartão`);
        }
      }
      return { n: lines.length, far: !!document.querySelector('.sdq-blueprint--far'), bad };
    });
  await draw(260);
  const touchLayout = await page.evaluate(() => getComputedStyle(document.querySelector('.sdq-node')!).width === '184px');
  test.skip(!touchLayout, 'tamanho com o cartão de mesa: os números ficam na grade do cartão');
  await page.getByTestId('sim-start').click();
  await page.getByTestId('canvas-fit').click();
  await expect.poll(async () => (await measure()).n).toBe(4);
  const near = await measure();
  expect(near.bad).toEqual([]);
  await draw(1400);
  await page.getByTestId('canvas-fit').click();
  await expect(page.locator('.sdq-blueprint--far')).toHaveCount(1);
  await expect.poll(async () => (await measure()).n).toBe(4);
  expect((await measure()).bad).toEqual([]);
});

test('rótulos da tela do canvas cabem inteiros; deitado, "Enquadrar", "Tráfego de entrada" e a dica de leitura/escrita aparecem', async ({ page }) => {
  await openRateLimiter(page);
  await page.getByTestId('library-diagnosis-cta').click();
  await expect(page.getByTestId('diagnosis-check')).toBeVisible();
  const m = await page.evaluate(() => {
    const visible = (el: Element) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0 && r.height > 0;
    };
    const srOnly = (el: Element) => {
      const s = getComputedStyle(el);
      return s.clip === 'rect(0px, 0px, 0px, 0px)' || el.getBoundingClientRect().width <= 1;
    };
    const clipped: string[] = [];
    for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
      if (el.children.length > 0 || !visible(el) || srOnly(el) || el.closest('.sr-only,[aria-hidden=true],.sdq-node')) continue;
      if (!(el.textContent ?? '').trim()) continue;
      const s = getComputedStyle(el);
      if (s.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) clipped.push(`${el.className || el.tagName} "${el.textContent!.trim()}" (reticência)`);
      else if ((s.overflow === 'hidden' || s.overflowX === 'hidden') && el.scrollWidth > el.clientWidth + 2) clipped.push(`${el.className || el.tagName} "${el.textContent!.trim()}"`);
    }
    const rail = document.querySelector('.sdq-cv-rhand');
    const land = !!rail && visible(rail);
    const shown = (el: Element | null | undefined) => {
      if (!el || !visible(el) || srOnly(el)) return false;
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= window.innerWidth + 0.5 && el.scrollWidth <= el.clientWidth + 1;
    };
    const ingress = [...document.querySelectorAll('.sdq-sim-controls__rps label')].find((l) => visible(l.parentElement!));
    return {
      clipped,
      land,
      fit: shown(document.querySelector('[data-testid="canvas-fit"] .sdq-blueprint-fit__label')),
      ingress: shown(ingress),
      hint: shown(document.querySelector('[data-testid="sim-rw-hint"]')),
    };
  });
  expect(m.clipped).toEqual([]);
  if (m.land) expect({ fit: m.fit, ingress: m.ingress, hint: m.hint }).toEqual({ fit: true, ingress: true, hint: true });
});
