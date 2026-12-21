import { expect, type Page } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';
import { quiet } from './leak-probe';

/**
 * Feedback de jogador no X: "as caixas de mensagem no tutorial somem meio rápido e eu leio muito devagar" (AD-190) e
 * "seria interessante usar algum modelo para dar umas dicas" (o Mentor já existe; faltava achar, AD-191).
 */
export async function openTutorial(page: Page): Promise<{ mentorCalls: () => number; mentorMode: (m: 'ok' | 'limit') => void }> {
  await page.addInitScript(() => {
    if (window !== window.top || window.sessionStorage.getItem('sdq-dicas-e2e')) return;
    window.sessionStorage.setItem('sdq-dicas-e2e', '1');
    window.localStorage.clear();
    window.localStorage.setItem('sdq-intro-seen', '1');
    window.localStorage.setItem('sdq-locale', 'pt-BR');
  });
  let calls = 0;
  let mode: 'ok' | 'limit' = 'ok';
  await page.route('**/api/mentor', async (route) => {
    calls += 1;
    const body = route.request().postDataJSON() as { action?: string };
    if (mode === 'limit') return route.fulfill({ status: 429, json: { error: 'Too many requests' } });
    return route.fulfill({ json: { action: body.action, title: 'Dica do Mentor', body: 'Ponha um Load Balancer na frente das réplicas.' } });
  });
  await page.goto('/play?tutorial=f1');
  await expect.poll(() => page.evaluate(() => ({ phase: window.__GAME_STATE__?.phase, guided: window.__GAME_STATE__?.guidedMode }))).toEqual({ phase: 'canvas', guided: true });
  return { mentorCalls: () => calls, mentorMode: (m) => void (mode = m) };
}

type Rect = { left: number; top: number; right: number; bottom: number };

/** Botões visíveis fora do cartão que ele cobriria (o cartão não pode tampar controle nenhum). */
export const coveredButtons = (page: Page, testId: string): Promise<string[]> =>
  page.evaluate((id) => {
    const card = document.querySelector(`[data-testid="${id}"]`);
    if (!card) return ['(sem cartão)'];
    const c = card.getBoundingClientRect();
    const hit = (r: Rect) => r.left < c.right - 1 && c.left < r.right - 1 && r.top < c.bottom - 1 && c.top < r.bottom - 1;
    return [...document.querySelectorAll<HTMLElement>('button, a[href]')]
      .filter((b) => !card.contains(b) && b.offsetParent !== null && getComputedStyle(b).visibility !== 'hidden')
      .filter((b) => b.getBoundingClientRect().width > 0 && hit(b.getBoundingClientRect()))
      .map((b) => b.dataset.testid ?? b.textContent?.trim() ?? '?');
  }, testId);

/** O painel de metas, onde mora a meta atual (no celular em pé, a aba Missão; deitado, o botão Missão ao lado). */
export async function showGoals(page: Page): Promise<void> {
  const current = page.getByTestId('mission-current');
  if (await current.isVisible()) return;
  for (const id of ['tabbar-mission', 'canvas-land-mission', 'canvas-left-mission']) {
    const btn = page.getByTestId(id);
    if (await btn.isVisible()) {
      await btn.click();
      break;
    }
  }
  await expect(current).toBeVisible();
}

/** Um ponto do quadro sem peça, seta nem controle por cima: tocar ali é "quero agir no quadro". */
export const emptyBoardPoint = (page: Page): Promise<{ x: number; y: number }> =>
  page.evaluate(() => {
    const board = document.querySelector<HTMLElement>('#blueprint-root')!.getBoundingClientRect();
    for (let fy = 0.15; fy < 0.9; fy += 0.05)
      for (let fx = 0.05; fx < 0.95; fx += 0.05) {
        const x = Math.round(board.left + board.width * fx);
        const y = Math.round(board.top + board.height * fy);
        const el = document.elementFromPoint(x, y);
        if (el && el.closest('#blueprint-root') && !el.closest('.sdq-node, [data-edge-id], button, a')) return { x, y };
      }
    throw new Error('sem ponto vazio no quadro');
  });

export async function hideGoals(page: Page): Promise<void> {
  const close = page.getByTestId('canvas-panel-close');
  if (await page.getByTestId('tabbar-mission').isVisible() && (await close.isVisible())) await close.click();
}

/**
 * O desenho de referência da F1 sem o Load Balancer (a meta "Porta de entrada" segue aberta) com N réplicas do App
 * Server: ×10 segura a horda, ×1 cai.
 */
export const setAppReplicas = (page: Page, n: number) =>
  page.evaluate(
    ([g, replicas]) => {
      const lb = g.nodes.find((node) => node.type === 'load_balancer')!;
      const into = g.edges.filter((e) => e.to === lb.id).map((e) => e.from);
      const out = g.edges.filter((e) => e.from === lb.id).map((e) => e.to);
      const edges = g.edges.filter((e) => e.from !== lb.id && e.to !== lb.id);
      for (const a of into) for (const b of out) edges.push({ id: `direto-${a}-${b}`, from: a, to: b, direction: 'forward' });
      window.__SDQ_E2E__!.setGraph({
        ...g,
        simulation: window.__SDQ_E2E__!.getGraph().simulation,
        edges,
        nodes: g.nodes.filter((node) => node.id !== lb.id).map((node) => (node.type === 'app_server' ? { ...node, replicas } : node)),
      });
    },
    [MISSION_FIXTURES['url-shortener/ok']!, n] as const,
  );

export const mission = (page: Page) => page.evaluate(() => window.__GAME_STATE__.mission!);

export { quiet };
