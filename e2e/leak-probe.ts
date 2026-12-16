import type { Page } from '@playwright/test';

/**
 * Conta o que a página deixa agendado (setInterval vivos, pedidos de requestAnimationFrame) e lê o que sobra dos
 * efeitos, da horda e dos sons depois de sair do canvas. Só a janela de cima: o iframe da arena não entra na conta.
 */
export async function installLeakProbe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (window !== window.top) return;
    const probe = { intervals: new Set<number>(), raf: 0 };
    (window as unknown as { __LEAK__: typeof probe }).__LEAK__ = probe;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
      probe.raf += 1;
      return raf(cb);
    };
    const setI = window.setInterval.bind(window);
    const clearI = window.clearInterval.bind(window);
    window.setInterval = ((handler: TimerHandler, ms?: number, ...args: unknown[]) => {
      const id = setI(handler, ms, ...args);
      probe.intervals.add(id);
      return id;
    }) as typeof window.setInterval;
    window.clearInterval = ((id?: number) => {
      if (id !== undefined) probe.intervals.delete(id);
      clearI(id);
    }) as typeof window.clearInterval;
  });
}

export interface LeakSnapshot {
  intervals: number;
  raf: number;
  fxState: boolean;
  fxNodes: number;
  running: boolean;
  sfx: number;
  boss: boolean;
  waveClock: number | null;
  orphans: number;
}

/** Efeitos do canvas e camadas soltas que não podem sobrar fora dele. */
export const FX_SELECTOR = '.sdq-fx-world, .sdq-fx-screen, .sdq-fx-status, .sdq-fx-canvas, .sdq-fx-marks, .sdq-fx-heat, [data-fx-heat], [data-fx-down]';

export function snapshot(page: Page): Promise<LeakSnapshot> {
  return page.evaluate((fxSelector) => {
    const probe = (window as unknown as { __LEAK__: { intervals: Set<number>; raf: number } }).__LEAK__;
    const state = window.__GAME_STATE__;
    let graph: ReturnType<NonNullable<typeof window.__SDQ_E2E__>['getGraph']> | undefined;
    try {
      graph = window.__SDQ_E2E__?.getGraph();
    } catch {
      graph = undefined;
    }
    return {
      intervals: probe.intervals.size,
      raf: probe.raf,
      fxState: Boolean(state?.fx),
      fxNodes: document.querySelectorAll(fxSelector).length,
      running: Boolean(graph?.simulation?.running || state?.graph?.simulation?.running),
      sfx: (state?.sfx?.count ?? 0) + (state?.tones ?? 0),
      boss: Boolean(state?.boss),
      waveClock: state?.rogue?.live?.clock ?? null,
      orphans: document.querySelectorAll('[data-testid="boss-bar"], [data-testid="victory-screen"], [data-testid="fx-status"], [data-testid="combat-intro"]').length,
    };
  }, FX_SELECTOR);
}

/**
 * Provar que nada acontece pede uma janela de tempo real (não há estado a esperar): o relógio da própria página mede
 * a janela, com os timers e quadros dela rodando de verdade.
 */
export function quiet(page: Page, ms: number): Promise<void> {
  return page.evaluate((wait) => new Promise<void>((resolve) => setTimeout(resolve, wait)), ms);
}

/** Pedidos de quadro em `ms` (0 = nada se repete). */
export async function rafDuring(page: Page, ms: number): Promise<number> {
  const before = (await snapshot(page)).raf;
  await quiet(page, ms);
  return (await snapshot(page)).raf - before;
}
