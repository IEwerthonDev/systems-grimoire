import { describe, expect, it, beforeEach, vi } from 'vitest';
import { loadPreferences, resetPreferences } from '../storage/preferences';
import { mountSettingsPanel } from './settings-panel';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) ?? null) : null;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

describe('settings-panel', () => {
  let storage: MemoryStorage;
  let host: HTMLElement;

  beforeEach(() => {
    storage = new MemoryStorage();
    resetPreferences(storage);
    host = document.createElement('div');
    document.body.appendChild(host);
  });

  it('destroy leaves no global listener behind: a session that ends stops reacting to language, motion and palette', () => {
    const live = new Map<string, number>();
    const add = vi.spyOn(window, 'addEventListener').mockImplementation(function (this: Window, type: string) {
      live.set(type, (live.get(type) ?? 0) + 1);
    } as typeof window.addEventListener);
    const remove = vi.spyOn(window, 'removeEventListener').mockImplementation(function (this: Window, type: string) {
      live.set(type, (live.get(type) ?? 0) - 1);
    } as typeof window.removeEventListener);
    const panel = mountSettingsPanel(host, { storage });
    expect([...live.values()].some((n) => n > 0)).toBe(true);
    panel.destroy();
    add.mockRestore();
    remove.mockRestore();
    expect([...live.entries()].filter(([, n]) => n > 0)).toEqual([]);
    expect(host.contains(panel.root)).toBe(false);
  });

  it('renders mute toggle in the panel', () => {
    mountSettingsPanel(host, { storage });

    const settings = host.querySelector('[data-testid="settings-root"]');
    expect(settings).toBeTruthy();

    const openBtn = host.querySelector('[data-testid="settings-open"]') as HTMLButtonElement;
    openBtn.click();

    expect(host.querySelector('[data-testid="settings-panel"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="settings-sound-toggle"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="settings-redo-tutorial"]')).toBeNull();
    expect(host.querySelector('[data-testid="settings-replay-onboarding"]')).toBeNull();
  });

  it('mounts inline in an anchor slot for canvas header', () => {
    const anchor = document.createElement('div');
    host.append(anchor);
    const panel = mountSettingsPanel(host, { storage, anchor });

    expect(anchor.querySelector('[data-testid="settings-open"]')).toBeTruthy();
    expect(anchor.querySelector('.sdq-settings-btn--in-header')).toBeTruthy();

    panel.setVisible(false);
    expect(anchor.querySelector('[data-testid="settings-root"]')?.hasAttribute('hidden')).toBe(true);
  });

  it('sound toggle persists mute', () => {
    mountSettingsPanel(host, { storage });
    (host.querySelector('[data-testid="settings-open"]') as HTMLButtonElement).click();
    const toggle = host.querySelector(
      '[data-testid="settings-sound-toggle"]',
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    expect(loadPreferences(storage).soundEnabled).toBe(false);
  });

  it('AD-172: volume visível nas Configurações, salvo entre visitas e desligado junto com o som', () => {
    mountSettingsPanel(host, { storage });
    (host.querySelector('[data-testid="settings-open"]') as HTMLButtonElement).click();
    const volume = host.querySelector<HTMLInputElement>('[data-testid="settings-sound-volume"]')!;
    const value = host.querySelector('[data-testid="settings-sound-volume-value"]')!;
    expect(volume.value).toBe('60');
    expect(value.textContent).toBe('60%');
    volume.value = '25';
    volume.dispatchEvent(new Event('input'));
    expect(loadPreferences(storage).soundVolume).toBe(25);
    expect(value.textContent).toBe('25%');
    const toggle = host.querySelector<HTMLInputElement>('[data-testid="settings-sound-toggle"]')!;
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    expect(volume.disabled).toBe(true);
    host.replaceChildren();
    mountSettingsPanel(host, { storage });
    expect(host.querySelector<HTMLInputElement>('[data-testid="settings-sound-volume"]')!.value).toBe('25');
    expect(host.querySelector<HTMLInputElement>('[data-testid="settings-sound-toggle"]')!.checked).toBe(false);
  });

  it('som ambiente: chave própria, desligada de fábrica, salva, avisa o ambiente e desabilita com o som desligado', () => {
    let pinged = 0;
    const ping = (): void => void (pinged += 1);
    window.addEventListener('sdq-ambient-prefs', ping);
    mountSettingsPanel(host, { storage });
    const ambient = host.querySelector<HTMLInputElement>('[data-testid="settings-ambient-toggle"]')!;
    expect(ambient.checked).toBe(false);
    expect(host.querySelector('label[for="sdq-ambient-toggle"]')!.textContent).toBe('Som ambiente');
    ambient.checked = true;
    ambient.dispatchEvent(new Event('change'));
    expect(loadPreferences(storage).ambientEnabled).toBe(true);
    expect(pinged).toBe(1);
    const sound = host.querySelector<HTMLInputElement>('[data-testid="settings-sound-toggle"]')!;
    sound.checked = false;
    sound.dispatchEvent(new Event('change'));
    expect(ambient.disabled).toBe(true);
    expect(pinged).toBe(2);
    window.removeEventListener('sdq-ambient-prefs', ping);
  });

  it('reduzir movimento: começa pela preferência do sistema e a escolha do jogador fica salva', () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    try {
      mountSettingsPanel(host, { storage });
      const toggle = host.querySelector('[data-testid="settings-motion-toggle"]') as HTMLInputElement;
      expect(toggle.checked).toBe(true);
      toggle.checked = false;
      toggle.dispatchEvent(new Event('change'));
      expect(loadPreferences(storage).reduceMotion).toBe(false);
      host.replaceChildren();
      mountSettingsPanel(host, { storage });
      expect((host.querySelector('[data-testid="settings-motion-toggle"]') as HTMLInputElement).checked).toBe(false);
    } finally {
      window.matchMedia = original;
    }
  });

  it('idioma: trocar no seletor muda o texto do painel e fica salvo', () => {
    let changed: string | null = null;
    mountSettingsPanel(host, { storage, onLocaleChange: (l) => (changed = l) });
    const select = host.querySelector('[data-testid="settings-locale-select"]') as HTMLSelectElement;
    expect(select.value).toBe('pt-BR');
    expect(host.querySelector('[data-testid="settings-panel"]')?.textContent).toContain('Reduzir movimento');
    select.value = 'en';
    select.dispatchEvent(new Event('change'));
    expect(changed).toBe('en');
    expect(storage.getItem('sdq-locale')).toBe('en');
    expect(host.querySelector('[data-testid="settings-panel"]')?.textContent).toContain('Reduce motion');
  });

  it('aberto, "Configurações" aparece uma vez só (no botão), e o painel leva esse nome, em PT e EN', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      storage.setItem('sdq-locale', locale);
      const root = document.createElement('div');
      document.body.appendChild(root);
      mountSettingsPanel(root, { storage });
      const word = locale === 'en' ? 'Settings' : 'Configurações';
      const openBtn = root.querySelector('[data-testid="settings-open"]') as HTMLButtonElement;
      openBtn.click();
      const panel = root.querySelector('[data-testid="settings-panel"]') as HTMLElement;
      expect(panel.hidden).toBe(false);
      const leaves = [...root.querySelectorAll('*')].filter((el) => el.children.length === 0 && el.textContent?.trim() === word);
      expect(leaves).toEqual([openBtn]);
      expect(root.querySelector(`#${panel.getAttribute('aria-labelledby')}`)).toBe(openBtn);
      root.remove();
    }
  });
});
