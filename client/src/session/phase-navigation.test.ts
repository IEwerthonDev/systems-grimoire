import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { BUDGET_REFERENCE_GRAPHS, evaluateCostBudget, getGoldenGraph, getMission, getProblem, questXp, type ArchitectureGraph, type JudgeResult } from '@sdq/shared';
import { submissionGoals } from '../ui/result-mission';
import { clearCachedJudgePayload } from '../judge/judge-api';
import { setLocale } from '../i18n/locale';
import { VERDICT_LABELS } from '../ui/result-panel';
import { PALETTE_DROP_EVENT, PALETTE_MIME_TYPE } from '../ui/palette';
import {
  canGoBackPhase,
  getPreviousPhase,
  PHASE_ORDER,
  retreatPhase,
} from './phase-machine';
import {
  getPhaseLayerVisibility,
  mountPhaseNavigation,
} from './phase-navigation';
import {
  advancePhase,
  createSession,
  getGraph,
  getJudgeResult,
  getRequirements,
  getSession,
  goBackPhase,
  resetSessionStore,
  setGraph,
  setRequirements,
} from './session-store';

/** Open mission goals ask before sending (MISSOES-V2 §2.5); these flows send anyway. */
function sendAnywayIfGoalsOpen(root: ParentNode): void {
  const confirm = root.querySelector<HTMLElement>('[data-testid="submit-goals-confirm"]');
  if (confirm && !confirm.hidden) root.querySelector<HTMLButtonElement>('[data-testid="submit-goals-send"]')!.click();
}

function clickAdvanceRequirements(root: ParentNode = document): void {
  const advance = root.querySelector<HTMLButtonElement>('[data-testid="requirements-advance"]')!;
  advance.click();
  if (root.querySelector('[data-testid="requirements-warning"]:not([hidden])')) {
    advance.click();
  }
}

const sampleJudgeResult: JudgeResult = {
  verdict: 'PARTIAL',
  score: 75,
  summary: 'Design promissor com lacunas.',
  nextStep: 'Adicione Redis para redirects.',
  strengths: [
    {
      title: 'Camadas claras',
      explanation: 'Tráfego passa pelo app server.',
      howToImprove: 'Documente leitura vs escrita.',
      whyItMatters: 'Facilita escalar.',
    },
  ],
  criticalIssues: [],
  improvements: [],
  requirementCoverage: [],
  judgeDebate: {
    rigorous: 'Falta cache.',
    pragmatic: 'Protótipo ok.',
    consensus: 'Score 75/100.',
  },
  scaleNarrative: '',
};

const sampleGraph: ArchitectureGraph = {
  nodes: [
    {
      id: 'app-1',
      type: 'app_server',
      label: 'App',
      position: { x: 0, y: 0, z: 0 },
    },
  ],
  edges: [],
};

function createPaletteDropEvent(type: string): Event {
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', {
    value: {
      dropEffect: 'none',
      getData: (format: string) => (format === PALETTE_MIME_TYPE ? type : ''),
    },
  });
  Object.defineProperty(event, 'clientX', { value: 120 });
  Object.defineProperty(event, 'clientY', { value: 80 });
  return event;
}

describe('phase navigation', () => {
  describe('phase machine back navigation', () => {
    it('getPreviousPhase walks result → canvas → requirements → estimate → briefing', () => {
      expect(getPreviousPhase('result')).toBe('canvas');
      expect(getPreviousPhase('canvas')).toBe('requirements');
      expect(getPreviousPhase('requirements')).toBe('estimate');
      expect(getPreviousPhase('estimate')).toBe('briefing');
      expect(getPreviousPhase('requirements', { hasEstimate: false })).toBe('briefing');
      expect(getPreviousPhase('briefing')).toBeNull();
    });

    it('canGoBackPhase is false only at briefing', () => {
      for (const phase of PHASE_ORDER) {
        expect(canGoBackPhase(phase)).toBe(phase !== 'briefing');
      }
    });

    it('retreatPhase throws at briefing', () => {
      expect(() => retreatPhase('briefing')).toThrow(/cannot go back/i);
    });
  });

  describe('session store back navigation', () => {
    beforeEach(() => {
      resetSessionStore();
    });

    it('goBackPhase walks result → canvas → requirements → estimate → briefing', () => {
      createSession('url-shortener', 'study');
      advancePhase();
      advancePhase();
      advancePhase();
      advancePhase();
      expect(getSession()?.phase).toBe('result');

      expect(goBackPhase().phase).toBe('canvas');
      expect(goBackPhase().phase).toBe('requirements');
      expect(goBackPhase().phase).toBe('estimate');
      expect(goBackPhase().phase).toBe('briefing');
    });

    it('goBackPhase throws at briefing', () => {
      createSession('url-shortener', 'study');
      expect(() => goBackPhase()).toThrow(/cannot go back/i);
    });

    it('preserves requirements when going back from canvas', () => {
      createSession('url-shortener', 'study');
      setRequirements({
        functional: ['Gerar slug único para cada URL'],
        nonFunctional: ['Latência de redirect abaixo de 50ms'],
      });
      advancePhase();
      advancePhase();
      advancePhase();
      expect(getSession()?.phase).toBe('canvas');

      goBackPhase();

      expect(getSession()?.phase).toBe('requirements');
      expect(getRequirements()).toEqual({
        functional: ['Gerar slug único para cada URL'],
        nonFunctional: ['Latência de redirect abaixo de 50ms'],
      });
    });

    it('preserves graph when going back from canvas', () => {
      createSession('url-shortener', 'study');
      advancePhase();
      advancePhase();
      advancePhase();
      setGraph(sampleGraph);

      goBackPhase();

      expect(getSession()?.phase).toBe('requirements');
      expect(getGraph().nodes).toHaveLength(1);
    });
  });

  describe('phase layer visibility', () => {
    it('shows only briefing layer at start', () => {
      expect(getPhaseLayerVisibility('briefing')).toEqual({
        briefing: true,
        requirements: false,
        palette: false,
        submit: false,
        result: false,
        showBack: true,
      });
    });

    it('shows palette and submit on canvas, result panel on result', () => {
      expect(getPhaseLayerVisibility('canvas')).toMatchObject({
        palette: true,
        submit: true,
        result: false,
        showBack: true,
      });
      expect(getPhaseLayerVisibility('result')).toMatchObject({
        palette: false,
        submit: false,
        result: true,
        showBack: true,
      });
    });
  });

  describe('mounted phase navigation', () => {
    let container: HTMLDivElement;

    beforeEach(() => {
      resetSessionStore();
      container = document.createElement('div');
      document.body.append(container);
    });

    afterEach(() => {
      container.remove();
    });

    it('syncs blueprint to empty graph when starting a new challenge', () => {
      const setGraphMock = vi.fn();
      (
        window as Window & {
          __BLUEPRINT__?: {
            setGraph: (g: ArchitectureGraph) => void;
            resetHistory: () => void;
            setShortcutsEnabled: (enabled: boolean) => void;
          };
        }
      ).__BLUEPRINT__ = { setGraph: setGraphMock, resetHistory: vi.fn(), setShortcutsEnabled: vi.fn() };

      mountPhaseNavigation(container, { problemId: 'url-shortener' });

      expect(getGraph().nodes).toEqual([]);
      expect(setGraphMock).toHaveBeenCalledWith(
        expect.objectContaining({ nodes: [], edges: [] }),
      );

      delete (window as Window & { __BLUEPRINT__?: unknown }).__BLUEPRINT__;
    });

    it('starts at briefing and advances through requirements to canvas', () => {
      mountPhaseNavigation(container, {
        submitForJudging: vi.fn().mockResolvedValue(sampleJudgeResult),
      });

      expect(getSession()?.phase).toBe('briefing');
      expect(container.querySelector('[data-testid="briefing-panel"]')?.hasAttribute('hidden')).toBe(
        false,
      );
      expect(
        container.querySelector('[data-testid="requirements-panel"]')?.hasAttribute('hidden'),
      ).toBe(true);

      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();

      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      expect(getSession()?.phase).toBe('requirements');
      expect(
        container.querySelector('[data-testid="requirements-panel"]')?.hasAttribute('hidden'),
      ).toBe(false);

      clickAdvanceRequirements(container);
      expect(getSession()?.phase).toBe('canvas');
      expect(container.querySelector('[data-testid="component-palette"]')?.hasAttribute('hidden')).toBe(
        false,
      );
      expect(window.__GAME_STATE__.phase).toBe('canvas');
      const phaseBack = container.querySelector('[data-testid="phase-back"]');
      expect(phaseBack?.classList.contains('sdq-phase-back--in-header')).toBe(true);
      expect(
        container
          .querySelector('[data-testid="session-header-leading"]')
          ?.contains(phaseBack),
      ).toBe(true);
      const phaseNavCss = document.getElementById('sdq-phase-nav-styles')?.textContent ?? '';
      expect(phaseNavCss).toContain('phase-back');
      expect(container.querySelector('[data-testid="hints-panel"]')).toBeNull();
    });

    it('shows the cost purse in the header on budget quests and follows graph changes (AD-051)', () => {
      const nav = mountPhaseNavigation(container, { problemId: 'pastebin' });
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      const purse = container.querySelector<HTMLElement>('[data-testid="budget-purse"]')!;
      expect(purse).toBeTruthy();
      setGraph(BUDGET_REFERENCE_GRAPHS['pastebin']!);
      const expected = evaluateCostBudget(getProblem('pastebin')!, getGraph(), 'pt-BR')!;
      expect(purse.hidden).toBe(false);
      expect(purse.getAttribute('aria-valuenow')).toBe(String(expected.costUsd));
      expect(container.querySelector<HTMLElement>('[data-testid="canvas-cost"]')!.hidden).toBe(true);
      nav.destroy();
      expect(container.querySelector('[data-testid="budget-purse"]')).toBeNull();
    });

    it('F2 AC2: a submit seals a "Submetida" version carrying score and verdict', async () => {
      localStorage.removeItem('sdq-versions:url-shortener');
      mountPhaseNavigation(container, { submitForJudging: vi.fn().mockResolvedValue(sampleJudgeResult) });
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      setGraph(sampleGraph);
      container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));
      const stored = JSON.parse(localStorage.getItem('sdq-versions:url-shortener') ?? '{}') as { versions: Array<{ name: string; judge?: { score: number; verdict: string } }> };
      expect(stored.versions.at(-1)?.name).toBe('Submetida');
      expect(stored.versions.at(-1)?.judge).toEqual({ score: sampleJudgeResult.score, verdict: sampleJudgeResult.verdict });
      expect(window.__GAME_STATE__.versions).toBe(stored.versions.length);
      localStorage.removeItem('sdq-versions:url-shortener');
    });

    it('F3 + AD-067: a judged result records progress once; with goals open it is not sealed and the XP box shows the goals math', async () => {
      localStorage.removeItem('sdq-progress');
      const pass = { ...sampleJudgeResult, verdict: 'PASS' as const, score: 85, criticalIssues: [] };
      const nav = mountPhaseNavigation(container, { submitForJudging: vi.fn().mockResolvedValue(pass) });
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      setGraph(sampleGraph);
      container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));
      const goals = submissionGoals(getMission('url-shortener')!, sampleGraph);
      expect(goals.met).toBeLessThan(goals.total);
      const expected = questXp({ problem: getProblem('url-shortener')!, verdict: 'PASS', score: 85, goals }).xp;
      expect(expected).toBeLessThan(85);
      const box = container.querySelector('[data-testid="result-xp"] [data-testid="result-xp-box"]')!;
      expect(box).toBeTruthy();
      expect(box.querySelector('[data-testid="result-xp-lines"]')!.textContent).toContain('Missão (85% × metade de 100)+43');
      expect(box.querySelector('[data-testid="result-achievements"] [data-achievement="first_seal"]')).toBeNull();
      const stored = JSON.parse(localStorage.getItem('sdq-progress')!) as { v: number; quests: Record<string, { bestXp: number; sealed?: boolean }> };
      expect(stored.v).toBe(2);
      expect(stored.quests['url-shortener']!.bestXp).toBe(expected);
      expect(stored.quests['url-shortener']!.sealed).toBe(false);
      nav.sync();
      expect(JSON.parse(localStorage.getItem('sdq-progress')!).quests['url-shortener'].bestXp).toBe(expected);
      expect(container.querySelectorAll('[data-testid="result-xp-box"]')).toHaveLength(1);
      localStorage.removeItem('sdq-progress');
    });

    it('keeps the plain cost/month on quests without a cap', () => {
      // AD-130: F1 gained a soft cap; an archived quest without one keeps the plain cost.
      mountPhaseNavigation(container, { problemId: 'zoom-conference' });
      expect(container.querySelector('[data-testid="budget-purse"]')).toBeNull();
    });

    it('does not mount hints-panel on study canvas phase', () => {
      mountPhaseNavigation(container, { mode: 'study' });
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      expect(getSession()?.phase).toBe('canvas');
      expect(document.querySelector('[data-testid="hints-panel"]')).toBeNull();
      expect(container.querySelector('[data-testid="hints-panel"]')).toBeNull();
    });

    it('shows back button at briefing for home exit', () => {
      mountPhaseNavigation(container, { onExitToLibrary: vi.fn() });
      expect(container.querySelector('[data-testid="phase-back"]')?.hasAttribute('hidden')).toBe(
        false,
      );
    });

    it('hides palette fab outside canvas phase', () => {
      mountPhaseNavigation(container);
      expect(container.querySelector('[data-testid="palette-fab"]')?.hasAttribute('hidden')).toBe(
        true,
      );
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      expect(container.querySelector('[data-testid="palette-fab"]')?.hasAttribute('hidden')).toBe(
        false,
      );
    });

    it('exits to library when back is clicked from canvas', () => {
      const onExitToLibrary = vi.fn();
      mountPhaseNavigation(container, { onExitToLibrary });

      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();

      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      expect(getSession()?.phase).toBe('canvas');

      container.querySelector<HTMLButtonElement>('[data-testid="phase-back"]')!.click();
      expect(onExitToLibrary).toHaveBeenCalledTimes(1);
      expect(getSession()?.phase).toBe('canvas');
    });

    it('advances to result on valid submit, mounts result panel, and preserves judgeResult on back', async () => {
      const upsertSessionFn = vi.fn().mockResolvedValue({
        id: 'session-1',
        status: 'in_progress',
      });
      mountPhaseNavigation(container, {
        submitForJudging: vi.fn().mockResolvedValue(sampleJudgeResult),
        upsertSessionFn,
      });

      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();

      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);

      setGraph(sampleGraph);
      container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
      sendAnywayIfGoalsOpen(container);

      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));

      expect(getJudgeResult()?.verdict).toBe('PARTIAL');
      expect(container.querySelector('[data-testid="result-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="judge-sidebar"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="session-confirm-modal"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="result-verdict-badge"]')?.textContent).toBe(
        'Parcial',
      );

      container.querySelector<HTMLButtonElement>('[data-testid="result-nav-canvas"]')!.click();

      await vi.waitFor(() => expect(getSession()?.phase).toBe('canvas'));
      expect(upsertSessionFn).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'in_progress',
          playerNickname: expect.any(String),
          graph: expect.objectContaining({ nodes: expect.any(Array) }),
        }),
      );
      expect(getGraph().nodes).toHaveLength(1);
      expect(getJudgeResult()?.score).toBe(75);
      expect(
        container.querySelector('[data-testid="result-panel-host"]')?.hasAttribute('hidden'),
      ).toBe(true);
    });

    // One verdict per test: the two full flows in one test came within 0.5 s of the 5 s timeout on the CI runner.
    async function confirmAfterVerdict(result: JudgeResult, saved: { id: string; status: string }) {
      const upsert = vi.fn().mockResolvedValue(saved);
      mountPhaseNavigation(container, {
        submitForJudging: vi.fn().mockResolvedValue(result),
        upsertSessionFn: upsert,
        getNickname: () => 'tester',
      });
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      setGraph(sampleGraph);
      container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));
      container.querySelector<HTMLButtonElement>('[data-testid="session-confirm-confirm"]')!.click();
      return upsert;
    }

    it('Confirmar PUTs partial for PARTIAL', async () => {
      const upsert = await confirmAfterVerdict(sampleJudgeResult, { id: 's', status: 'partial' });
      await vi.waitFor(() =>
        expect(upsert).toHaveBeenCalledWith(
          expect.objectContaining({
            status: 'partial',
            playerNickname: 'tester',
            id: getSession()?.id,
          }),
        ),
      );
    });

    it('Confirmar PUTs approved for PASS', async () => {
      const upsert = await confirmAfterVerdict({ ...sampleJudgeResult, verdict: 'PASS', score: 90 }, { id: 's2', status: 'approved' });
      await vi.waitFor(() =>
        expect(upsert).toHaveBeenCalledWith(
          expect.objectContaining({ status: 'approved', playerNickname: 'tester' }),
        ),
      );
    });

    it('shows error and stays on result when Confirmar PUT fails', async () => {
      const { SessionsApiError } = await import('../sessions/sessions-api');
      const upsertSessionFn = vi
        .fn()
        .mockRejectedValue(new SessionsApiError('save failed', 500));

      mountPhaseNavigation(container, {
        submitForJudging: vi.fn().mockResolvedValue(sampleJudgeResult),
        upsertSessionFn,
        getNickname: () => 'tester',
      });

      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();

      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      setGraph(sampleGraph);
      container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));

      container.querySelector<HTMLButtonElement>('[data-testid="session-confirm-confirm"]')!.click();
      await vi.waitFor(() =>
        expect(container.querySelector('[data-testid="session-confirm-error"]')?.textContent).toBe(
          'Falha ao salvar sessão.',
        ),
      );
      expect(getSession()?.phase).toBe('result');
    });

    it('result screen keeps an Início button next to the timer, outside the result panel', async () => {
      const onExitToLibrary = vi.fn();
      const upsertSessionFn = vi.fn().mockResolvedValue({ id: 'x', status: 'partial' });
      mountPhaseNavigation(container, {
        mode: 'interview',
        submitForJudging: vi.fn().mockResolvedValue(sampleJudgeResult),
        upsertSessionFn,
        getNickname: () => 'tester',
        onExitToLibrary,
      });

      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();

      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      const timer = container.querySelector<HTMLElement>('[data-testid="interview-timer"]')!;
      expect(timer.closest('[data-testid="session-header-timer"]')).not.toBeNull();

      setGraph(sampleGraph);
      container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));

      const bar = container.querySelector<HTMLElement>('[data-testid="result-bar"]')!;
      const back = container.querySelector<HTMLButtonElement>('[data-testid="phase-back"]')!;
      expect(back.hidden).toBe(false);
      expect(bar.contains(back)).toBe(true);
      expect(bar.contains(timer)).toBe(true);
      expect(container.querySelector('[data-testid="result-panel-host"]')!.contains(timer)).toBe(false);

      back.click();
      await vi.waitFor(() => expect(onExitToLibrary).toHaveBeenCalledTimes(1));
      expect(upsertSessionFn).toHaveBeenCalledWith(expect.objectContaining({ status: 'partial' }));
    });

    it('Voltar leaves the result screen even when saving fails', async () => {
      const { SessionsApiError } = await import('../sessions/sessions-api');
      const upsertSessionFn = vi
        .fn()
        .mockRejectedValue(new SessionsApiError('Authentication required', 401));

      mountPhaseNavigation(container, {
        submitForJudging: vi.fn().mockResolvedValue(sampleJudgeResult),
        upsertSessionFn,
        getNickname: () => 'tester',
      });

      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();

      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      setGraph(sampleGraph);
      container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));

      container.querySelector<HTMLButtonElement>('[data-testid="result-nav-canvas"]')!.click();
      await vi.waitFor(() => expect(getSession()?.phase).toBe('canvas'));
      expect(container.querySelector('[data-testid="session-confirm-modal"]')).toBeNull();
    });

    it('guest Confirmar saves locally and closes the modal when the API answers 401', async () => {
      const { upsertSession, resetSessionsRemoteAvailabilityForTests } = await import(
        '../sessions/sessions-api'
      );
      resetSessionsRemoteAvailabilityForTests();
      const fetchFn = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: 'Authentication required' }), { status: 401 }),
      );
      const storage = window.localStorage;
      storage.removeItem('sdq-sessions');

      mountPhaseNavigation(container, {
        submitForJudging: vi.fn().mockResolvedValue(sampleJudgeResult),
        upsertSessionFn: (input) => upsertSession(input, { fetchFn, baseUrl: '' }),
        getNickname: () => 'player_4821',
      });

      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();

      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      setGraph(sampleGraph);
      container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));

      container.querySelector<HTMLButtonElement>('[data-testid="session-confirm-confirm"]')!.click();
      await vi.waitFor(() =>
        expect(container.querySelector('[data-testid="session-confirm-modal"]')).toBeNull(),
      );
      expect(storage.getItem('sdq-sessions')).toContain(getSession()!.id);
    });

    it('renders FAIL verdict in result panel for bad golden graph via mocked fetch', async () => {
      const badGoldenResult: JudgeResult = {
        verdict: 'FAIL',
        score: 32,
        summary: 'O design conecta o cliente diretamente ao banco de dados.',
        nextStep: 'Adicione um app server entre o cliente e o banco.',
        strengths: [],
        criticalIssues: [
          {
            title: 'Client talks directly to database',
            explanation: 'There is no application layer to enforce redirect logic.',
            howToImprove: 'Add an app server between client and database.',
            whyItMatters: 'Direct DB access cannot scale or stay secure.',
            severity: 'blocker',
          },
        ],
        improvements: [],
        requirementCoverage: [],
        judgeDebate: {
          rigorous: 'FAIL — missing application tier.',
          pragmatic: 'Not viable for production traffic.',
          consensus: 'FAIL 32/100 — add an application layer.',
        },
        scaleNarrative: '',
      };

      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify(badGoldenResult), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      vi.stubGlobal('fetch', fetchMock);

      try {
        mountPhaseNavigation(container);

        container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();

        container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
        clickAdvanceRequirements(container);
        setGraph(getGoldenGraph('bad'));
        container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
        sendAnywayIfGoalsOpen(container);

        await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));

        expect(fetchMock).toHaveBeenCalledWith(
          '/api/judge',
          expect.objectContaining({ method: 'POST' }),
        );
        expect(getJudgeResult()?.verdict).toBe('FAIL');
        expect(container.querySelector('[data-testid="result-verdict-badge"]')?.textContent).toBe(
          VERDICT_LABELS.FAIL,
        );
        expect(container.querySelector('[data-testid="result-score"]')?.textContent).toContain('32');

        container.querySelector<HTMLButtonElement>('[data-testid="result-tab-critical"]')!.click();
        expect(
          container.querySelector('[data-testid="result-critical-issues"]')?.textContent,
        ).toContain('Client talks directly to database');
      } finally {
        vi.unstubAllGlobals();
        clearCachedJudgePayload();
      }
    });

    it('Ver em Minhas sessões auto-confirms pending upsert, closes modal, opens dashboard', async () => {
      const upsertSessionFn = vi.fn().mockResolvedValue({ id: 's', status: 'partial' });
      const onOpenSessions = vi.fn();

      mountPhaseNavigation(container, {
        submitForJudging: vi.fn().mockResolvedValue(sampleJudgeResult),
        upsertSessionFn,
        getNickname: () => 'tester',
        onOpenSessions,
      });

      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();

      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      setGraph(sampleGraph);
      container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));
      expect(container.querySelector('[data-testid="session-confirm-modal"]')).not.toBeNull();

      container.querySelector<HTMLButtonElement>('[data-testid="result-open-sessions"]')!.click();

      await vi.waitFor(() => expect(onOpenSessions).toHaveBeenCalledWith('partial'));
      expect(upsertSessionFn).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'partial', playerNickname: 'tester' }),
      );
      expect(container.querySelector('[data-testid="session-confirm-modal"]')).toBeNull();
    });

    it('Ver em Minhas sessões without pending confirm opens dashboard only', async () => {
      const upsertSessionFn = vi.fn().mockResolvedValue({ id: 's', status: 'partial' });
      const onOpenSessions = vi.fn();

      mountPhaseNavigation(container, {
        submitForJudging: vi.fn().mockResolvedValue(sampleJudgeResult),
        upsertSessionFn,
        getNickname: () => 'tester',
        onOpenSessions,
      });

      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();

      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      setGraph(sampleGraph);
      container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));

      container.querySelector<HTMLButtonElement>('[data-testid="session-confirm-confirm"]')!.click();
      await vi.waitFor(() =>
        expect(container.querySelector('[data-testid="session-confirm-modal"]')).toBeNull(),
      );
      const upsertCountAfterConfirm = upsertSessionFn.mock.calls.length;

      container.querySelector<HTMLButtonElement>('[data-testid="result-open-sessions"]')!.click();

      await vi.waitFor(() => expect(onOpenSessions).toHaveBeenCalledWith('partial'));
      expect(upsertSessionFn.mock.calls.length).toBe(upsertCountAfterConfirm);
    });

    it('Ver em Minhas sessões upsert failure shows error without stuck modal over dashboard', async () => {
      const { SessionsApiError } = await import('../sessions/sessions-api');
      const upsertSessionFn = vi
        .fn()
        .mockRejectedValue(new SessionsApiError('save failed', 500));
      const onOpenSessions = vi.fn();

      mountPhaseNavigation(container, {
        submitForJudging: vi.fn().mockResolvedValue(sampleJudgeResult),
        upsertSessionFn,
        getNickname: () => 'tester',
        onOpenSessions,
      });

      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();

      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      setGraph(sampleGraph);
      container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));

      container.querySelector<HTMLButtonElement>('[data-testid="result-open-sessions"]')!.click();

      await vi.waitFor(() =>
        expect(container.querySelector('[data-testid="session-confirm-error"]')?.textContent).toBe(
          'Falha ao salvar sessão.',
        ),
      );
      expect(onOpenSessions).not.toHaveBeenCalled();
      // Modal may remain with error, but must not cover an opened dashboard
      expect(container.querySelector('[data-testid="sessions-dashboard"]')).toBeNull();
    });

    it('POST /api/judge includes locale from getLocale()', async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            verdict: 'PASS',
            score: 85,
            summary: 'ok',
            nextStep: 'ok',
            strengths: [],
            criticalIssues: [],
            improvements: [],
            requirementCoverage: [],
            judgeDebate: { rigorous: '', pragmatic: '', consensus: '' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
      vi.stubGlobal('fetch', fetchMock);
      setLocale('en');

      try {
        mountPhaseNavigation(container);
        container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
        container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
        clickAdvanceRequirements(container);
        setGraph(getGoldenGraph('good'));
        container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
        sendAnywayIfGoalsOpen(container);

        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
        const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string) as {
          locale?: string;
        };
        expect(body.locale).toBe('en');
      } finally {
        vi.unstubAllGlobals();
        clearCachedJudgePayload();
      }
    });

    it('emits phase analytics events and abandon on pagehide', async () => {
      const trackFn = vi.fn();
      const nav = mountPhaseNavigation(container, {
        trackFn,
        submitForJudging: vi.fn().mockResolvedValue(sampleJudgeResult),
      });

      expect(trackFn).toHaveBeenCalledWith('problem_start', {
        problemId: 'url-shortener',
        mode: 'study',
      });

      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();

      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      expect(trackFn).toHaveBeenCalledWith('phase_requirements', { problemId: 'url-shortener' });

      clickAdvanceRequirements(container);
      expect(trackFn).toHaveBeenCalledWith('phase_canvas', { problemId: 'url-shortener' });

      window.dispatchEvent(new Event('pagehide'));
      expect(trackFn).toHaveBeenCalledWith('abandon', {
        problemId: 'url-shortener',
        phase: 'canvas',
      });

      nav.destroy();
    });

    it('AD-066: interview mode shows the 45-minute clock, hides hints and mentor, and sends nothing to a ranking', async () => {
      let clock = 1_000_000;
      const fetchSpy = vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });
      vi.stubGlobal('fetch', fetchSpy);
      const passResult: JudgeResult = { ...sampleJudgeResult, verdict: 'PASS', score: 90 };
      mountPhaseNavigation(container, {
        mode: 'interview',
        submitForJudging: vi.fn().mockResolvedValue(passResult),
        upsertSessionFn: vi.fn().mockResolvedValue({ id: 'x', status: 'approved' }),
        getNickname: () => 'tester',
        now: () => clock,
      });
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);

      const timer = container.querySelector<HTMLElement>('[data-testid="interview-timer"]')!;
      expect(timer.hidden).toBe(false);
      expect(timer.textContent).toBe('45:00');
      expect(container.querySelector('[data-testid="mentor-fab"]')).toBeNull();
      expect(container.querySelector('[data-testid="workload-fab"]')).toBeTruthy();
      expect(container.querySelector('[data-testid="chaos-lab-fab"]')).toBeTruthy();
      expect(container.querySelector<HTMLElement>('[data-testid="findings-panel"]')!.hidden).toBe(false);

      clock += 12 * 60_000;
      setGraph(sampleGraph);
      container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!.click();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));
      expect(window.__GAME_STATE__.elapsedMs).toBe(12 * 60_000);
      expect(timer.textContent).toBe('12:00');
      expect(container.querySelector('[data-testid="interviewer-locked"], [data-testid="interviewer-questions"]')).not.toBeNull();
      expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/api/leaderboard'))).toBe(false);
      vi.unstubAllGlobals();
    });

    it('AD-066: when the 45 minutes run out the player is told once and can still submit', async () => {
      let clock = 1_000_000;
      mountPhaseNavigation(container, {
        mode: 'interview',
        submitForJudging: vi.fn().mockResolvedValue(sampleJudgeResult),
        upsertSessionFn: vi.fn().mockResolvedValue({ id: 'x', status: 'partial' }),
        getNickname: () => 'tester',
        now: () => clock,
      });
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      clock += 46 * 60_000;
      setGraph(sampleGraph);
      await vi.waitFor(() => expect(container.querySelector('[data-testid="interview-expired"]')).not.toBeNull(), { timeout: 3000 });
      expect(container.querySelector<HTMLElement>('[data-testid="interview-timer"]')!.dataset.state).toBe('over');
      const submit = container.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')!;
      expect(submit.disabled).toBe(false);
      submit.click();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));
    });

    it('when the 45 minutes run out the notice offers to submit, without forcing it', async () => {
      let clock = 1_000_000;
      const judge = vi.fn().mockResolvedValue(sampleJudgeResult);
      mountPhaseNavigation(container, {
        mode: 'interview',
        submitForJudging: judge,
        upsertSessionFn: vi.fn().mockResolvedValue({ id: 'x', status: 'partial' }),
        getNickname: () => 'tester',
        now: () => clock,
      });
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      clock += 46 * 60_000;
      setGraph(sampleGraph);
      await vi.waitFor(() => expect(container.querySelector('[data-testid="interview-expired-submit"]')).not.toBeNull(), { timeout: 3000 });
      expect(judge).not.toHaveBeenCalled();
      expect(getSession()?.phase).toBe('canvas');
      container.querySelector<HTMLButtonElement>('[data-testid="interview-expired-submit"]')!.click();
      expect(container.querySelector('[data-testid="interview-expired"]')).toBeNull();
      sendAnywayIfGoalsOpen(container);
      await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));
      expect(judge).toHaveBeenCalledTimes(1);
    });

    it('shows topology findings on canvas even when simulation is not running', () => {
      mountPhaseNavigation(container, { mode: 'study' });
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      setGraph({
        ...sampleGraph,
        simulation: {
          running: false,
          speed: 1,
          traffic: 1,
          readRatio: 90,
          rps: 50_000,
          targetAvailability: 99.9,
        },
      });
      const list = container.querySelector('[data-testid="findings-list"]');
      expect(list).toBeTruthy();
      expect(list!.querySelector('[data-testid^="finding-SPOF"], [data-testid^="finding-BOTTLENECK"]')).toBeTruthy();
      expect(list!.textContent).not.toMatch(/SPOF|BOTTLENECK/);
    });

    it('mounts Carga/Mentor/Chaos/Metrics chrome in Practice study canvas', () => {
      mountPhaseNavigation(container, { mode: 'study' });
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      expect(getSession()?.phase).toBe('canvas');
      expect(container.querySelector('[data-testid="workload-fab"]')).toBeTruthy();
      expect(container.querySelector('[data-testid="mentor-fab"]')).toBeTruthy();
      expect(container.querySelector('[data-testid="chaos-lab-fab"]')).toBeTruthy();
      expect(container.querySelector('[data-testid="live-metrics-fab"]')).toBeTruthy();
      expect(container.querySelector('[data-testid="quick-chaos-toolbar"]')).toBeTruthy();
    });

    it('renders Quick Chaos inside the Chaos Lab drawer, not over the canvas', () => {
      mountPhaseNavigation(container, { mode: 'study' });
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      const toolbar = container.querySelector('[data-testid="quick-chaos-toolbar"]')!;
      const drawer = container.querySelector('[data-testid="chaos-lab-panel"]')!;
      expect(drawer.contains(toolbar)).toBe(true);
      expect(
        container.querySelector('[data-testid="session-header"]')!.contains(toolbar),
      ).toBe(false);
    });

    it('processes one component drop after repeated session mount and destroy cycles', () => {
      const canvas = document.createElement('canvas');
      container.append(canvas);
      for (let visit = 0; visit < 5; visit += 1) {
        const nav = mountPhaseNavigation(container, { mode: 'study', canvas });
        nav.destroy();
      }

      mountPhaseNavigation(container, { mode: 'study', canvas });
      const placementHandler = vi.fn();
      canvas.addEventListener(PALETTE_DROP_EVENT, placementHandler);

      canvas.dispatchEvent(createPaletteDropEvent('app_server'));

      expect(placementHandler).toHaveBeenCalledTimes(1);
    });

    it('shows the Lab title in the active locale, not the old "Modo Estudo"', () => {
      setLocale('pt-BR');
      mountPhaseNavigation(container, { mode: 'sandbox', problemId: '__sandbox__' });
      const title = () => container.querySelector('[data-testid="session-title"]')?.textContent;
      expect(title()).toBe('Laboratório');
      setLocale('en');
      expect(title()).toBe('Lab');
      setLocale('pt-BR');
    });

    it('mounts design chrome in sandbox canvas', () => {
      mountPhaseNavigation(container, { mode: 'sandbox', problemId: '__sandbox__' });
      expect(getSession()?.phase).toBe('canvas');
      expect(container.querySelector('[data-testid="workload-fab"]')).toBeTruthy();
      expect(container.querySelector('[data-testid="mentor-fab"]')).toBeTruthy();
      expect(container.querySelector('[data-testid="chaos-lab-fab"]')).toBeTruthy();
      expect(container.querySelector('[data-testid="live-metrics-fab"]')).toBeTruthy();
    });

    it('the glossary has a visible way in: "Glossário · G" in the More actions menu opens it, in PT and EN', () => {
      setLocale('pt-BR');
      mountPhaseNavigation(container, { mode: 'sandbox', problemId: '__sandbox__' });
      const item = container.querySelector<HTMLButtonElement>('[data-testid="canvas-menu-glossary"]')!;
      expect(item.closest('[data-testid="canvas-menu"]')).toBeTruthy();
      expect(item.textContent).toBe('Glossário · G');
      const panel = container.querySelector<HTMLElement>('[data-testid="glossary-panel"]')!;
      expect(panel.hidden).toBe(true);
      item.click();
      expect(panel.hidden).toBe(false);
      setLocale('en');
      expect(item.textContent).toBe('Glossary · G');
      setLocale('pt-BR');
    });

    it('closes other design drawers when Chaos Lab opens in Practice', () => {
      mountPhaseNavigation(container, { mode: 'study' });
      container.querySelector<HTMLButtonElement>('[data-testid="briefing-start"]')!.click();
      container.querySelector<HTMLButtonElement>('[data-testid="estimate-skip"]')?.click();
      clickAdvanceRequirements(container);
      const workloadFab = container.querySelector<HTMLButtonElement>('[data-testid="workload-fab"]')!;
      const chaosFab = container.querySelector<HTMLButtonElement>('[data-testid="chaos-lab-fab"]')!;
      workloadFab.click();
      expect(
        container.querySelector('[data-testid="workload-panel"]')?.classList.contains(
          'sdq-workload--collapsed',
        ),
      ).toBe(false);
      chaosFab.click();
      expect(
        container.querySelector('[data-testid="chaos-lab-panel"]')?.classList.contains(
          'sdq-chaos-lab--collapsed',
        ),
      ).toBe(false);
      expect(
        container.querySelector('[data-testid="workload-panel"]')?.classList.contains(
          'sdq-workload--collapsed',
        ),
      ).toBe(true);
    });
  });
});
