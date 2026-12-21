import { afterEach, describe, expect, it, vi } from 'vitest';
import { showAppNotice } from './app-notice';
import { forgetTips, hasTip, rereadTip } from './teaching-card';

const esc = (target: EventTarget = document) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

describe('aviso que ensina (AD-190): não some por tempo, fecha no × e no Esc, e dá para reler', () => {
  afterEach(() => {
    forgetTips();
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it('o recado fica 2 min parado; Esc fecha o mais novo e só ele; reler abre o último fechado', () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    document.body.append(host);
    const a = showAppNotice(host, 'Recado A', { testId: 'tip-a', teach: true });
    const b = showAppNotice(host, 'Recado B', { testId: 'tip-b', teach: true });
    vi.advanceTimersByTime(120_000);
    expect(a.isConnected && b.isConnected).toBe(true);
    esc();
    expect(b.isConnected).toBe(false);
    expect(a.isConnected).toBe(true);
    a.querySelector('button')!.click();
    expect(a.isConnected).toBe(false);
    expect(hasTip()).toBe(true);
    const again = rereadTip()!;
    expect(again.textContent).toContain('Recado A');
    expect(rereadTip()).toBe(again);
  });

  it('Esc não fecha nada enquanto a pessoa digita num campo', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const tip = showAppNotice(host, 'Recado', { testId: 'tip', teach: true });
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    esc(input);
    expect(tip.isConnected).toBe(true);
  });

  it('aviso que não ensina tem role=status e some depois do tempo de leitura', () => {
    vi.useFakeTimers();
    const host = document.createElement('div');
    document.body.append(host);
    const n = showAppNotice(host, 'Link copiado', { autoHide: true });
    expect(n.getAttribute('role')).toBe('status');
    vi.advanceTimersByTime(5000 + 12 * 60 - 1);
    expect(n.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(n.isConnected).toBe(false);
  });
});
