import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyProgress, type ProgressState } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { missionPaletteLock, missionRunes, showRuneUnlock } from './mission-runes';
import { rereadTip } from './teaching-card';
import { showCombatIntro } from './combat-intro';
import { mountPalette, type PaletteHandle } from './palette';

const sealedThrough = (...ids: string[]): ProgressState => {
  const p = emptyProgress();
  for (const id of ids) p.quests[id] = { problemId: id, bestScore: 90, bestVerdict: 'PASS', bestXp: 90, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], sealed: true };
  return p;
};

describe('Grimório das missões (AD-116)', () => {
  beforeEach(() => setLocale('pt-BR'));

  it('fora da trilha não trava nada', () => {
    expect(missionRunes('sandbox', emptyProgress())).toBeNull();
  });

  it('trava as runas das próximas missões e diz em qual missão abrem', () => {
    const runes = missionRunes('url-shortener', emptyProgress())!;
    expect(runes.isLocked('load_balancer')).toBe(false);
    expect(runes.isLocked('pub_sub')).toBe(true);
    expect(runes.lockedText('pub_sub')).toBe('Desbloqueia na missão 3');
    expect(runes.refusal('rate_limiter')).toContain('Rate Limiter desbloqueia na missão 2');
    expect(runes.fresh).toEqual([]);
  });

  it('a missão que traz runas as marca como novas até ser selada', () => {
    const first = missionRunes('chat-system', sealedThrough('url-shortener', 'rate-limiter'))!;
    expect(first.fresh).toEqual(['websocket_gateway', 'pub_sub', 'kafka', 'notification']);
    const again = missionRunes('chat-system', sealedThrough('url-shortener', 'rate-limiter', 'chat-system'))!;
    expect(again.fresh).toEqual([]);
  });

  it('runas ganhas ficam abertas ao rejogar uma missão anterior', () => {
    const replay = missionRunes('url-shortener', sealedThrough('url-shortener', 'rate-limiter', 'chat-system'))!;
    expect(replay.isLocked('websocket_gateway')).toBe(false);
    expect(replay.isLocked('microservice')).toBe(true);
  });

  describe('no Grimório', () => {
    let container: HTMLDivElement;
    let handle: PaletteHandle;
    const refused = vi.fn();
    const tile = (type: string): HTMLElement => container.querySelector<HTMLElement>(`.sdq-palette__browse [data-component-type="${type}"]`)!;

    beforeEach(() => {
      refused.mockReset();
      container = document.createElement('div');
      document.body.append(container);
      const runes = missionRunes('rate-limiter', sealedThrough('url-shortener'))!;
      handle = mountPalette(container, { tier: 2, suggested: ['rate_limiter', 'kafka'], lock: missionPaletteLock(runes, refused) });
    });

    afterEach(() => {
      handle.destroy();
      container.remove();
    });

    it('a runa trancada fica visível, com cadeado e a missão que a abre', () => {
      const kafka = tile('kafka');
      expect(kafka.getAttribute('aria-disabled')).toBe('true');
      expect(kafka.getAttribute('aria-label')).toBe('Event Log: Desbloqueia na missão 3');
      expect(container.querySelector('[data-testid="palette-locked-kafka"]')!.textContent).toBe('Desbloqueia na missão 3');
      expect(tile('rate_limiter').hasAttribute('aria-disabled')).toBe(false);
      expect(tile('rate_limiter').querySelector<HTMLElement>('.sdq-palette__new')!.hidden).toBe(false);
      expect(tile('app_server').querySelector<HTMLElement>('.sdq-palette__new')!.hidden).toBe(true);
    });

    it('Sugeridos não oferece runa trancada e o teclado recusa com o motivo', () => {
      const suggested = container.querySelector('[data-testid="palette-suggested"]')!;
      expect(suggested.querySelector('[data-component-type="kafka"]')).toBeNull();
      expect(suggested.querySelector('[data-component-type="rate_limiter"]')).not.toBeNull();
      tile('kafka').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(refused).toHaveBeenCalledWith('kafka');
    });
  });

  it('"Runa nova!" lista as runas da missão e não some sozinha (AD-190)', () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    document.body.append(host);
    const card = showRuneUnlock(host, ['serverless', 'monitoring'])!;
    expect(card.querySelector('h2')!.textContent).toBe('Runas novas!');
    expect([...card.querySelectorAll('[data-rune]')].map((el) => el.getAttribute('data-rune'))).toEqual(['serverless', 'monitoring']);
    vi.advanceTimersByTime(120_000);
    expect(card.isConnected).toBe(true);
    expect(showRuneUnlock(host, [])).toBeNull();
    card.querySelector<HTMLButtonElement>('[data-testid="rune-unlock-close"]')!.click();
    expect(card.isConnected).toBe(false);
    host.remove();
    vi.useRealTimers();
  });

  it('"Ver no Grimório" abre o Grimório; toque fora recolhe (não fecha), reler traz de volta e Esc fecha', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const onOpen = vi.fn();
    const card = showRuneUnlock(host, ['serverless'], { onOpen })!;
    expect(card.querySelector('h2')!.textContent).toBe('Runa nova!');
    card.querySelector<HTMLButtonElement>('[data-testid="rune-unlock-open"]')!.click();
    expect(onOpen).toHaveBeenCalledOnce();
    expect(card.isConnected).toBe(false);
    const again = showRuneUnlock(host, ['serverless'])!;
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(again.isConnected).toBe(true);
    expect(again.dataset.collapsed).toBe('true');
    expect(rereadTip()).toBe(again);
    expect(again.dataset.collapsed).toBe('false');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(again.isConnected).toBe(false);
    host.remove();
  });

  it('"Entendi" no cartão de combate ao lado fecha só o combate', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const intro = showCombatIntro(host, { title: null, body: 'x' });
    const runes = showRuneUnlock(host, ['serverless'], { blockedBy: intro })!;
    intro.querySelector<HTMLButtonElement>('[data-testid="combat-intro-close"]')!.click();
    expect(intro.isConnected).toBe(false);
    expect(runes.isConnected).toBe(true);
    host.remove();
  });

  it('não cobre o cartão de combate: espera o "Entendi" e só então aparece', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const rect = (top: number, bottom: number) => ({ left: 100, right: 500, top, bottom, width: 400, height: bottom - top, x: 100, y: top, toJSON: () => ({}) }) as DOMRect;
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.dataset.testid === 'combat-intro' ? rect(190, 314) : rect(72, 344);
    });
    const shown: HTMLElement[] = [];
    const intro = showCombatIntro(host, { title: null, body: 'x', onClose: () => shown.push(showRuneUnlock(host, ['serverless'])!) });
    expect(showRuneUnlock(host, ['serverless'], { blockedBy: intro })).toBeNull();
    expect(host.querySelector('[data-testid="rune-unlock"]')).toBeNull();
    intro.querySelector<HTMLButtonElement>('[data-testid="combat-intro-close"]')!.click();
    expect(intro.isConnected).toBe(false);
    expect(shown[0]?.isConnected).toBe(true);
    spy.mockImplementation(function (this: HTMLElement) {
      return this.dataset.testid === 'combat-intro' ? rect(600, 760) : rect(72, 344);
    });
    const low = showCombatIntro(host, { title: null, body: 'x' });
    expect(showRuneUnlock(host, ['serverless'], { blockedBy: low })?.isConnected).toBe(true);
    spy.mockRestore();
    host.remove();
  });
});
