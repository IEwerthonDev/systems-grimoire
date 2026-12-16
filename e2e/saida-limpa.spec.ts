import { expect, test, type Page } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';
import { installLeakProbe, quiet, rafDuring, snapshot } from './leak-probe';
import { openBossMission, releaseHorde } from './boss-support';

/**
 * Sair do canvas com a horda rodando (missão, Laboratório, Ultimato) por qualquer caminho — Início, link da landing no
 * "Mais ações", voltar do navegador — para a horda e tira todo efeito: nada de acerto, dano ou som seguindo no Quadro
 * ou na landing (feedback de playtest: "voltei para a Home e ainda ficou parecendo alguns hits").
 */
type Mode = 'missao' | 'laboratorio' | 'ultimato';
type Exit = 'inicio' | 'landing' | 'voltar';

async function seed(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (window !== window.top) return;
    window.localStorage.setItem('sdq-intro-seen', '1');
    window.localStorage.setItem('sdq-locale', 'pt-BR');
    window.localStorage.setItem('sdq-ultimato-intro-count', '9');
    window.localStorage.setItem('sdq-e2e-wave-ms', '60000');
  });
}

/** Mexe no desenho com a horda rodando: o motor reavalia e os efeitos de dano começam a cair. */
async function nudge(page: Page): Promise<void> {
  await page.evaluate(() => {
    const hooks = window.__SDQ_E2E__!;
    const g = hooks.getGraph();
    hooks.setGraph({ ...g, nodes: g.nodes.map((n) => ({ ...n, position: { ...n.position, x: n.position.x + 0.01 } })) });
  });
}

async function enter(page: Page, mode: Mode, viaLanding: boolean): Promise<void> {
  if (mode === 'ultimato') {
    if (viaLanding) {
      await page.goto('/');
      await page.getByTestId('landing-play-guest').click();
      await expect(page.getByTestId('problem-library')).toBeVisible();
      await page.getByTestId('library-arena-ultimatum').click();
    } else {
      await page.goto('/play?ultimato=123');
    }
    test.skip(!(await page.getByTestId('rogue-hud').waitFor({ timeout: 10_000 }).then(() => true, () => false)), 'Ultimato desligado neste build');
    await page.evaluate(() => {
      const hooks = window.__SDQ_E2E__!;
      const g = hooks.getGraph();
      hooks.setGraph({ ...g, nodes: g.nodes.map((x) => (x.type === 'app_server' ? { ...x, replicas: 1 } : x)) });
    });
    await page.getByTestId('rogue-start-wave').click();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.rogue?.live?.clock ?? 0), { timeout: 15_000 }).toBeGreaterThan(1);
  } else {
    if (viaLanding) {
      await page.goto('/');
      await page.getByTestId('landing-play-guest').click();
    } else {
      await page.goto('/play');
    }
    await expect(page.getByTestId('problem-library')).toBeVisible();
    if (mode === 'missao') {
      await page.getByTestId('problem-tutorial-url-shortener').click();
      await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
      const intro = page.getByTestId('combat-intro-close');
      if (await intro.isVisible().catch(() => false)) await intro.click();
      /* o som só toca depois de um gesto (bloqueio de autoplay do navegador): parar e soltar a horda de novo */
      await page.getByTestId('sim-start').click();
      await expect.poll(async () => (await snapshot(page)).running).toBe(false);
      await page.getByTestId('sim-start').click();
    } else {
      await page.getByTestId('library-sandbox-cta').click();
      await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
      await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['url-shortener/bad']!);
      await page.getByTestId('sim-rps').fill('20000');
      await page.getByTestId('sim-rps').press('Enter');
      await page.getByTestId('sim-start').click();
    }
    await expect.poll(async () => (await snapshot(page)).running).toBe(true);
  }
  await nudge(page);
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.fx?.count ?? 0), { timeout: 10_000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await snapshot(page)).sfx, { timeout: 10_000 }).toBeGreaterThan(0);
}

async function leave(page: Page, exit: Exit): Promise<void> {
  if (exit === 'inicio') {
    await page.getByTestId('phase-back').click();
    await expect(page.getByTestId('problem-library')).toBeVisible();
  } else if (exit === 'landing') {
    await page.getByTestId('canvas-more').click();
    await page.getByTestId('canvas-intro-link').click();
    await expect(page.getByTestId('landing')).toBeVisible();
  } else {
    await page.goBack();
    await expect(page.getByTestId('landing')).toBeVisible();
  }
}

for (const mode of ['missao', 'laboratorio', 'ultimato'] as const) {
  for (const exit of ['inicio', 'landing', 'voltar'] as const) {
    test(`${mode} com a horda rodando → sair por ${exit}: horda parada, nenhum efeito, nenhum som novo`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await seed(page);
      await installLeakProbe(page);
      await enter(page, mode, exit === 'voltar');
      const during = await snapshot(page);
      expect(during.fxState).toBe(true);

      await leave(page, exit);
      await quiet(page, 300);
      const after = await snapshot(page);
      expect(after.running).toBe(false);
      expect(after.fxState).toBe(false);
      expect(after.fxNodes).toBe(0);
      expect(after.orphans).toBe(0);
      expect(after.boss).toBe(false);
      expect(after.intervals).toBe(0);

      /* acerto repetido do diretor sai a cada 1,4 s com a horda: 3 s sem som novo nem relógio da onda andando */
      await quiet(page, 3000);
      const later = await snapshot(page);
      expect(later.sfx).toBe(after.sfx);
      expect(later.waveClock).toBe(after.waveClock);
      expect(later.fxNodes).toBe(0);
    });
  }
}

test('missão → Início com Reduzir movimento: no Quadro nada pede quadro de animação', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);
  await installLeakProbe(page);
  await enter(page, 'missao', false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await leave(page, 'inicio');
  await quiet(page, 800);
  expect(await rafDuring(page, 2000)).toBeLessThanOrEqual(2);
});

test('voltar da landing para o jogo depois de sair no meio da horda abre o Quadro com o rascunho para continuar', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);
  await installLeakProbe(page);
  await enter(page, 'missao', true);
  await leave(page, 'voltar');
  await page.goForward();
  await expect(page.getByTestId('problem-library')).toBeVisible();
  await expect(page.getByTestId('resume-draft')).toBeVisible();
  const s = await snapshot(page);
  expect(s.running).toBe(false);
  expect(s.fxNodes).toBe(0);
});

test('vídeo vertical gravando: sair do Laboratório no meio cancela a gravação, nada baixa nem avisa depois no Quadro', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);
  await installLeakProbe(page);
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  test.skip(!(await page.evaluate(() => typeof MediaRecorder !== 'undefined')), 'navegador sem MediaRecorder');
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['url-shortener/bad']!);
  const downloads: string[] = [];
  page.on('download', (d) => downloads.push(d.suggestedFilename()));
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('video-export').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.videoExport?.status ?? null)).toBe('recording');
  await leave(page, 'inicio');
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.videoExport?.status ?? null)).toBe('cancelled');
  /* a gravação dura 12 s: espera passar do fim dela */
  await quiet(page, 13_000);
  expect(downloads).toEqual([]);
  expect(await page.evaluate(() => window.__GAME_STATE__.videoExport?.status ?? null)).toBe('cancelled');
  await expect(page.locator('[data-testid="video-export-ready"], [data-testid="video-export-failed"]')).toHaveCount(0);
  expect(await page.locator('canvas[aria-hidden="true"]').count()).toBe(0);
});

test('chefe da D1 no meio da luta → Início: o tique do chefe para e a barra some', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await installLeakProbe(page);
  await openBossMission(page);
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph({ ...g, simulation: window.__SDQ_E2E__!.getGraph().simulation }), MISSION_FIXTURES['delivery-app/great']!);
  await releaseHorde(page, 1);
  await expect(page.getByTestId('boss-bar')).toBeVisible();
  await leave(page, 'inicio');
  await quiet(page, 300);
  const after = await snapshot(page);
  expect({ boss: after.boss, orphans: after.orphans, running: after.running, intervals: after.intervals }).toEqual({ boss: false, orphans: 0, running: false, intervals: 0 });
});

test('Laboratório → voltar para a landing → CTA da demo abre o tutorial guiado limpo (sem a sessão de antes por baixo)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);
  await installLeakProbe(page);
  await enter(page, 'laboratorio', true);
  await leave(page, 'voltar');
  await page.getByTestId('landing-demo').scrollIntoViewIfNeeded();
  for (const id of ['landing-demo-release', 'landing-demo-replica', 'landing-demo-release']) {
    await page.getByTestId(id).click();
    await quiet(page, 50);
  }
  await expect(page.getByTestId('landing-demo-cta')).toBeVisible();
  await page.getByTestId('landing-demo-cta').click();
  await expect.poll(() => page.evaluate(() => ({ id: window.__GAME_STATE__.problemId, guided: window.__GAME_STATE__.guidedMode, mode: window.__GAME_STATE__.mode }))).toEqual({ id: 'url-shortener', guided: true, mode: 'study' });
  await expect(page.getByTestId('demo-carry')).toBeVisible();
  await expect(page.getByTestId('phase-back')).toHaveCount(1);
});
