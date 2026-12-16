import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MISSION_FIXTURES } from '@sdq/shared';
import { toCanvas, withoutCache } from '../mission/test-fixtures';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { resetSessionStore, setGraph } from '../session/session-store';
import { manualClock, type ManualClock } from '../mission/manual-clock';
import { setLocale } from '../i18n/locale';

const GREAT = MISSION_FIXTURES['url-shortener/great']!;

describe('Metas tab in the Missão panel (M-12)', () => {
  let container: HTMLDivElement;
  let clock: ManualClock;
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    clock = manualClock();
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => document.body.replaceChildren());

  it('AD-071: com movimento reduzido o destaque do tutorial e as marcas ficam paradas (nenhuma animação no bloco reduce)', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    const css = document.getElementById('sdq-goals-styles')?.textContent ?? '';
    const start = css.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(start).toBeGreaterThan(-1);
    let depth = 0;
    let end = css.indexOf('{', start);
    for (let i = end; i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}' && --depth === 0) {
        end = i;
        break;
      }
    }
    const reduce = css.slice(start, end + 1);
    expect(reduce).not.toMatch(/animation:\s*sdq-/);
    expect(reduce).not.toMatch(/@keyframes/);
    for (const sel of ['[data-tutorial-target="true"]', '[data-mission-focus="true"]', '.sdq-goals__btn[data-nudge="true"]', '.sdq-goals__mark[data-fresh="true"] svg path']) {
      const rule = new RegExp(`${sel.replace(/[[\]().*"=]/g, (c) => `\\${c}`)}\\s*\\{[^}]*animation:\\s*none`);
      expect(reduce, sel).toMatch(rule);
    }
  });

  it('AD-189: o tutorial da F1 diz o que a tela mostra em cada passo e, no fim, o que são as estrelas e a nota; a prática livre não', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', guidedMode: true, missionClock: clock });
    toCanvas(container);
    setGraph(withoutCache(GREAT));
    clock.advance(250);
    const teach = (): HTMLElement | null => container.querySelector<HTMLElement>('[data-testid="mission-teach"]');
    expect(teach()?.dataset.teach).toBe('cache');
    expect(teach()?.textContent).toMatch(/vida.*carga.*100/);
    setGraph(GREAT);
    clock.advance(250);
    expect(teach()?.dataset.teach).toBe('finish');
    expect(teach()?.textContent).toMatch(/estrela.*nota vai de 0 a 100/);
    setLocale('en');
    setGraph(withoutCache(GREAT));
    clock.advance(250);
    expect(teach()?.textContent).toMatch(/health.*load.*100%/);
  });

  it('AD-189: sem o tutorial guiado, nenhuma linha de explicação nas metas', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    toCanvas(container);
    setGraph(withoutCache(GREAT));
    clock.advance(250);
    expect(container.querySelector('[data-testid="mission-current"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mission-teach"]')).toBeNull();
  });

  it('__GAME_STATE__.mission.currentStepId moves past the cache step when the cache goes in', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    toCanvas(container);
    setGraph(withoutCache(GREAT));
    clock.advance(250);
    expect(window.__GAME_STATE__.mission?.currentStepId).toBe('cache');
    expect(window.__GAME_STATE__.mission?.done).toEqual(expect.arrayContaining(['client', 'store', 'door']));

    setGraph(GREAT);
    expect(window.__GAME_STATE__.mission?.currentStepId).toBe('cache');
    clock.advance(249);
    expect(window.__GAME_STATE__.mission?.currentStepId).toBe('cache');
    clock.advance(1);
    expect(window.__GAME_STATE__.mission?.currentStepId).toBeNull();
    expect(window.__GAME_STATE__.mission?.objectiveDone).toBe(true);
  });

  it('opens on Metas: identity, objective gauges, progress, current step with its live value, later steps by title', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    toCanvas(container);
    setGraph(withoutCache(GREAT));
    clock.advance(250);
    const q = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    expect(q('mission-tab-goals')?.getAttribute('aria-selected')).toBe('true');
    expect(q('mission-identity')?.querySelector('b')?.textContent).toBe('Encurtador de links');
    expect(q('mission-identity')?.textContent).toContain('Atalhos do Escriba');
    expect(container.querySelectorAll('[data-testid^="mission-gauge-"]')).toHaveLength(3);
    expect(q('mission-gauge-availability')?.title).toMatch(/instância só cai em todo deploy.*duas atrás do balanceador seguram/);
    expect(q('mission-progress')?.textContent).toBe('4 de 5 metas');
    expect(q('mission-step-cache')?.dataset.state).toBe('current');
    expect(q('mission-live')?.textContent).toMatch(/Acerto do cache: — · precisa de 80\u00a0%/);
    expect(q('mission-step-client')?.dataset.state).toBe('done');
    expect(q('mission-step-hold')?.dataset.state).toBe('done');
    expect(q('mission-reference')?.textContent).toContain('primeira submissão');

    q('mission-tab-problem')!.click();
    expect(q('mission-goals')).toBeNull();
    q('mission-tab-goals')!.click();
    expect(q('mission-goals')).not.toBeNull();
  });

  it('a step reopens silently when its piece is deleted', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    toCanvas(container);
    setGraph(GREAT);
    clock.advance(250);
    expect(window.__GAME_STATE__.mission?.currentStepId).toBeNull();
    setGraph(withoutCache(GREAT));
    clock.advance(250);
    expect(window.__GAME_STATE__.mission?.currentStepId).toBe('cache');
  });

  it('the free lab has no goals', () => {
    mountPhaseNavigation(container, { problemId: '__sandbox__', mode: 'sandbox', missionClock: clock });
    expect(window.__GAME_STATE__.mission ?? null).toBeNull();
  });
});
