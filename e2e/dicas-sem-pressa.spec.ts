import { expect, test } from '@playwright/test';
import { coveredButtons, hideGoals, mission, openTutorial, quiet, setAppReplicas, showGoals } from './dicas-sem-pressa-support';

/**
 * "As caixas de mensagem no tutorial somem meio rápido e eu leio muito devagar" (AD-190, WCAG 2.2.1): a dica do
 * tutorial e o recado da demo continuam na tela depois de 30 s parados, fecham com "Entendi"/× e com Esc, e a última
 * dá para reler pela meta atual. "Seria interessante usar algum modelo para dar umas dicas" (AD-191): o Mentor tem
 * entrada ao lado da meta, a oferta quando empaca aparece uma vez só e a IA só roda no clique.
 */
test('tutorial: dica fica 30 s, fecha com Esc e "Entendi", relê; Mentor sob pedido, oferta uma vez e regra quando a IA falha', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const api = await openTutorial(page);
  const intro = page.getByTestId('combat-intro');
  const carry = page.getByTestId('demo-carry');
  await expect(intro).toBeVisible();
  await expect(carry).toBeVisible();

  await quiet(page, 30_000);
  await expect(intro).toBeVisible();
  await expect(intro).toContainText('runa');
  await expect(carry).toBeVisible();
  expect(await coveredButtons(page, 'combat-intro')).toEqual([]);

  /* Esc fecha o cartão mais novo (o recado), sem tocar no outro; "Entendi" fecha a dica */
  await page.keyboard.press('Escape');
  await expect(carry).toHaveCount(0);
  await expect(intro).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(intro).toHaveCount(0);

  await showGoals(page);
  await page.getByTestId('mission-tip-reread').click();
  await expect(intro).toBeVisible();
  await expect(intro).toContainText('runa');
  await page.getByTestId('combat-intro-close').click();
  await expect(intro).toHaveCount(0);

  /* Mentor: entrada visível na meta, nada vai para /api/mentor sem clique */
  const ask = page.getByTestId('mission-mentor-hint');
  await expect(ask).toBeVisible();
  await expect(page.getByTestId('mission-mentor-note')).toContainText('Não muda a nota');
  await expect(page.getByTestId('mission-mentor-offer')).toHaveCount(0);

  /* a horda derruba o desenho 2 vezes na mesma meta: a oferta aparece uma vez só */
  for (const n of [10, 1, 10, 1]) {
    await setAppReplicas(page, n);
    await quiet(page, 600);
    expect((await mission(page)).currentStepId).toBe('door');
  }
  await expect.poll(async () => (await mission(page)).mentorOffer).toBe('door');
  await expect(page.getByTestId('mission-mentor-offer')).toBeVisible();
  await expect(ask).toHaveAttribute('data-nudge', 'static');
  expect(await page.evaluate(() => document.activeElement?.closest('[data-testid="mission-current"]') ?? null)).toBeNull();
  await page.getByTestId('mission-mentor-offer-dismiss').click();
  await expect(page.getByTestId('mission-mentor-offer')).toHaveCount(0);
  for (const n of [10, 1, 10, 1]) {
    await setAppReplicas(page, n);
    await quiet(page, 600);
  }
  await expect.poll(async () => (await mission(page)).currentStepId).toBe('door');
  expect((await mission(page)).mentorOffers).toBe(1);
  await expect(page.getByTestId('mission-mentor-offer')).toHaveCount(0);
  expect(api.mentorCalls()).toBe(0);

  await page.getByTestId('mission-mentor-hint').click();
  await expect(page.getByText('Ponha um Load Balancer na frente das réplicas.')).toBeVisible();
  expect(api.mentorCalls()).toBe(1);

  /* IA no limite: a dica sai das regras do motor, dizendo por quê */
  api.mentorMode('limit');
  await page.getByTestId('mentor-action-hint').click();
  await expect(page.getByTestId('mentor-rule-why')).toContainText('limite');
  await expect(page.getByTestId('mentor-rule-hint')).not.toBeEmpty();
  expect(api.mentorCalls()).toBe(2);
  await hideGoals(page);
});
