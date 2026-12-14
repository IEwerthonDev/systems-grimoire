import { expect, test } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';
import { openPlanning, PRINTS, routeStructuralJudge, unlockF2 } from './contract-support';
import { closeVictory } from './victory-support';

const GREAT = MISSION_FIXTURES['rate-limiter/great']!;

test('passo único, carga da missão e prometido × entregue no toque', async ({ page }, info) => {
  await unlockF2(page);
  await routeStructuralJudge(page);
  await page.goto('/play');
  await page.getByTestId('problem-study-rate-limiter').click();
  await openPlanning(page);
  await expect(page.getByTestId('brief-step')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  const pills = page.locator('.sdq-brief-step__pill');
  for (let i = 0; i < (await pills.count()); i += 1) expect((await pills.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.getByTestId('estimate-input-replicas').fill('10');
  await page.getByTestId('estimate-continue').click();
  const chips = page.locator('[data-suggestion-text]');
  for (let i = 0; i < 3; i += 1) await chips.nth(i).click();
  await page.screenshot({ path: `${PRINTS}/${info.project.name}-01-passo-unico.png` });
  await page.getByTestId('requirements-advance').click();
  if (await page.getByTestId('requirements-advance').isVisible()) await page.getByTestId('requirements-advance').click();
  await expect(page.getByTestId('component-palette')).toBeAttached();
  await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), GREAT);
  await expect(page.getByTestId('dock-load')).toBeVisible();
  await expect(page.getByTestId('dock-load')).toContainText('Carga da missão');
  await expect(page.getByTestId('sim-traffic')).toBeHidden();
  const load = (await page.getByTestId('dock-load').boundingBox())!;
  expect(load.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: `${PRINTS}/${info.project.name}-02-canvas-carga-da-missao.png` });
  const portrait = page.viewportSize()!.height > page.viewportSize()!.width;
  const sideways = page.getByTestId('canvas-land-mission');
  const missionButton = portrait ? page.getByTestId('tabbar-mission') : (await sideways.isVisible()) ? sideways : page.getByTestId('canvas-left-mission');
  await expect(missionButton).toBeVisible();
  expect((await missionButton.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await missionButton.tap();
  if (!(await page.getByTestId('contract-goals').isVisible())) await page.getByTestId('mission-tab-goals').tap();
  await expect(page.getByTestId('contract-goals')).toBeVisible();
  await expect(page.getByTestId('contract-count')).toHaveText(/\d+ de \d+ cumpridos/);
  await page.screenshot({ path: `${PRINTS}/${info.project.name}-02b-metas-do-contrato-no-canvas.png` });
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.querySelector('[data-testid=submit-button]') as HTMLButtonElement).click());
  await expect(page.getByTestId('result-contract-summary')).toBeVisible();
  await closeVictory(page);
  await page.getByTestId('result-tab-requirements').click();
  await expect(page.getByTestId('result-contract')).toBeVisible();
  await page.getByTestId('result-contract').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${PRINTS}/${info.project.name}-03-resultado-prometido-x-entregue.png` });
});

test('requisitos no toque: chip rolado até a vista não fica sob o Início nem sob a barra de passos', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
  await page.goto('/play');
  await page.getByTestId('problem-study-url-shortener').click();
  await openPlanning(page);
  await page.getByTestId('estimate-continue').click();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('requirements');
  const chips = page.locator('[data-suggestion-text]');
  expect(await chips.count()).toBeGreaterThan(3);
  const covered = await page.evaluate(() => {
    const step = document.querySelector<HTMLElement>('[data-testid="brief-step"]')!;
    const bar = step.querySelector<HTMLElement>('.sdq-brief-step__bar')!;
    const back = document.querySelector<HTMLElement>('[data-testid="phase-back"]');
    const out: string[] = [];
    for (const chip of document.querySelectorAll<HTMLElement>('[data-suggestion-text]')) {
      step.scrollTop = step.scrollHeight;
      chip.scrollIntoView({ block: 'start' });
      const c = chip.getBoundingClientRect();
      const b = bar.getBoundingClientRect();
      if (c.top < b.bottom - 0.5) out.push(`${chip.dataset.suggestionText} sob a barra (${c.top} < ${b.bottom})`);
      const k = back?.getBoundingClientRect();
      if (k && k.height > 0 && c.top < k.bottom && c.bottom > k.top && c.left < k.right && c.right > k.left) out.push(`${chip.dataset.suggestionText} sob o Início`);
    }
    return out;
  });
  expect(covered).toEqual([]);
});
