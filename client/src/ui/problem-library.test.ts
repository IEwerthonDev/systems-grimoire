import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyProgress, formatUsd, getProblem, listArchivedProblems, listProblems, questXp, MISSION_FIXTURES, type ProgressState } from '@sdq/shared';
import { mountProblemLibrary } from './problem-library';
import { loadProgressState, resetProgress, saveProgressState } from '../storage/progress';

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

/** Seeds a judged quest record: XP from its verdict and score, sealed when the PASS reaches the seal score. */
function recordCompletion(id: string, verdict: 'PASS' | 'PARTIAL', score: number, storage: Storage): void {
  const state = loadProgressState(storage);
  const { difficulty } = (getProblem(id) ?? listArchivedProblems().find((p) => p.id === id))!;
  const at = '2026-12-01T00:00:00.000Z';
  state.quests[id] = {
    problemId: id,
    bestScore: score,
    bestVerdict: verdict,
    bestXp: questXp({ problem: { difficulty }, verdict, score }).xp,
    updatedAt: at,
    modes: ['study'],
    locales: ['pt-BR'],
    ...(verdict === 'PASS' ? { firstPassAt: at } : {}),
    sealed: verdict === 'PASS' && score >= 80,
  };
  saveProgressState(state, storage);
}

const TRACK = ['url-shortener', 'rate-limiter', 'chat-system', 'news-feed', 'delivery-app'];

function seedQuest(storage: Storage, id: string, patch: Partial<ProgressState['quests'][string]> = {}): void {
  const state = emptyProgress();
  state.quests[id] = {
    problemId: id,
    bestScore: 90,
    bestVerdict: 'PASS',
    bestXp: 100,
    updatedAt: '2026-12-01T00:00:00.000Z',
    firstPassAt: '2026-12-01T00:00:00.000Z',
    modes: ['study'],
    locales: ['pt-BR'],
    sealed: true,
    ...patch,
  };
  saveProgressState(state, storage);
}

describe('problem library UI', () => {
  let container: HTMLDivElement;
  let storage: MemoryStorage;

  const q = <T extends Element = HTMLElement>(sel: string): T | null => container.querySelector<T>(sel);
  const card = (id: string) => q(`[data-testid="problem-card-${id}"]`)!;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    storage = new MemoryStorage();
    resetProgress(storage);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ authenticated: false }),
      }),
    );
  });

  afterEach(() => {
    container.remove();
    document.getElementById('sdq-library-styles')?.remove();
    document.getElementById('sdq-auth-styles')?.remove();
    document.querySelectorAll('.sdq-auth-modal, .sdq-auth__toast').forEach((el) => el.remove());
    vi.unstubAllGlobals();
  });

  it('M-17: the track lists the 5 missions in order, real type in bold before the fantasy name', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    const cards = [...container.querySelectorAll<HTMLElement>('[data-testid^="problem-card-"]')];
    expect(cards.map((c) => c.dataset.testid!.replace('problem-card-', ''))).toEqual(TRACK);
    expect(cards.map((c) => c.dataset.difficulty)).toEqual(['easy', 'easy', 'medium', 'medium', 'hard']);
    const name = card('rate-limiter').querySelector('h2')!;
    expect([...name.children].map((el) => el.textContent)).toEqual(['API que aguenta picos', 'Portão da Cidadela']);
    expect(name.firstElementChild!.classList.contains('sdq-library__kind')).toBe(true);
    expect(q('[data-testid="problem-card-netflix-streaming"]')).toBeNull();
  });

  it('M-17: a new player has only F1 open; each locked mission says which one to seal', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    expect(card('url-shortener').dataset.open).toBe('true');
    expect(card('url-shortener').getAttribute('aria-current')).toBe('step');
    for (const id of TRACK.slice(1)) {
      expect(card(id).dataset.open).toBe('false');
      expect(q(`[data-testid="problem-study-${id}"]`)).toBeNull();
      expect(q(`[data-testid="problem-interview-${id}"]`)).toBeNull();
    }
    const lock = q('[data-testid="problem-lock-rate-limiter"]')!;
    expect(lock.textContent).toBe('Sele o Encurtador de links para liberar.');
    expect(lock.querySelector('b.sdq-library__kind')!.textContent).toBe('Encurtador de links');
    expect(q('[data-testid="problem-lock-delivery-app"]')!.textContent).toBe('Sele o Feed de publicações para liberar.');
  });

  it('M-17: sealing F1 opens F2, moves "up next" and shows the seal score', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    expect(card('rate-limiter').dataset.open).toBe('true');
    expect(card('rate-limiter').getAttribute('aria-current')).toBe('step');
    expect(card('url-shortener').hasAttribute('aria-current')).toBe(false);
    expect(q('[data-testid="problem-seal-url-shortener"]')!.textContent).toContain('88');
    expect(q('[data-testid="problem-lock-chat-system"]')!.textContent).toBe('Sele a API que aguenta picos para liberar.');
    expect(q('[data-testid="problem-unlocks-rate-limiter"]')!.textContent).toBe('Selar esta libera o Chat em tempo real.');
  });

  it('M-17: stars earned per mission and the board total', () => {
    seedQuest(storage, 'url-shortener', { stars: ['cheap', 'no-spof'] });
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    const stars = q('[data-testid="problem-stars-url-shortener"]')!;
    expect(stars.dataset.earned).toBe('2');
    expect(stars.getAttribute('aria-label')).toBe('2 de 4 estrelas');
    expect(stars.querySelectorAll('.sdq-library__star--off')).toHaveLength(2);
    expect(q('[data-testid="library-total-progress"]')!.textContent).toBe('1 de 5 seladas · 2 de 20 estrelas');
  });

  it('starts the guided tutorial on the first visit; practice without the guide is the other button', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true }, storage);
    const tutorial = q<HTMLButtonElement>('[data-testid="problem-tutorial-url-shortener"]')!;
    expect(tutorial.classList.contains('sdq-btn--primary')).toBe(true);
    tutorial.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'url-shortener', mode: 'study', guided: true });
    q<HTMLButtonElement>('[data-testid="problem-study-url-shortener"]')!.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'url-shortener', mode: 'study' });
    expect(container.querySelectorAll('[data-testid^="problem-tutorial-"]')).toHaveLength(1);
  });

  it('opens a mission in practice and in the 45-minute interview mode once it is open (AD-066)', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    recordCompletion('rate-limiter', 'PASS', 88, storage);
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true }, storage);
    q<HTMLButtonElement>('[data-testid="problem-study-chat-system"]')!.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'chat-system', mode: 'study' });
    const interview = q<HTMLButtonElement>('[data-testid="problem-interview-chat-system"]')!;
    expect(interview.textContent).toBe('Entrevista · 45 min');
    interview.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'chat-system', mode: 'interview' });
  });

  it('shows the cost cap on missions that have one', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    const cap = q('[data-testid="problem-budget-rate-limiter"]');
    expect(cap?.textContent).toContain(formatUsd(getProblem('rate-limiter')!.costBudget!.monthlyUsd, 'pt-BR'));
    expect(listProblems().filter((p) => p.costBudget).length).toBeGreaterThan(0);
  });

  it('the Archive is gone from the board: no old mission, no record of score or XP', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    expect(q('[data-testid="library-archive"]')).toBeNull();
    expect(container.querySelector('[data-testid^="archive-"]')).toBeNull();
    for (const p of listArchivedProblems()) expect(container.querySelector(`[data-testid$="-${p.id}"]`)).toBeNull();
  });

  it('M-18: the daily diagnosis is locked until F1 is sealed and says why', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true, now: () => new Date('2026-12-05T12:00:00Z') }, storage);
    expect(q('[data-testid="library-diagnosis"]')!.dataset.open).toBe('false');
    expect(q('[data-testid="library-diagnosis-lock"]')!.textContent).toBe('Sele o Encurtador de links para liberar.');
    expect(q('[data-testid="library-diagnosis-cta"]')).toBeNull();
    expect(q('[data-testid="problem-unlocks-url-shortener"]')!.textContent).toBe('Selar esta libera a API que aguenta picos e o Diagnóstico do dia.');
  });

  it('M-18: with F1 sealed the diagnosis opens today\'s broken drawing of a sealed mission in the lab', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, now: () => new Date('2026-12-05T12:00:00Z') }, storage);
    const today = q('[data-testid="library-diagnosis-today"]')!;
    expect(today.dataset.mission).toBe('url-shortener');
    expect(today.textContent).toContain('5 de dezembro · do Encurtador de links');
    q<HTMLButtonElement>('[data-testid="library-diagnosis-cta"]')!.click();
    const sel = onSelect.mock.calls[0]![0];
    expect(sel).toMatchObject({ problemId: '__sandbox__', mode: 'sandbox' });
    expect(sel.graph.nodes.length).toBeGreaterThan(0);
    expect(sel.notice).toBeUndefined();
    expect(sel.diagnosis).toMatchObject({ date: '2026-12-05', missionId: 'url-shortener' });
    expect(q('[data-testid="library-diagnosis-streak"]')).toBeNull();
  });

  it('M-18: the board shows the diagnosis streak and whether today is fixed', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    const state = loadProgressState(storage);
    saveProgressState({ ...state, diagnosis: ['2026-12-03', '2026-12-04', '2026-12-05'] }, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true, now: () => new Date('2026-12-05T12:00:00Z') }, storage);
    expect(q('[data-testid="library-diagnosis-streak"]')!.textContent).toBe('Consertado hoje. Sequência: 3 dias');
  });

  it('AD-067: with the flag off the Ultimato card says "Em breve" and its button is off, same weight as Missões', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true, ultimatumEnabled: false }, storage);
    expect(q('[data-testid="library-ultimatum"]')!.dataset.status).toBe('soon');
    expect(q('[data-testid="library-ultimatum-soon"]')!.textContent).toBe('Em breve');
    expect(q<HTMLButtonElement>('[data-testid="library-ultimatum-soon-cta"]')!.disabled).toBe(true);
    expect(q('[data-testid="library-ultimatum-daily"]')).toBeNull();
  });

  it('AD-067: Missões and Ultimato sit side by side above the track, same card and same primary button', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, ultimatumEnabled: true, now: () => new Date('2026-12-06T10:00:00Z') }, storage);
    const modes = q('[data-testid="library-modes"]')!;
    const cards = [...modes.children] as HTMLElement[];
    expect(cards.map((c) => c.dataset.testid)).toEqual(['library-mode-missions', 'library-ultimatum']);
    expect(cards[0]!.className).toBe(cards[1]!.className);
    expect(modes.nextElementSibling).toBe(q('[data-testid="library-trail"]'));
    expect(modes.getAttribute('aria-label')).toBe('Modos de jogo');
    const missionsCta = q<HTMLButtonElement>('[data-testid="library-mode-missions-cta"]')!;
    const daily = q<HTMLButtonElement>('[data-testid="library-ultimatum-daily"]')!;
    expect(missionsCta.className).toBe(daily.className);
    expect(daily.className).toContain('sdq-btn--primary');
    expect(missionsCta.textContent).toBe('Ver as missões');
    missionsCta.click();
    expect(onSelect).not.toHaveBeenCalled();
    expect(q('[data-testid="library-mode-missions-all"]')).toBeNull();
  });

  it('first visit: the tutorial is offered once up top and once on its own card, not a third time in Missões', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true, ultimatumEnabled: true }, storage);
    const tutorialButtons = [...container.querySelectorAll<HTMLButtonElement>('button')].filter((b) => /tutorial/i.test(b.textContent ?? ''));
    expect(tutorialButtons.map((b) => b.dataset.testid)).toEqual(['library-arena-play', 'problem-tutorial-url-shortener']);
  });

  it('AD-067: the Ultimato is open from the start, with nothing sealed; F2 no longer says it unlocks it', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, ultimatumEnabled: true, now: () => new Date('2026-12-06T10:00:00Z') }, storage);
    expect(q('[data-testid="library-ultimatum"]')!.dataset.status).toBe('open');
    expect(q('[data-testid="library-ultimatum-lock"]')).toBeNull();
    q<HTMLButtonElement>('[data-testid="library-ultimatum-daily"]')!.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: '__sandbox__', mode: 'rogue', rogue: { kind: 'daily', date: '2026-12-06' } });
    container.replaceChildren();
    recordCompletion('url-shortener', 'PASS', 88, storage);
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, ultimatumEnabled: true }, storage);
    expect(q('[data-testid="problem-unlocks-rate-limiter"]')!.textContent).toBe('Selar esta libera o Chat em tempo real.');
    expect(q('[data-testid="library-mode-missions-next"]')!.textContent).toBe('Próxima: API que aguenta picos');
    q<HTMLButtonElement>('[data-testid="library-mode-missions-cta"]')!.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'rate-limiter', mode: 'study' });
  });

  it('AD-067: a PASS with goals open (recorded after the rule) does not seal the mission on the board', () => {
    seedQuest(storage, 'url-shortener', { sealed: false });
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    expect(card('url-shortener').dataset.sealed).toBe('false');
    expect(card('rate-limiter').dataset.open).toBe('false');
  });

  it('RG-01.1: the open Ultimato card has "Jogar o do dia", "Semente livre" and the "Modo novo" tag', () => {
    recordCompletion('rate-limiter', 'PASS', 85, storage);
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, ultimatumEnabled: true }, storage);
    expect(q('[data-testid="library-ultimatum-new"]')!.textContent).toBe('Modo novo');
    expect(q('[data-testid="library-ultimatum-daily"]')!.textContent).toBe('Jogar o do dia');
    expect(q('[data-testid="library-ultimatum-free"]')!.textContent).toBe('Semente livre');
    const field = q<HTMLInputElement>('[data-testid="library-ultimatum-seed"]')!;
    field.value = '123';
    q<HTMLButtonElement>('[data-testid="library-ultimatum-free"]')!.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: '__sandbox__', mode: 'rogue', rogue: { kind: 'free', seed: 123 } });
    field.value = '';
    q<HTMLButtonElement>('[data-testid="library-ultimatum-free"]')!.click();
    const random = onSelect.mock.calls.at(-1)![0].rogue;
    expect(random.kind).toBe('free');
    expect(Number.isInteger(random.seed) && random.seed >= 0 && random.seed <= 0xffffffff).toBe(true);
  });

  it('RG-01.3: an invalid free seed shows an error and opens nothing', () => {
    recordCompletion('rate-limiter', 'PASS', 85, storage);
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, ultimatumEnabled: true }, storage);
    q<HTMLInputElement>('[data-testid="library-ultimatum-seed"]')!.value = '-4';
    q<HTMLButtonElement>('[data-testid="library-ultimatum-free"]')!.click();
    expect(onSelect).not.toHaveBeenCalled();
    const error = q('[data-testid="library-ultimatum-seed-error"]')!;
    expect(error.hidden).toBe(false);
    expect(error.textContent).toContain('Semente inválida');
    expect(q('[data-testid="library-ultimatum-seed"]')!.getAttribute('aria-invalid')).toBe('true');
  });

  it('a saved run in progress shows "Continuar corrida" with its round', () => {
    recordCompletion('rate-limiter', 'PASS', 85, storage);
    storage.setItem('sdq-rogue-run', JSON.stringify({ v: 1, rules: 'v3', seed: 9, mode: 'free', dailyDate: null, commands: [], draft: null }));
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, ultimatumEnabled: true }, storage);
    const resume = q<HTMLButtonElement>('[data-testid="library-ultimatum-resume"]')!;
    expect(resume.textContent).toBe('Continuar corrida · rodada 1');
    resume.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: '__sandbox__', mode: 'rogue', rogue: { kind: 'resume' } });
  });

  it('F3: the crest shows level and XP from local progress and opens the profile', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    const crest = q<HTMLButtonElement>('[data-testid="library-crest"]')!;
    expect(crest.querySelector('[data-testid="library-crest-xp"]')!.textContent).toBe('113 / 200 XP');
    expect(crest.getAttribute('aria-label')).toContain('Aprendiz');
    crest.click();
    const panel = document.querySelector('[data-testid="profile-panel"]')!;
    expect(panel.querySelector('[data-testid="profile-ach-first_seal"]')!.getAttribute('data-locked')).toBe('false');
    expect(panel.querySelector('[data-testid="profile-ach-rogue_victory"]')!.getAttribute('data-locked')).toBe('true');
    expect(panel.querySelectorAll('[data-testid^="profile-ach-"]')).toHaveLength(23);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('[data-testid="profile-panel"]')).toBeNull();
  });

  it('opens the free lab from the board', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true }, storage);
    q<HTMLButtonElement>('[data-testid="library-sandbox-cta"]')!.click();
    expect(onSelect).toHaveBeenCalledWith({ problemId: '__sandbox__', mode: 'sandbox' });
  });

  it('AD-066: no time ranking anywhere on the Board, neither on missions nor in the Archive', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    expect(container.querySelector('[data-testid^="problem-ranking-"]')).toBeNull();
    expect(container.querySelector('[data-testid^="archive-ranking-"]')).toBeNull();
    expect(container.querySelector('[data-testid^="problem-speedrun-"]')).toBeNull();
    expect(container.querySelector('[data-testid="leaderboard-panel"]')).toBeNull();
    expect(container.textContent).not.toMatch(/speedrun/i);
  });

  it('renders EN and PT-BR locale buttons with pt-BR active by default', () => {
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    expect(q('[data-testid="locale-pt-BR"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(q('[data-testid="locale-en"]')!.getAttribute('aria-pressed')).toBe('false');
    expect(q('.sdq-library__title')?.textContent).toBe('Quadro de missões');
    expect(q('[data-testid="problem-kind-url-shortener"]')?.textContent).toBe('Encurtador de links');
  });

  it('switches the sign-in button language with the locale buttons', () => {
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    const signIn = () => q('[data-testid="auth-sign-in"]')?.textContent;
    expect(signIn()).toBe('Entrar com Google');
    q<HTMLButtonElement>('[data-testid="locale-en"]')?.click();
    expect(signIn()).toBe('Sign in with Google');
    expect(document.documentElement.lang).toBe('en');
    q<HTMLButtonElement>('[data-testid="locale-pt-BR"]')?.click();
    expect(signIn()).toBe('Entrar com Google');
  });

  it('clicking EN switches kinds, fantasy names and lock reasons; PT-BR restores', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    q<HTMLButtonElement>('[data-testid="locale-en"]')?.click();
    expect(q('[data-testid="locale-en"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(q('.sdq-library__title')?.textContent).toBe('Quest board');
    expect(q('[data-testid="library-open-sessions"]')?.textContent).toBe('My sessions');
    expect(q('[data-testid="problem-kind-url-shortener"]')?.textContent).toBe('URL shortener');
    expect(q('[data-testid="problem-title-url-shortener"]')?.textContent).toBe("Scribe's Shortcuts");
    expect(q('[data-testid="problem-lock-rate-limiter"]')?.textContent).toBe('Seal the URL shortener to unlock.');
    expect(q<HTMLAnchorElement>('[data-testid="library-intro-link"]')!.getAttribute('href')).toBe('/en');
    expect(q<HTMLAnchorElement>('[data-testid="library-brand"]')!.getAttribute('href')).toBe('/en');
    q<HTMLButtonElement>('[data-testid="locale-pt-BR"]')?.click();
    expect(q('.sdq-library__title')?.textContent).toBe('Quadro de missões');
    expect(q('[data-testid="problem-kind-url-shortener"]')?.textContent).toBe('Encurtador de links');
    expect(q<HTMLAnchorElement>('[data-testid="library-intro-link"]')!.getAttribute('href')).toBe('/');
  });

  it('locale preference survives remount via storage', () => {
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    q<HTMLButtonElement>('[data-testid="locale-en"]')?.click();
    container.replaceChildren();
    document.getElementById('sdq-library-styles')?.remove();
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    expect(q('[data-testid="locale-en"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(q('.sdq-library__title')?.textContent).toBe('Quest board');
  });

  it('shows continue-session for latest in_progress and opens it on click', async () => {
    const older = {
      id: 'old',
      problemId: 'rate-limiter',
      playerNickname: 'alice',
      status: 'in_progress' as const,
      graph: { nodes: [], edges: [] },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const latest = {
      id: 'new',
      problemId: 'url-shortener',
      playerNickname: 'alice',
      status: 'in_progress' as const,
      graph: {
        nodes: [
          {
            id: 'n1',
            type: 'app_server' as const,
            label: 'App',
            position: { x: 0, y: 0, z: 0 },
          },
        ],
        edges: [],
      },
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-02T00:00:00.000Z',
      mode: 'study' as const,
    };
    const listSessionsFn = vi.fn().mockResolvedValue([older, latest]);
    const onContinueSession = vi.fn();

    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        onContinueSession,
        listSessionsFn,
        getNickname: () => 'alice',
      },
      storage,
    );

    await vi.waitFor(() => {
      expect(container.querySelector<HTMLElement>('[data-testid="continue-session"]')?.hidden).toBe(false);
    });
    expect(listSessionsFn).toHaveBeenCalledWith(
      { nickname: 'alice', status: 'in_progress' },
      expect.anything(),
    );

    container.querySelector<HTMLButtonElement>('[data-testid="continue-session"]')!.click();
    expect(onContinueSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'new', problemId: 'url-shortener' }),
    );
  });

  it('hides continue-session when nickname is empty without listing sessions', async () => {
    const listSessionsFn = vi.fn();
    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        onContinueSession: () => undefined,
        listSessionsFn,
        getNickname: () => '',
      },
      storage,
    );

    await vi.waitFor(() => {
      expect(container.querySelector<HTMLElement>('[data-testid="continue-session"]')?.hidden).toBe(true);
    });
    expect(listSessionsFn).not.toHaveBeenCalled();
  });

  it('looks up in-progress sessions under the account nickname after sign-in', async () => {
    storage.setItem('sdq-nickname', 'player_4821');
    const listSessionsFn = vi.fn().mockResolvedValue([]);

    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        onContinueSession: () => undefined,
        listSessionsFn,
        authUiOptions: {
          fetchMeFn: vi.fn().mockResolvedValue({
            authenticated: true,
            userId: 'u-1',
            publicNickname: 'ewerthon',
          }),
          loadLocalSessionsFn: () => [],
          clearAuthQuery: () => undefined,
          locationSearch: '',
        },
      },
      storage,
    );

    await vi.waitFor(() => {
      expect(listSessionsFn).toHaveBeenLastCalledWith(
        { nickname: 'ewerthon', status: 'in_progress' },
        expect.anything(),
      );
    });
    expect(storage.getItem('sdq-nickname')).toBe('ewerthon');
  });

  it('hides continue-session when there is no in_progress session', async () => {
    const listSessionsFn = vi.fn().mockResolvedValue([]);
    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        onContinueSession: () => undefined,
        listSessionsFn,
        getNickname: () => 'alice',
      },
      storage,
    );

    await vi.waitFor(() => {
      expect(listSessionsFn).toHaveBeenCalled();
    });
    expect(container.querySelector<HTMLElement>('[data-testid="continue-session"]')?.hidden).toBe(true);
  });

  it('shows maintenance banner and blocks new session start', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(
      container,
      {
        onSelect,
        edgeFlags: {
          maintenance: true,
          newProblemIds: [],
          bannerText: 'Down for maintenance',
        },
      },
      storage,
    );

    const banner = container.querySelector('[data-testid="library-edge-banner"]') as HTMLElement;
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toContain('Down for maintenance');

    const study = container.querySelector(
      '[data-testid="problem-study-url-shortener"]',
    ) as HTMLButtonElement;
    expect(study.disabled).toBe(true);
    study.click();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('reflects newProblemIds badge and bannerText when present', () => {
    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        edgeFlags: {
          maintenance: false,
          newProblemIds: ['url-shortener'],
          bannerText: 'Fresh problems landed',
        },
      },
      storage,
    );

    const banner = container.querySelector('[data-testid="library-edge-banner"]') as HTMLElement;
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toContain('Fresh problems landed');
    expect(
      container.querySelector('[data-testid="library-new-badge-url-shortener"]'),
    ).toBeTruthy();

    const study = container.querySelector(
      '[data-testid="problem-study-url-shortener"]',
    ) as HTMLButtonElement;
    expect(study.disabled).toBe(false);
  });

  it('fail-open when edge config loader rejects — app stays playable', async () => {
    const onSelect = vi.fn();
    mountProblemLibrary(
      container,
      {
        onSelect,
        loadEdgeFlagsFn: async () => {
          throw new Error('unreachable');
        },
      },
      storage,
    );

    await vi.waitFor(() => {
      const study = container.querySelector(
        '[data-testid="problem-study-url-shortener"]',
      ) as HTMLButtonElement;
      expect(study.disabled).toBe(false);
    });

    container
      .querySelector<HTMLButtonElement>('[data-testid="problem-study-url-shortener"]')!
      .click();
    expect(onSelect).toHaveBeenCalledWith({ problemId: 'url-shortener', mode: 'study' });
  });

  describe('AD-120: the home shows the horde, with the way in on top of it', () => {
    const mountArena = (extra: Partial<Parameters<typeof mountProblemLibrary>[1]> = {}) => {
      const onSelect = vi.fn();
      mountProblemLibrary(container, { onSelect, skipAuthUi: true, arenaStill: true, ultimatumEnabled: true, now: () => new Date('2026-12-05T12:00:00Z'), ...extra }, storage);
      return onSelect;
    };
    const play = () => q<HTMLButtonElement>('[data-testid="library-arena-play"]')!;

    it('the arena comes right after the header and carries the title and the board totals, second to the scene', () => {
      recordCompletion('url-shortener', 'PASS', 88, storage);
      mountArena();
      const arena = q('[data-testid="library-arena"]')!;
      expect(q('.sdq-library__header')!.nextElementSibling).toBe(arena);
      expect(arena.querySelector('.sdq-library__title')!.textContent).toBe('Quadro de missões');
      expect(arena.querySelector('[data-testid="library-total-progress"]')!.textContent).toBe('1 de 5 seladas · 0 de 20 estrelas');
      expect(arena.querySelector('[data-testid="library-arena-scene"]')!.getAttribute('aria-hidden')).toBe('true');
      expect(arena.querySelector('[data-testid="library-arena-scene"]')!.getAttribute('data-origin')).toBe('sealed');
      expect(q('[data-testid="library-arena-caption"]')!.textContent).toContain('Vitrine da missão selada · Encurtador de links');
      expect(q('[data-testid="library-arena-summary"]')!.textContent).toMatch(/^Vitrine da missão selada de Encurtador de links: no pico de [\d.]+ RPS, .+\.$/);
      expect(q('[data-testid="library-arena-actions"]')!.getAttribute('aria-label')).toBe('Jogar');
    });

    it('first visit: the tutorial is the way in; the diagnosis is still locked, the Ultimato is there', () => {
      const onSelect = mountArena();
      expect(play().dataset.action).toBe('tutorial');
      expect(play().textContent).toBe('Começar pelo tutorialEncurtador de links');
      expect(play().className).toContain('sdq-btn--primary');
      expect(q('[data-testid="library-arena-diagnosis"]')).toBeNull();
      play().click();
      expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'url-shortener', mode: 'study', guided: true });
      q<HTMLButtonElement>('[data-testid="library-arena-ultimatum"]')!.click();
      expect(onSelect).toHaveBeenLastCalledWith({ problemId: '__sandbox__', mode: 'rogue', rogue: { kind: 'daily', date: '2026-12-05' } });
    });

    it('after a seal: next mission and the daily diagnosis, the same ones the cards below open', () => {
      recordCompletion('url-shortener', 'PASS', 88, storage);
      const onSelect = mountArena();
      expect(play().getAttribute('aria-label')).toBe('Próxima missão · API que aguenta picos');
      play().click();
      expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'rate-limiter', mode: 'study' });
      q<HTMLButtonElement>('[data-testid="library-arena-diagnosis"]')!.click();
      const fromArena = onSelect.mock.calls.at(-1)![0];
      q<HTMLButtonElement>('[data-testid="library-diagnosis-cta"]')!.click();
      expect(fromArena).toEqual(onSelect.mock.calls.at(-1)![0]);
      expect(fromArena.diagnosis).toMatchObject({ date: '2026-12-05' });
    });

    it('a drawing left half-way: "Continuar missão" resumes it and the scene shows the player’s own drawing', async () => {
      const onResumeDraft = vi.fn();
      mountArena({ getLocalDraft: () => ({ problemId: 'url-shortener', mode: 'study', graph: MISSION_FIXTURES['url-shortener/bad'] }), onResumeDraft });
      expect(play().dataset.action).toBe('resume');
      expect(play().getAttribute('aria-label')).toBe('Continuar missão · Encurtador de links');
      expect(q('[data-testid="library-arena-scene"]')!.getAttribute('data-origin')).toBe('draft');
      play().click();
      expect(onResumeDraft).toHaveBeenCalledTimes(1);
    });

    it('everything sealed: review the track; English follows the language switch', () => {
      for (const id of TRACK) recordCompletion(id, 'PASS', 90, storage);
      mountArena({ ultimatumEnabled: false });
      expect(play().dataset.action).toBe('review');
      expect(q('[data-testid="library-arena-ultimatum"]')).toBeNull();
      q<HTMLButtonElement>('[data-testid="locale-en"]')!.click();
      expect(play().textContent).toBe('Review the missions');
      expect(q('[data-testid="library-arena-diagnosis"]')!.textContent).toBe('Daily diagnosis');
      expect(q('.sdq-arena__hook')!.textContent).toBe('The horde is already at the gate. See what gives way and step in to hold it.');
      expect(q('[data-testid="library-arena-caption"]')!.textContent).toContain('Sealed mission showcase · Food delivery app');
    });
  });
});
