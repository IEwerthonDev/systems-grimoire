import { afterEach, describe, expect, it, vi } from 'vitest';
import { claimUltimatoIntro, showUltimatoIntro, ULTIMATO_INTRO_COUNT_KEY } from './ultimato-intro';

function fakeTimers() {
  let next = 1;
  const pending = new Map<number, { fn: () => void; ms: number }>();
  return {
    setTimer: (fn: () => void, ms: number) => {
      pending.set(next, { fn, ms });
      return next++;
    },
    fire: (ms: number) => {
      for (const [id, t] of [...pending]) if (t.ms === ms) {
        pending.delete(id);
        t.fn();
      }
    },
    pending,
  };
}

describe('Ultimato intro notice (AD-067)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });
  const reduce = (on: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q.includes('reduce') }) as MediaQueryList);

  it('is a polite status with PT text, a Missões button and a 44px close; it never takes focus', () => {
    reduce(true);
    const timers = fakeTimers();
    const host = document.createElement('div');
    document.body.append(host);
    const before = document.activeElement;
    const { root } = showUltimatoIntro(host, { locale: 'pt-BR', onMissions: vi.fn(), ...timers });
    expect(root.getAttribute('role')).toBe('status');
    expect(root.getAttribute('aria-live')).toBe('polite');
    expect(root.getAttribute('aria-modal')).toBeNull();
    expect(root.textContent).toContain('meu modo preferido');
    expect(root.querySelector('[data-testid="ultimato-intro-missions"]')!.textContent).toBe('Treinar nas Missões');
    expect(root.querySelector('[data-testid="ultimato-intro-close"]')!.getAttribute('aria-label')).toBe('Fechar aviso');
    expect(document.activeElement).toBe(before);
  });

  it('is a recado: never leaves by itself (AD-190), closes on × and on Esc', () => {
    reduce(true);
    vi.useFakeTimers();
    const timers = fakeTimers();
    const host = document.createElement('div');
    document.body.append(host);
    const a = showUltimatoIntro(host, { locale: 'en', onMissions: vi.fn(), ...timers });
    expect(a.root.textContent).toContain('my favorite mode');
    vi.advanceTimersByTime(60_000);
    expect(timers.pending.size).toBe(0);
    expect(a.root.isConnected).toBe(true);
    a.root.querySelector<HTMLButtonElement>('[data-testid="ultimato-intro-close"]')!.click();
    expect(a.root.isConnected).toBe(false);
    const b = showUltimatoIntro(host, { locale: 'pt-BR', onMissions: vi.fn(), ...timers });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(b.root.isConnected).toBe(false);
    vi.useRealTimers();
  });

  it('"Treinar nas Missões" closes it and calls back; with motion on it leaves with the exit animation', () => {
    reduce(false);
    const timers = fakeTimers();
    const host = document.createElement('div');
    document.body.append(host);
    const onMissions = vi.fn();
    const { root } = showUltimatoIntro(host, { locale: 'pt-BR', onMissions, ...timers });
    root.querySelector<HTMLButtonElement>('[data-testid="ultimato-intro-missions"]')!.click();
    expect(onMissions).toHaveBeenCalledTimes(1);
    expect(root.dataset.leaving).toBe('true');
    timers.fire(300);
    expect(root.isConnected).toBe(false);
  });
});

describe('claimUltimatoIntro: only the first 3 fresh runs get the notice', () => {
  const memory = (seed: Record<string, string> = {}) => {
    const map = new Map(Object.entries(seed));
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), map };
  };

  it('says yes three times, counting each, and no from the 4th on', () => {
    const storage = memory();
    expect([1, 2, 3, 4, 5].map(() => claimUltimatoIntro(storage))).toEqual([true, true, true, false, false]);
    expect(storage.map.get(ULTIMATO_INTRO_COUNT_KEY)).toBe('3');
  });

  it('a garbled counter starts over; no storage or a throwing one still shows', () => {
    expect(claimUltimatoIntro(memory({ [ULTIMATO_INTRO_COUNT_KEY]: 'x' }))).toBe(true);
    expect(claimUltimatoIntro(null)).toBe(true);
    expect(claimUltimatoIntro({ getItem: () => { throw new Error('denied'); }, setItem: () => undefined })).toBe(true);
  });
});
