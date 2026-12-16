import { expect, test } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';

/**
 * Feedback de playtest: "fiquei perdido de como jogar… o que significa aquela coisa". Quem nunca viu o jogo: a primeira
 * visita ao /play leva ao tutorial por um caminho óbvio (o botão principal do Quadro, sem repetir o convite mais de duas
 * vezes, AD-170); o tutorial diz o que são as runas, as setas, a horda, os números, as barras, o gargalo, as estrelas e a
 * nota; e o Inspetor tem "O que é isso?" para cada número do cartão (AD-189).
 */
test('primeira visita: o botão principal abre o tutorial, que explica a tela passo a passo, e o Inspetor explica o cartão', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    if (window.sessionStorage.getItem('sdq-tutorial-e2e')) return;
    window.sessionStorage.setItem('sdq-tutorial-e2e', '1');
    window.localStorage.clear();
    window.localStorage.setItem('sdq-intro-seen', '1');
    window.localStorage.setItem('sdq-locale', 'pt-BR');
  });
  await page.goto('/play');
  await expect(page.getByTestId('problem-library')).toBeVisible();

  const invites = await page.locator('button:visible, a:visible').evaluateAll((els) => els.filter((el) => /tutorial/i.test(el.textContent ?? '')).length);
  expect(invites).toBeGreaterThanOrEqual(1);
  expect(invites).toBeLessThanOrEqual(2);
  const play = page.getByTestId('library-arena-play');
  await expect(play).toContainText('tutorial');
  await play.click();

  await expect.poll(() => page.evaluate(() => ({ phase: window.__GAME_STATE__.phase, guided: window.__GAME_STATE__.guidedMode, id: window.__GAME_STATE__.problemId }))).toEqual({ phase: 'canvas', guided: true, id: 'url-shortener' });
  const intro = page.getByTestId('combat-intro');
  await expect(intro).toContainText('horda');
  await expect(intro).toContainText('runa');
  await expect(intro).toContainText('setas');
  await page.getByTestId('combat-intro-close').click();

  const teach = page.getByTestId('mission-teach');
  await expect(teach).toHaveAttribute('data-teach', 'door');
  await expect(teach).toContainText('req/s');
  await expect(teach).toContainText('réplicas');

  const setGraph = (key: string) => page.evaluate((g) => window.__SDQ_E2E__!.setGraph({ ...g, simulation: window.__SDQ_E2E__!.getGraph().simulation }), MISSION_FIXTURES[key]!);
  await setGraph('url-shortener/ok');
  await expect(teach).toHaveAttribute('data-teach', 'cache');
  await expect(teach).toContainText('vida');
  await expect(teach).toContainText('carga');

  await setGraph('url-shortener/great');
  await expect(teach).toHaveAttribute('data-teach', 'finish');
  await expect(teach).toContainText('estrela');
  await expect(teach).toContainText('nota');

  await page.evaluate(() => (window as unknown as { __BLUEPRINT__: { selectNode(id: string): void } }).__BLUEPRINT__.selectNode('app'));
  const rail = page.getByTestId('canvas-rail-inspector');
  if (await rail.isVisible()) await rail.click();
  else await page.evaluate(() => document.querySelector<HTMLElement>('[data-testid="canvas-tab-inspector"]')?.click());
  const legend = page.getByTestId('inspector-legend');
  await expect(legend).toBeVisible();
  await page.getByTestId('inspector-legend-open').click();
  await expect(legend).toHaveAttribute('open', '');
  const terms = await legend.locator('li').evaluateAll((lis) => lis.map((li) => (li as HTMLElement).dataset.term));
  expect(terms).toEqual(['rune', 'arrow', 'in', 'out', 'success', 'latency', 'load', 'hp', 'bottleneck', 'horde']);
  await expect(legend.locator('li[data-term="bottleneck"]')).toContainText('Gargalo');
  /* a horda segue rodando e o Inspetor se redesenha: a legenda continua aberta */
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.graph.simulation?.running)).toBe(true);
  await page.evaluate(() => window.__SDQ_E2E__!.setGraph(window.__SDQ_E2E__!.getGraph()));
  await expect(page.getByTestId('inspector-legend')).toHaveAttribute('open', '');
});
