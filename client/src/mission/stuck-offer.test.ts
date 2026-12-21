import { describe, expect, it } from 'vitest';
import { createStuckWatch, STUCK_FALLS, STUCK_MS } from './stuck-offer';

describe('oferta de dica quando empaca (AD-191)', () => {
  it('a mesma meta parada por 2,5 min oferece a dica uma vez só', () => {
    const w = createStuckWatch();
    expect(STUCK_MS).toBe(150_000);
    expect(w.observe({ stepId: 'door', held: null, now: 0 })).toBeNull();
    expect(w.dueAt()).toBe(STUCK_MS);
    expect(w.tick(STUCK_MS - 1)).toBeNull();
    expect(w.tick(STUCK_MS)).toBe('door');
    expect(w.tick(STUCK_MS * 3)).toBeNull();
    expect(w.observe({ stepId: 'door', held: null, now: STUCK_MS * 4 })).toBeNull();
    expect(w.dueAt()).toBeNull();
  });

  it('avançar de meta zera o relógio; a meta nova tem a sua própria oferta', () => {
    const w = createStuckWatch();
    w.observe({ stepId: 'door', held: null, now: 0 });
    expect(w.observe({ stepId: 'cache', held: null, now: STUCK_MS - 10 })).toBeNull();
    expect(w.tick(STUCK_MS + 10)).toBeNull();
    expect(w.tick(STUCK_MS * 2 - 10)).toBe('cache');
    expect(w.offered('door')).toBe(false);
  });

  it('a horda derruba o desenho 2 vezes seguidas na mesma meta: oferece; começar caído não conta', () => {
    expect(STUCK_FALLS).toBe(2);
    const w = createStuckWatch();
    expect(w.observe({ stepId: 'door', held: 0.6, now: 0 })).toBeNull();
    expect(w.observe({ stepId: 'door', held: 1.4, now: 1 })).toBeNull();
    expect(w.observe({ stepId: 'door', held: 0.7, now: 2 })).toBeNull();
    expect(w.observe({ stepId: 'door', held: 0.5, now: 3 })).toBeNull();
    expect(w.observe({ stepId: 'door', held: 1.2, now: 4 })).toBeNull();
    expect(w.observe({ stepId: 'door', held: 0.8, now: 5 })).toBe('door');
    expect(w.observe({ stepId: 'door', held: 1.2, now: 6 })).toBeNull();
    expect(w.observe({ stepId: 'door', held: 0.8, now: 7 })).toBeNull();
  });

  it('uma queda, depois meta nova: a contagem recomeça', () => {
    const w = createStuckWatch();
    w.observe({ stepId: 'door', held: 1.2, now: 0 });
    w.observe({ stepId: 'door', held: 0.8, now: 1 });
    w.observe({ stepId: 'cache', held: 1.2, now: 2 });
    expect(w.observe({ stepId: 'cache', held: 0.8, now: 3 })).toBeNull();
  });

  it('sem meta atual (tudo cumprido) nunca oferece', () => {
    const w = createStuckWatch();
    w.observe({ stepId: null, held: 0.5, now: 0 });
    expect(w.tick(STUCK_MS * 10)).toBeNull();
    expect(w.dueAt()).toBeNull();
  });
});
