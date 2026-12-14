import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getMission, getProblem, localizeProblem, MISSION_FIXTURES } from '@sdq/shared';
import { mountPhaseNavigation } from './phase-navigation';
import { getRequirements, getSession, resetSessionStore, setGraph } from './session-store';
import { manualClock } from '../mission/manual-clock';
import { setLocale } from '../i18n/locale';
import { filterMissionSimChange, metricsSlo, promisedSlo } from './mission-contract';
import { loadProgressState } from '../storage/progress';

const q = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe('mission contract helpers', () => {
  it('Métricas: the p99 SLO is the mission goal (F1 80 ms, 120 ms with a Mobile App), not the generic 200 ms', () => {
    const f1 = getMission('url-shortener')!;
    expect(metricsSlo(f1, { availabilityTarget: 99.9 }).latencyP99TargetMs).toBe(80);
    expect(metricsSlo(f1, { availabilityTarget: 99.9 }, { mobile: true }).latencyP99TargetMs).toBe(120);
    expect(metricsSlo(f1, { availabilityTarget: 99.9, latencyP99TargetMs: 200 }).latencyP99TargetMs).toBe(80);
    expect(metricsSlo(undefined, { availabilityTarget: 99.5 })).toEqual({ availabilityTarget: 99.5 });
  });

  it('the SLO is what the player promised; nothing promised keeps only the availability fallback', () => {
    expect(promisedSlo(['Redirecionamento com p99 ≤ 80 ms', 'Disponibilidade ≥ 99,9 %'], 99)).toEqual({ availabilityTarget: 99.9, latencyP99TargetMs: 80 });
    expect(promisedSlo([], 99.5)).toEqual({ availabilityTarget: 99.5 });
  });

  it('AD-159: com Mobile App no desenho, incidentes e sondas seguem a meta do celular que o jogador prometeu', () => {
    const f1 = ['Redirecionamento com p99 ≤ 80 ms (120 ms com Mobile App: o trecho de rádio do celular custa 40 ms)'];
    expect(promisedSlo(f1, 99).latencyP99TargetMs).toBe(80);
    expect(promisedSlo(f1, 99, { mobile: false }).latencyP99TargetMs).toBe(80);
    expect(promisedSlo(f1, 99, { mobile: true }).latencyP99TargetMs).toBe(120);
  });

  it('in a mission only running and speed get through', () => {
    expect(filterMissionSimChange({ rps: 1, readRatio: 2, running: true, speed: 5 })).toEqual({ running: true, speed: 5 });
  });
});

describe('the single briefing step and the live contract (F1, F3)', () => {
  let container: HTMLDivElement;
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => document.body.replaceChildren());

  it('one frame with progress holds the ask, the sums and the requirements', () => {
    mountPhaseNavigation(container, { problemId: 'rate-limiter', mode: 'study', missionClock: manualClock() });
    const step = q(container, 'brief-step')!;
    expect(step.hidden).toBe(false);
    expect(step.contains(q(container, 'briefing-panel'))).toBe(true);
    expect(step.contains(q(container, 'estimate-panel'))).toBe(true);
    expect(step.contains(q(container, 'requirements-panel'))).toBe(true);
    expect(q(container, 'brief-step-count')!.textContent).toBe('Passo 1 de 3');
    q(container, 'briefing-start')!.click();
    expect(q(container, 'brief-step-count')!.textContent).toBe('Passo 2 de 3');
    q(container, 'brief-step-briefing')!.click();
    expect(getSession()?.phase).toBe('briefing');
  });

  it('skipping says planning is a bonus (AD-114), then goes to the canvas', () => {
    mountPhaseNavigation(container, { problemId: 'rate-limiter', mode: 'study', missionClock: manualClock() });
    q(container, 'brief-step-skip')!.click();
    expect(q(container, 'brief-step-warn')!.hidden).toBe(false);
    expect(q(container, 'brief-step-warn')!.textContent).toContain('estrela de planejamento');
    expect(getSession()?.phase).toBe('briefing');
    q(container, 'brief-step-skip-confirm')!.click();
    expect(getSession()?.phase).toBe('canvas');
    expect(q(container, 'brief-step')!.hidden).toBe(true);
  });

  it('the chips mix in the decoys, and picked requirements become live goals on the canvas', () => {
    const mission = getMission('rate-limiter')!;
    const clock = manualClock();
    mountPhaseNavigation(container, { problemId: 'rate-limiter', mode: 'study', missionClock: clock });
    q(container, 'briefing-start')!.click();
    q(container, 'estimate-skip')!.click();
    const decoy = mission.contract.decoys[0]!.text['pt-BR'];
    const chips = [...container.querySelectorAll<HTMLButtonElement>('[data-suggestion-text]')];
    expect(chips.map((c) => c.dataset.suggestionText)).toContain(decoy);
    for (const chip of chips) chip.click();
    expect(getRequirements().functional).toContain(decoy);
    q(container, 'requirements-advance')!.click();
    setGraph(MISSION_FIXTURES['rate-limiter/great']!);
    clock.advance(1_000);
    const panel = q(container, 'contract-goals')!;
    expect(panel.hidden).toBe(false);
    const total = getProblem('rate-limiter')!.suggestedRequirements!;
    expect(q(container, 'contract-count')!.textContent).toBe(`${total.functional.length + total.nonFunctional.length} de ${total.functional.length + total.nonFunctional.length} cumpridos`);
    expect(panel.querySelectorAll('li[data-status="out_of_scope"]').length).toBe(mission.contract.decoys.length);
  });

  it('Métricas in F1 with nothing promised shows the mission p99 goal (≤ 80 ms, 120 with a Mobile App)', async () => {
    const { getGameState } = await import('../test-hook');
    const clock = manualClock();
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    q(container, 'brief-step-skip')!.click();
    q(container, 'brief-step-skip-confirm')!.click();
    const great = MISSION_FIXTURES['url-shortener/great']!;
    setGraph(great);
    clock.advance(1_000);
    const latency = () => getGameState().liveMetrics?.slo.find((s) => s.id === 'latency_p99')?.target;
    await vi.waitFor(() => expect(latency()).toBe('≤ 80ms'));
    setGraph({ ...great, nodes: great.nodes.map((n) => (n.type === 'client_web' ? { ...n, type: 'client_mobile' } : n)) });
    clock.advance(1_000);
    await vi.waitFor(() => expect(latency()).toBe('≤ 120ms'));
  });

  it('nothing promised: the contract says 25 points stay at zero', () => {
    const clock = manualClock();
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    q(container, 'brief-step-skip')!.click();
    q(container, 'brief-step-skip-confirm')!.click();
    setGraph(MISSION_FIXTURES['url-shortener/great']!);
    clock.advance(1_000);
    expect(q(container, 'contract-empty')).not.toBeNull();
  });

  it('C6: asking the mentor in a mission counts as a hint for "unaided"', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: manualClock() });
    q(container, 'brief-step-skip')!.click();
    q(container, 'brief-step-skip-confirm')!.click();
    const reqs = localizeProblem(getProblem('url-shortener')!, 'pt-BR').suggestedRequirements;
    expect(reqs.functional.length).toBeGreaterThan(0);
    q(container, 'mentor-action-hint')?.click();
    expect(loadProgressState().quests['url-shortener']?.hintL3).toBe(true);
  });
});
