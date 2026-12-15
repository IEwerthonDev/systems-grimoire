import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyProgress, MISSION_FIXTURES, showcaseSource, type ShowcaseSource } from '@sdq/shared';
import type { Locale } from '../i18n/locale';
import { setFxQuality, setReduceMotion } from '../vfx/motion';
import { mountHordeArena, type HordeArena } from './horde-arena';

class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.store.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

/** The caption reads as one sentence; its two lines (who and which mission, then the live wave) keep a fixed height (AD-180). */
const captionText = (caption: HTMLElement): string =>
  [...caption.children].map((line) => (line.textContent ?? '').trim()).filter(Boolean).join(' · ');

const sample = (): ShowcaseSource => showcaseSource(emptyProgress());

describe('home arena: the horde against a drawing (AD-120)', () => {
  let storage: MemoryStorage;
  let arena: HordeArena | null;
  let host: HTMLElement;
  let locale: Locale;

  const mount = (opts: Partial<Parameters<typeof mountHordeArena>[0]> = {}): HordeArena => {
    arena = mountHordeArena({ source: sample(), locale: () => locale, storage, ...opts });
    host.append(arena.scene, arena.caption, arena.summary);
    return arena;
  };
  const node = (id: string): HTMLElement => host.querySelector<HTMLElement>(`[data-testid="library-arena-node-${id}"]`)!;

  beforeEach(() => {
    storage = new MemoryStorage();
    locale = 'pt-BR';
    arena = null;
    host = document.createElement('div');
    document.body.append(host);
    window.__GAME_STATE__ = {} as typeof window.__GAME_STATE__;
  });

  afterEach(() => {
    arena?.destroy();
    host.remove();
    vi.restoreAllMocks();
  });

  it('still: the peak of the wave right away, one card per piece, the one giving way hot with its health down', () => {
    const a = mount({ still: true });
    expect(a.scene.getAttribute('aria-hidden')).toBe('true');
    expect(a.scene.dataset.state).toBe('still');
    expect(a.scene.dataset.origin).toBe('sample');
    expect(a.scene.dataset.mission).toBe('url-shortener');
    const ids = MISSION_FIXTURES['url-shortener/ok']!.nodes.map((n) => n.id);
    expect(ids.every((id) => node(id))).toBe(true);
    expect(node('app').dataset.tone).toBe('hot');
    expect(Number(node('app').dataset.hp)).toBeLessThan(50);
    expect(node('client').dataset.source).toBe('true');
    expect(node('client').querySelector('.sdq-arena__hp')).toBeNull();
    expect(captionText(a.caption)).toBe('Desenho de vitrine · Encurtador de links · 24.320 RPS · App Server cedendo');
    expect(a.summary.textContent).toBe('Desenho de vitrine de Encurtador de links: no pico de 24.320 RPS, App Server cedendo.');
    expect(window.__GAME_STATE__.arena).toEqual({ state: 'still', origin: 'sample', missionId: 'url-shortener', rps: 24_320, wounded: ['app'] });
  });

  it('the engine waits for the first paint: loading first, then live with the wave moving', () => {
    let run: (() => void) | null = null;
    const a = mount({ defer: (fn) => (run = fn) });
    expect(a.scene.dataset.state).toBe('loading');
    expect(captionText(a.caption)).toBe('Desenho de vitrine · Encurtador de links');
    expect(a.caption.children).toHaveLength(2);
    expect(node('app').dataset.tone).toBe('ok');
    run!();
    expect(a.scene.dataset.state).toBe('live');
    expect(a.view().state).toBe('live');
    expect(a.caption.textContent).toContain('RPS');
  });

  it('reduced motion or effects off keep the scene still and legible, without floating numbers', () => {
    setReduceMotion(true, storage);
    const a = mount({ defer: (fn) => fn() });
    expect(a.scene.dataset.state).toBe('still');
    expect(node('app').dataset.tone).toBe('hot');
    expect(host.querySelector('.sdq-arena__float')).toBeNull();
    a.destroy();
    host.replaceChildren();
    setReduceMotion(false, storage);
    setFxQuality('off', storage);
    expect(mount({ defer: (fn) => fn() }).scene.dataset.state).toBe('still');
  });

  it('the player’s own drawing replaces the showcase, and the caption follows the language', () => {
    const a = mount({ still: true });
    const graph = MISSION_FIXTURES['url-shortener/bad']!;
    a.setSource({ missionId: 'url-shortener', origin: 'draft', graph });
    expect(a.scene.dataset.origin).toBe('draft');
    expect(host.querySelectorAll('.sdq-arena__card')).toHaveLength(graph.nodes.length);
    locale = 'en';
    a.refreshLocale();
    expect(captionText(a.caption)).toMatch(/^Your drawing · URL shortener · [\d,]+ RPS · .+ giving way$/);
  });

  it('lays the drawing out inside the scene and moves the horde toward the traffic source', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(720);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(320);
    const a = mount({ still: true });
    a.setSource({ ...sample(), origin: 'sealed' });
    const world = host.querySelector<HTMLElement>('.sdq-arena__world')!;
    expect(world.dataset.flow).toBe('wide');
    expect(world.style.transform).toMatch(/^translate\([\d.]+px, [\d.]+px\) scale\([\d.]+\)$/);
    expect(node('client').style.left).toBe('0px');
    expect(parseFloat(node('db').style.left)).toBeGreaterThan(parseFloat(node('app').style.left));
    expect(host.querySelectorAll('.sdq-arena__edge')).toHaveLength(MISSION_FIXTURES['url-shortener/ok']!.edges.length);
    expect(host.querySelectorAll('.sdq-arena__grunt').length).toBeGreaterThan(0);
  });
});
