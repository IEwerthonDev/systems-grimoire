import { expect, test } from '@playwright/test';
import { coveredButtons, emptyBoardPoint, mission, openTutorial, quiet, setAppReplicas, showGoals } from './dicas-sem-pressa-support';

/** AD-190 e AD-191 no toque: nada some sozinho, nada tampa controle, tocar no quadro recolhe a dica (não fecha), e o Mentor é um toque. */
test('tutorial no celular: dica fica 30 s sem tampar controle, toque fora não fecha, relê e pede dica ao Mentor', async ({ page }) => {
  test.setTimeout(120_000);
  const api = await openTutorial(page);
  const intro = page.getByTestId('combat-intro');
  const carry = page.getByTestId('demo-carry');
  await expect(intro).toBeVisible();
  await expect(carry).toBeVisible();

  await quiet(page, 30_000);
  await expect(intro).toBeVisible();
  await expect(carry).toBeVisible();
  expect(await coveredButtons(page, 'combat-intro')).toEqual([]);
  expect(await coveredButtons(page, 'demo-carry')).toEqual([]);

  /* tocar no quadro não fecha: a dica recolhe em "Ver dica de novo" e volta inteira num toque */
  const spot = await emptyBoardPoint(page);
  await page.touchscreen.tap(spot.x, spot.y);
  await expect(intro).toHaveAttribute('data-collapsed', 'true');
  await expect(carry).toBeVisible();
  expect(await coveredButtons(page, 'combat-intro')).toEqual([]);
  await page.getByTestId('combat-intro-expand').tap();
  await expect(intro).toHaveAttribute('data-collapsed', 'false');
  await expect(intro).toContainText('runa');

  await page.getByTestId('demo-carry').getByRole('button').tap();
  await expect(carry).toHaveCount(0);
  await page.getByTestId('combat-intro-close').tap();
  await expect(intro).toHaveCount(0);

  await showGoals(page);
  await page.getByTestId('mission-tip-reread').tap();
  await expect(intro).toBeVisible();
  await page.getByTestId('combat-intro-close').tap();

  await showGoals(page);
  await expect(page.getByTestId('mission-mentor-hint')).toBeVisible();
  for (const n of [10, 1, 10, 1]) {
    await setAppReplicas(page, n);
    await quiet(page, 600);
    expect((await mission(page)).currentStepId).toBe('door');
  }
  await expect.poll(async () => (await mission(page)).mentorOffer).toBe('door');
  await expect(page.getByTestId('mission-mentor-offer')).toBeVisible();
  for (const n of [10, 1, 10, 1]) {
    await setAppReplicas(page, n);
    await quiet(page, 600);
  }
  expect((await mission(page)).mentorOffers).toBe(1);
  expect(api.mentorCalls()).toBe(0);

  await page.getByTestId('mission-mentor-hint').tap();
  await expect(page.getByText('Ponha um Load Balancer na frente das réplicas.')).toBeVisible();
  expect(api.mentorCalls()).toBe(1);
});
