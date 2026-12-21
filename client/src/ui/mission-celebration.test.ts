import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MISSION_FIXTURES } from '@sdq/shared';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { resetSessionStore, setGraph } from '../session/session-store';
import { manualClock, type ManualClock } from '../mission/manual-clock';
import { toCanvas, withAppReplicas, withoutCache } from '../mission/test-fixtures';
import { setLocale } from '../i18n/locale';
import { mountMissionCelebration } from './mission-celebration';
import { readingMs } from './reading-time';
import * as gameSounds from '../audio/game-sounds';

const GREAT = MISSION_FIXTURES['url-shortener/great']!;

describe('goal celebration (M-14)', () => {
  let container: HTMLDivElement;
  let clock: ManualClock;
  const q = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    clock = manualClock();
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('announces the met goal and the next one to screen readers, shows the notice and plays the goal sound', () => {
    const play = vi.spyOn(gameSounds, 'playGameSound').mockImplementation(() => undefined);
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    toCanvas(container);
    setGraph(withoutCache(withAppReplicas(GREAT, 2)));
    clock.advance(250);
    play.mockClear();

    setGraph(withAppReplicas(GREAT, 2));
    clock.advance(250);
    expect(q('goal-announcer')!.getAttribute('aria-live')).toBe('polite');
    expect(q('goal-announcer')!.textContent).toBe('Meta 4 de 5 cumprida: Lembrar o que é lido. Próxima: Aguentar o link espalhado.');
    expect(q('goal-toast')!.hidden).toBe(false);
    expect(q('goal-toast')!.textContent).toContain('Meta cumprida · Lembrar o que é lido');
    expect(q('goal-toast')!.textContent).toContain('Próxima: 5. Aguentar o link espalhado');
    expect(play).toHaveBeenCalledWith('goal');
    expect(q('mission-step-cache')!.querySelector('[data-fresh="true"]')).not.toBeNull();
  });

  it('meeting the objective says "Pode concluir a missão"; a reopened goal does not celebrate twice', () => {
    vi.spyOn(gameSounds, 'playGameSound').mockImplementation(() => undefined);
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study', missionClock: clock });
    toCanvas(container);
    setGraph(withoutCache(GREAT));
    clock.advance(250);
    setGraph(GREAT);
    clock.advance(250);
    expect(q('goal-announcer')!.textContent).toBe('Meta 4 de 5 cumprida: Lembrar o que é lido. Pode concluir a missão.');
    expect(q('goal-toast')!.textContent).toContain('Pode concluir a missão');
    clock.advance(readingMs(q('goal-toast')!.textContent ?? ''));
    expect(q('goal-toast')!.hidden).toBe(true);

    setGraph(withoutCache(GREAT));
    clock.advance(250);
    setGraph(GREAT);
    clock.advance(250);
    expect(q('goal-toast')!.hidden).toBe(true);
  });

  it('the notice stays 5 s plus 60 ms per character (AD-190); the sound only plays through the player setting', () => {
    const sound = vi.fn();
    const c = mountMissionCelebration(container, { clock, reducedMotion: () => true, playSound: sound });
    c.goalDone({ index: 1, total: 5, title: 'Quem pede', next: { index: 2, title: 'Onde mora o link' } });
    expect(sound).toHaveBeenCalledTimes(1);
    const text = q('goal-toast')!.textContent ?? '';
    expect(text.length).toBeGreaterThan(20);
    clock.advance(readingMs(text) - 1);
    expect(q('goal-toast')!.hidden).toBe(false);
    expect(q('goal-toast')!.dataset.reduced).toBe('true');
    clock.advance(1);
    expect(q('goal-toast')!.hidden).toBe(true);
  });

  it('the goal sound stays silent when sound is off in the settings', async () => {
    const sound = await import('../audio/sound');
    const spy = vi.spyOn(sound, 'playSound');
    localStorage.setItem('sdq-user-preferences', JSON.stringify({ soundEnabled: false }));
    gameSounds.playGameSound('goal');
    expect(spy).toHaveBeenCalledWith('goal', { enabled: false, volume: 0.6 });
  });
});
