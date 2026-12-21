import { afterEach, describe, expect, it, vi } from 'vitest';
import { hideAfterReading, READ_BASE_MS, READ_PER_CHAR_MS, readingMs } from './reading-time';

describe('tempo de leitura de aviso que não ensina (AD-190, WCAG 2.2.1)', () => {
  afterEach(() => vi.useRealTimers());

  it('5 s mais 60 ms por caractere, espaços repetidos contam uma vez', () => {
    expect(READ_BASE_MS).toBe(5000);
    expect(READ_PER_CHAR_MS).toBe(60);
    expect(readingMs('')).toBe(5000);
    expect(readingMs('Link copiado')).toBe(5000 + 12 * 60);
    expect(readingMs('  Link   copiado \n')).toBe(5000 + 12 * 60);
    const long = 'x'.repeat(200);
    expect(readingMs(long)).toBe(17_000);
  });

  it('some no tempo, para enquanto o ponteiro ou o foco estão nele e recomeça inteiro ao sair', () => {
    vi.useFakeTimers();
    const el = document.createElement('div');
    const btn = document.createElement('button');
    el.append(btn);
    document.body.append(el);
    const ms = readingMs('Link copiado');
    hideAfterReading(el, 'Link copiado');
    vi.advanceTimersByTime(ms - 100);
    el.dispatchEvent(new Event('pointerenter'));
    vi.advanceTimersByTime(60_000);
    expect(el.isConnected).toBe(true);
    el.dispatchEvent(new Event('pointerleave'));
    btn.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    vi.advanceTimersByTime(60_000);
    expect(el.isConnected).toBe(true);
    btn.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    vi.advanceTimersByTime(ms - 1);
    expect(el.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(el.isConnected).toBe(false);
  });
});
