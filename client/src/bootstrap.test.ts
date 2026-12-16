import { playWaveNow } from './rogue/rogue-run.test-helper';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootstrapApp, clearAppUi } from './bootstrap';
import { PREFERENCES_STORAGE_KEY, resetPreferences } from './storage/preferences';
import { ULTIMATO_INTRO_COUNT_KEY } from './ui/ultimato-intro';
import { dailySeed } from '@sdq/shared';

vi.mock('./session/phase-navigation', () => ({
  mountPhaseNavigation: vi.fn(() => ({
    root: document.createElement('div'),
    sync: vi.fn(),
    destroy: vi.fn(),
  })),
}));

vi.mock('./ui/problem-library', () => ({
  mountProblemLibrary: vi.fn(({ onSelect }) => {
    const root = document.createElement('div');
    root.setAttribute('data-testid', 'library-mock');
    return { root, setFilter: vi.fn(), getFilter: vi.fn(() => 'all' as const) };
  }),
}));

import { mountPhaseNavigation } from './session/phase-navigation';
import { mountProblemLibrary } from './ui/problem-library';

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

describe('bootstrapApp', () => {
  let container: HTMLDivElement;
  let storage: MemoryStorage;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    storage = new MemoryStorage();
    resetPreferences(storage);
    vi.clearAllMocks();
  });

  afterEach(() => {
    container.remove();
  });

  it('preserves the blueprint host when clearing UI chrome', () => {
    const host = document.createElement('div');
    host.id = 'blueprint-root';
    const chrome = document.createElement('div');
    chrome.setAttribute('data-testid', 'chrome');
    container.append(host, chrome);

    clearAppUi(container, host);

    expect(container.contains(host)).toBe(true);
    expect(container.querySelector('[data-testid="chrome"]')).toBeNull();
  });

  it('leaving a canvas session tears it down (horde, effects, timers), not only its DOM', () => {
    bootstrapApp(container, null, { storage, location: { hash: '', pathname: '/play/sandbox', search: '' } as Location });
    const session = vi.mocked(mountPhaseNavigation).mock.results[0]!.value as { destroy: ReturnType<typeof vi.fn> };
    clearAppUi(container, null);
    expect(session.destroy).toHaveBeenCalledTimes(1);
    clearAppUi(container, null);
    expect(session.destroy).toHaveBeenCalledTimes(1);
  });

  it('opens the problem library as the home of /play', () => {
    bootstrapApp(container, null, { storage, location: { hash: '', pathname: '/play', search: '' } as Location });
    expect(mountProblemLibrary).toHaveBeenCalled();
    expect(mountPhaseNavigation).not.toHaveBeenCalled();
  });

  it('/play?tutorial=f1 (CTA da demo da landing, AD-185) abre o tutorial guiado da F1 com o recado da demo e limpa a URL', () => {
    const replaceState = vi.fn();
    bootstrapApp(container, null, { storage, location: { hash: '', pathname: '/play', search: '?tutorial=f1' } as Location, history: { replaceState } });
    expect(mountPhaseNavigation).toHaveBeenCalledWith(container, expect.objectContaining({ problemId: 'url-shortener', mode: 'study', guidedMode: true }));
    expect(container.querySelector('[data-testid="demo-carry"]')?.textContent).toMatch(/demo/i);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/play');
  });

  it('opens problem library for returning users', () => {
    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ soundEnabled: true }));
    bootstrapApp(container, null, { storage });

    expect(mountProblemLibrary).toHaveBeenCalled();
    expect(mountPhaseNavigation).not.toHaveBeenCalled();
  });

  it('does not mount global settings on the library screen', () => {
    bootstrapApp(container, null, { storage });
    expect(container.querySelector('[data-testid="settings-open"]')).toBeNull();
  });

  it('restores shared architecture from URL hash without opening library', async () => {
    const { encodeShare } = await import('./share/codec');
    const encoded = encodeShare({
      v: 1,
      problemId: 'url-shortener',
      graph: {
        nodes: [
          {
            id: 'shared-1',
            type: 'app_server',
            label: 'App',
            position: { x: 0, y: 0, z: 0 },
          },
        ],
        edges: [],
      },
    });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) {
      return;
    }

    bootstrapApp(container, null, {
      storage,
      location: { hash: `#${encoded.hash}` } as Location,
    });

    expect(mountPhaseNavigation).toHaveBeenCalledWith(
      container,
      expect.objectContaining({
        problemId: 'url-shortener',
        designSession: expect.objectContaining({
          problemId: 'url-shortener',
          playerNickname: '',
          graph: expect.objectContaining({
            nodes: [expect.objectContaining({ id: 'shared-1' })],
          }),
        }),
      }),
    );
    expect(mountProblemLibrary).not.toHaveBeenCalled();
  });

  it('ignores malformed share hash and shows library', () => {
    bootstrapApp(container, null, {
      storage,
      location: { hash: '#sdq1.not-valid!!!' } as Location,
    });
    expect(mountProblemLibrary).toHaveBeenCalled();
    expect(mountPhaseNavigation).not.toHaveBeenCalled();
  });

  it('warns, clears the hash and opens the library for a link with an unknown component type', () => {
    const json = JSON.stringify({
      v: 1,
      problemId: 'url-shortener',
      graph: { nodes: [{ id: 'x', type: 'quantum_db', label: 'X', position: { x: 0, y: 0, z: 0 } }], edges: [] },
    });
    const hash = `#sdq1.${Buffer.from(json).toString('base64').replace(/=+$/g, '')}`;
    const replaceState = vi.fn();

    bootstrapApp(container, null, {
      storage,
      location: { hash, pathname: '/play', search: '' } as Location,
      history: { replaceState },
    });

    expect(mountPhaseNavigation).not.toHaveBeenCalled();
    expect(mountProblemLibrary).toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledWith(null, '', '/play');
    expect(container.querySelector('[data-testid="share-invalid-notice"]')?.textContent).toMatch(/link/i);
  });

  it('falls back to the library when a shared problem no longer exists', () => {
    const json = JSON.stringify({ v: 1, problemId: 'gone-problem', graph: { nodes: [], edges: [] } });
    const hash = `#sdq1.${Buffer.from(json).toString('base64').replace(/=+$/g, '')}`;
    const replaceState = vi.fn();
    bootstrapApp(container, null, { storage, location: { hash, pathname: '/play', search: '' } as Location, history: { replaceState } });
    expect(mountProblemLibrary).toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalled();
    expect(container.querySelector('[data-testid="share-invalid-notice"]')).not.toBeNull();
  });

  it('clears a valid share hash after opening it so a reload does not reopen it', async () => {
    const { encodeShare } = await import('./share/codec');
    const encoded = encodeShare({ v: 1, problemId: 'url-shortener', graph: { nodes: [], edges: [] } });
    if (!encoded.ok) throw new Error('encode failed');
    const replaceState = vi.fn();
    bootstrapApp(container, null, {
      storage,
      location: { hash: `#${encoded.hash}`, pathname: '/play', search: '' } as Location,
      history: { replaceState },
    });
    expect(mountPhaseNavigation).toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledWith(null, '', '/play');
  });

  it('offers to resume a local draft from the library', async () => {
    const { DRAFT_STORAGE_KEY } = await import('./session/draft');
    storage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({
        v: 1,
        sessionId: 's1',
        problemId: 'url-shortener',
        mode: 'study',
        phase: 'canvas',
        requirements: { functional: [], nonFunctional: [] },
        graph: { nodes: [{ id: 'a', type: 'app_server', label: 'A', position: { x: 0, y: 0 } }], edges: [] },
        elapsedMs: 1000,
        savedAt: 1,
      }),
    );
    bootstrapApp(container, null, { storage });
    const callbacks = vi.mocked(mountProblemLibrary).mock.calls[0]![1];
    expect(callbacks.getLocalDraft?.()).toMatchObject({ problemId: 'url-shortener', phase: 'canvas' });
    callbacks.onResumeDraft?.();
    expect(mountPhaseNavigation).toHaveBeenCalledWith(
      container,
      expect.objectContaining({ problemId: 'url-shortener', draft: expect.objectContaining({ sessionId: 's1' }) }),
    );
  });

  it('a share link of a pre-v2 mission never opens a submittable session', async () => {
    const { encodeShare } = await import('./share/codec');
    const graph = { nodes: [{ id: 'old-1', type: 'app_server' as const, label: 'App', position: { x: 0, y: 0, z: 0 } }], edges: [] };
    const encoded = encodeShare({ v: 1, problemId: 'ticketmaster', graph });
    if (!encoded.ok) throw new Error('encode');
    bootstrapApp(container, null, { storage, location: { pathname: '/play', search: '', hash: `#${encoded.hash}` } as Location, history: { replaceState: vi.fn() } });
    expect(vi.mocked(mountPhaseNavigation).mock.calls.some(([, o]) => o?.problemId === 'ticketmaster')).toBe(false);
  });

  it('a board selection with a drawing opens the lab on that drawing', () => {
    bootstrapApp(container, null, { storage, location: { pathname: '/play', search: '', hash: '' } as Location, history: { replaceState: vi.fn() } });
    const callbacks = vi.mocked(mountProblemLibrary).mock.calls[0]![1];
    const graph = { nodes: [{ id: 'g1', type: 'app_server' as const, label: 'App', position: { x: 0, y: 0 } }], edges: [] };
    callbacks.onSelect({ problemId: '__sandbox__', mode: 'sandbox', graph: graph as never, notice: 'aviso' });
    expect(mountPhaseNavigation).toHaveBeenCalledWith(
      container,
      expect.objectContaining({ mode: 'sandbox', designSession: expect.objectContaining({ graph }) }),
    );
    expect(container.querySelector('[data-testid="lab-notice"]')?.textContent).toContain('aviso');
  });

  it('opens the URL shortener in guided mode when the tutorial is chosen', () => {
    bootstrapApp(container, null, { storage });
    const callbacks = vi.mocked(mountProblemLibrary).mock.calls[0]![1];
    callbacks.onSelect({ problemId: 'url-shortener', mode: 'study', guided: true });
    expect(mountPhaseNavigation).toHaveBeenCalledWith(
      container,
      expect.objectContaining({ problemId: 'url-shortener', guidedMode: true }),
    );
  });

  it('shows a not-found screen for unknown paths and goes home from it', () => {
    const replaceState = vi.fn();
    bootstrapApp(container, null, {
      storage,
      location: { hash: '', pathname: '/does-not-exist', search: '' } as Location,
      history: { replaceState },
    });
    expect(container.querySelector('[data-testid="not-found"]')).not.toBeNull();
    expect(mountProblemLibrary).not.toHaveBeenCalled();

    container.querySelector<HTMLButtonElement>('[data-testid="not-found-home"]')!.click();
    expect(replaceState).toHaveBeenCalledWith(null, '', '/play');
    expect(container.querySelector('[data-testid="not-found"]')).toBeNull();
    expect(mountProblemLibrary).toHaveBeenCalled();
  });

  it('serves the library for /play and unknown /play/* paths, which go back to /play', () => {
    for (const pathname of ['/play', '/play/whatever']) {
      vi.mocked(mountProblemLibrary).mockClear();
      const replaceState = vi.fn();
      bootstrapApp(container, null, { storage, location: { hash: '', pathname, search: '' } as Location, history: { replaceState } });
      expect(mountProblemLibrary).toHaveBeenCalled();
      expect(container.querySelector('[data-testid="not-found"]')).toBeNull();
      if (pathname !== '/play') expect(replaceState).toHaveBeenCalledWith(null, '', '/play');
    }
  });

  it('/play/sandbox deep link opens the sandbox lab directly', () => {
    bootstrapApp(container, null, { storage, location: { hash: '', pathname: '/play/sandbox', search: '' } as Location, history: { replaceState: vi.fn() } });
    expect(mountProblemLibrary).not.toHaveBeenCalled();
    expect(mountPhaseNavigation).toHaveBeenCalledWith(container, expect.objectContaining({ problemId: '__sandbox__', mode: 'sandbox' }));
  });

  it('picking the sandbox on the board moves the URL to /play/sandbox without a history entry', () => {
    const replaceState = vi.fn();
    bootstrapApp(container, null, { storage, location: { hash: '', pathname: '/play', search: '' } as Location, history: { replaceState } });
    vi.mocked(mountProblemLibrary).mock.calls[0]![1].onSelect({ problemId: '__sandbox__', mode: 'sandbox' });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/play/sandbox');
  });

  it('keeps the OAuth return query on /play for the auth controls to read', () => {
    const replaceState = vi.fn();
    bootstrapApp(container, null, { storage, location: { hash: '', pathname: '/play', search: '?auth=ok' } as Location, history: { replaceState } });
    expect(mountProblemLibrary).toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
  });

  describe('Ultimato entry (T16, RG-01)', () => {
    const at = (search: string, replaceState = vi.fn()) =>
      bootstrapApp(container, null, { storage, ultimatumEnabled: true, location: { hash: '', pathname: '/play', search } as Location, history: { replaceState } });

    it('RG-01.3: /play?ultimato=123 opens a free run with seed 123', () => {
      at('?ultimato=123');
      expect(mountProblemLibrary).not.toHaveBeenCalled();
      const opts = vi.mocked(mountPhaseNavigation).mock.calls[0]![1]!;
      expect(opts.mode).toBe('rogue');
      expect(opts.rogue!.state()).toMatchObject({ seed: 123, mode: 'free', round: 1 });
    });

    it('RG-01.3: an invalid seed shows an error, starts nothing and cleans the URL', () => {
      const replaceState = vi.fn();
      at('?ultimato=12x', replaceState);
      expect(mountPhaseNavigation).not.toHaveBeenCalled();
      expect(mountProblemLibrary).toHaveBeenCalled();
      expect(container.querySelector('[data-testid="rogue-link-invalid"]')!.textContent).toContain('semente inválida (12x)');
      expect(replaceState).toHaveBeenCalledWith(null, '', '/play');
    });

    it('AD-067: opens from the start, with no mission sealed; with the flag off the link just lands on the board', () => {
      at('?ultimato=5');
      expect(vi.mocked(mountPhaseNavigation).mock.calls[0]![1]!.mode).toBe('rogue');
      vi.mocked(mountPhaseNavigation).mockClear();
      container.replaceChildren();
      bootstrapApp(container, null, { storage, ultimatumEnabled: false, location: { hash: '', pathname: '/play', search: '?ultimato=6' } as Location, history: { replaceState: vi.fn() } });
      expect(mountPhaseNavigation).not.toHaveBeenCalled();
      expect(mountProblemLibrary).toHaveBeenCalled();
      expect(container.querySelector('[data-testid="rogue-link-blocked"]')).toBeNull();
    });

    it('AD-067: a fresh run shows the non-blocking intro (role=status) and "Treinar nas Missões" goes to the board; a resumed run does not', () => {
      at('?ultimato=77');
      const intro = container.querySelector<HTMLElement>('[data-testid="ultimato-intro"]')!;
      expect(intro.getAttribute('role')).toBe('status');
      expect(intro.getAttribute('aria-live')).toBe('polite');
      expect(intro.textContent).toContain('Missões');
      intro.querySelector<HTMLButtonElement>('[data-testid="ultimato-intro-missions"]')!.click();
      expect(mountProblemLibrary).toHaveBeenCalled();
      container.replaceChildren();
      at('?ultimato=77');
      expect(container.querySelector('[data-testid="ultimato-intro"]')).toBeNull();
    });

    it('AD-067: the intro leaves as soon as the first wave starts, so it never covers the Encruzilhada', () => {
      at('?ultimato=78');
      expect(container.querySelector('[data-testid="ultimato-intro"]')).not.toBeNull();
      const rogue = vi.mocked(mountPhaseNavigation).mock.calls[0]![1]!.rogue!;
      playWaveNow(rogue, rogue.workingGraph());
      const left = container.querySelector<HTMLElement>('[data-testid="ultimato-intro"]');
      expect(left === null || left.dataset.leaving === 'true').toBe(true);
    });

    it('AD-067: the intro greets only the first 3 fresh runs (closing on × counts); the 4th starts without it', () => {
      at('?ultimato=101');
      container.querySelector<HTMLButtonElement>('[data-testid="ultimato-intro-close"]')!.click();
      for (const seed of [102, 103, 104]) {
        container.replaceChildren();
        at(`?ultimato=${seed}`);
      }
      expect(vi.mocked(mountPhaseNavigation).mock.calls.at(-1)![1]!.rogue!.state()).toMatchObject({ seed: 104, round: 1 });
      expect(container.querySelector('[data-testid="ultimato-intro"]')).toBeNull();
      expect(storage.getItem(ULTIMATO_INTRO_COUNT_KEY)).toBe('3');
    });

    it('picking "Jogar o do dia" on the board opens the daily run and puts its seed in the URL', () => {
      const replaceState = vi.fn();
      at('', replaceState);
      vi.mocked(mountProblemLibrary).mock.calls[0]![1].onSelect({ problemId: '__sandbox__', mode: 'rogue', rogue: { kind: 'daily', date: '2026-12-06' } });
      const opts = vi.mocked(mountPhaseNavigation).mock.calls[0]![1]!;
      expect(opts.rogue!.state()).toMatchObject({ mode: 'daily', dailyDate: '2026-12-06', seed: dailySeed('2026-12-06') });
      expect(replaceState).toHaveBeenLastCalledWith(null, "", "/play?ultimato=daily&date=2026-12-06");
    });
  });

  describe('short design link /play?d=<slug> (AD-125)', () => {
    const design = {
      v: 1,
      problemId: 'url-shortener',
      title: 'Meu desenho',
      graph: {
        nodes: [
          { id: 'c', type: 'client_web', label: 'Usuários', position: { x: 0, y: 0 } },
          { id: 'a', type: 'app_server', label: 'API', position: { x: 300, y: 0 } },
        ],
        edges: [{ id: 'e1', from: 'c', to: 'a', direction: 'forward' }],
      },
    };

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('shows the design read-only and "Abrir no meu canvas" opens it as a new session of the player', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ design }), { status: 200 })));
      const replaceState = vi.fn();
      bootstrapApp(container, null, { storage, location: { hash: '', pathname: '/play', search: '?d=abcDEF12' } as Location, history: { replaceState } });
      await vi.waitFor(() => expect(container.querySelector('[data-testid="shared-view"]')).not.toBeNull());
      expect(fetch).toHaveBeenCalledWith('/api/share?slug=abcDEF12');
      expect(mountPhaseNavigation).not.toHaveBeenCalled();
      expect(mountProblemLibrary).not.toHaveBeenCalled();
      container.querySelector<HTMLButtonElement>('[data-testid="shared-fork"]')!.click();
      expect(container.querySelector('[data-testid="shared-view"]')).toBeNull();
      expect(replaceState).toHaveBeenLastCalledWith(null, '', '/play');
      const opts = vi.mocked(mountPhaseNavigation).mock.calls[0]![1] as { problemId: string; designSession?: { graph: { nodes: unknown[] }; playerNickname: string } };
      expect(opts.problemId).toBe('url-shortener');
      expect(opts.designSession?.graph.nodes).toHaveLength(2);
    });

    it('an unknown slug goes to the board with a notice', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
      const replaceState = vi.fn();
      bootstrapApp(container, null, { storage, location: { hash: '', pathname: '/play', search: '?d=zzzzzzzz' } as Location, history: { replaceState } });
      await vi.waitFor(() => expect(mountProblemLibrary).toHaveBeenCalled());
      expect(container.querySelector('[data-testid="shared-view-missing"]')).not.toBeNull();
      expect(replaceState).toHaveBeenCalledWith(null, '', '/play');
    });

    it('a malformed slug never reaches the server', () => {
      vi.stubGlobal('fetch', vi.fn());
      bootstrapApp(container, null, { storage, location: { hash: '', pathname: '/play', search: '?d=../../x' } as Location, history: { replaceState: vi.fn() } });
      expect(fetch).not.toHaveBeenCalled();
      expect(mountProblemLibrary).toHaveBeenCalled();
      expect(container.querySelector('[data-testid="shared-view-missing"]')).not.toBeNull();
    });
  });
});
