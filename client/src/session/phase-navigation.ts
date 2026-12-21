import type { RunLog, RunState } from '@sdq/shared';
import { playSfx } from '../audio/sfx';
import {
  analyzeTopology,
  applySimulationChange,
  DEFAULT_SIMULATION,
  diagnosisStreak,
  deriveLiveMetrics,
  evaluateCostBudget,
  levelOf,
  BUDGET_REFERENCE_GRAPHS,
  MISSION_FIXTURES,
  summarizeIncident,
  type IncidentState,
  questXpPreview,
  submissionXp,
  type ProgressEvent,
  type ProgressOutcome,
  type SubmissionXp,
  evaluateSimulation,
  withoutGatewayBreaker,
  withoutIdempotency,
  type ArchitectureGraph,
  getChaosEvent,
  getMission,
  getProblem,
  nextMissionAfter,
  localizeProblem,
  missionLoadFacts,
  normalizeGraph,
  requirementChips,
  DEFAULT_TARGET_AVAILABILITY,
  dockMultiplier,
  pickChaosTarget,
  runResilienceProbe,
  SANDBOX_PROBLEM_ID,
  statusHeadroom,
  waitingRoomPass,
  triggeredPitfalls,
  URL_SHORTENER_ID,
  verdictToSessionStatus,
  interviewBand,
} from '@sdq/shared';
import type {
  ArchitectureFinding,
  ChaosEventId,
  DesignSessionRecord,
  DesignSessionStatus,
  DesignSessionUpsertInput,
  SloTargets,
} from '@sdq/shared';
import type { submitForJudging } from '../judge/judge-api';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { getOrCreateNickname } from '../storage/nickname';
import { upsertSession } from '../sessions/sessions-api';
import type { GameMode, GamePhase } from '../test-hook';
import {
  appendResilienceResult,
  clearResilienceReport,
  getGameState,
  setActiveChaos,
  setGuidedStep,
  setLiveMetrics,
} from '../test-hook';
import { mountBriefingPanel } from '../ui/briefing-panel';
import { mountEstimatePanel } from '../ui/estimate-panel';
import { showAppNotice } from '../ui/app-notice';
import { missionPaletteLock, missionRunes, showRuneUnlock } from '../ui/mission-runes';
import { setCanvasInteractive } from '../ui/canvas-interactivity';
import { sessionsErrorMessage } from '../ui/sessions-dashboard';
import { bindGlossaryShortcut, openGlossaryPanel } from '../ui/glossary';
import { mountPalette } from '../ui/palette';
import { mountRequirementsPanel } from '../ui/requirements-panel';
import { mountSuggestionCards } from '../ui/requirement-suggestions';
import { mountResultPanel, type ResultPanel } from '../ui/result-panel';
import {
  mountSessionConfirmModal,
  type SessionConfirmModal,
} from '../ui/session-confirm-modal';
import { mountSubmitPanel } from '../ui/submit-panel';
import { mountTimerPanel } from '../ui/timer-panel';
import { mountSessionHeader } from '../ui/session-header';
import { mountSettingsPanel } from '../ui/settings-panel';
import { mountSimControls } from '../ui/sim-controls';
import { mountProblemDrawer } from '../ui/problem-drawer';
import { mountMissionPanel, type MissionPanel } from '../ui/mission-panel';
import { mountMissionCelebration } from '../ui/mission-celebration';
import { renderResultMission, submissionGoals } from '../ui/result-mission';
import { loadProgressState } from '../storage/progress';
import { mountDiagnosisCheck } from '../diagnosis/diagnosis-check';
import type { DailyDiagnosis } from '../diagnosis/daily-diagnosis';
import { currentGoal, goalStatusText, openGoalTitles } from '../mission/goal-status';
import { createMissionTracker, windowClock, type MissionChange, type MissionClock, type MissionSnapshot, type MissionTracker } from '../mission/mission-tracker';
import { mountFindingsPanel } from '../ui/findings-panel';
import { mountWorkloadPanel } from '../ui/workload-panel';
import { mountMentorPanel } from '../ui/mentor-panel';
import { mountLiveMetricsPanel } from '../ui/live-metrics-panel';
import { mountQuickChaosToolbar } from '../ui/quick-chaos-toolbar';
import { mountChaosLabPanel } from '../ui/chaos-lab-panel';
import { mountBudgetPurse, type BudgetPurse } from '../ui/budget-purse';
import { mountVersionsDrawer } from '../ui/versions-drawer';
import { recordProgressEvent } from '../storage/progress';
import { pushProgress } from '../progress/progress-sync';
import { renderXpBox, showLevelUpNotice } from '../ui/xp-box';
import { createIncidentController, intervalClock, type IncidentClock } from '../incident/incident-controller';
import { mountIncidentBanner, mountIncidentPanel } from '../ui/incident-panel';
import { mountPostmortemForm } from '../ui/postmortem-form';
import { mountComponentPanel } from '../ui/component-panel';
import { mountLoadPopover } from '../ui/load-popover';
import { mountPlanBonusCard } from '../ui/plan-bonus-card';
import { showCombatIntro } from '../ui/combat-intro';
import { createStuckWatch } from '../mission/stuck-offer';
import { forgetTips, hasTip, onTipsChange, rememberTip, rereadTip, tipClosed } from '../ui/teaching-card';
import { flowLayout } from '../blueprint/flow-layout';
import { mountBriefStep } from '../ui/brief-step';
import { mountContractPanel } from '../ui/contract-panel';
import { loadEstimates, saveEstimates } from '../storage/estimates';
import {
  contractCoverage,
  createMissionContract,
  filterMissionSimChange,
  mentorGoals,
  mentorRequirements,
  missionSimulationFix,
  promisedSlo,
  metricsSlo,
} from './mission-contract';
import { bindPaletteButton, createPaletteButton, setPaletteButtonLabel } from '../ui/palette-button';
import { capacityText, mountCanvasLayout, setZoomReadout, type CanvasLayout, type CanvasLeftPanel, type CanvasPanelTab, type CanvasTabId } from '../ui/canvas-layout';
import { bindCanvasShortcuts, mountShortcutsDialog, type CanvasMode } from '../ui/canvas-shortcuts';
import { mountCommandPalette, type CanvasCommand } from '../ui/command-palette';
import { effectivePalette, setPalette, surprisePalette } from '../theme/palette-preference';
import { PALETTE_IDS } from '../theme/palettes';
import { mountCanvasMinimap } from '../ui/canvas-minimap';
import { mountDiagramView } from '../ui/diagram-view';
import { componentUse } from '../ui/component-search';
import { dispatchPalettePlace, PALETTE_DROP_EVENT, resolvePaletteDropTarget, visibleCenterOf } from '../ui/palette';
import { juramentoGuard, lockedRefusal } from '../rogue/rogue-guards';
import { getComponentMeta, getComponentsByCategory, runeShownIn, type ComponentCategory, type ComponentType } from '@sdq/shared';
import { componentDisplayName } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { wireShareButton } from '../share/share-button';
import { mountInterviewerPanel, type InterviewerPanel } from '../interview/interviewer-panel';
import { createDuelButton, createDuelSendButton, openDuelChallenge, openDuelSend, type DuelInvite } from '../duel/duel-actions';
import { cancelVideoExport, createImportButton, createVideoButton, openImportDialog, startVideoExport, type ImportButtonOptions, type VideoButtonOptions } from '../export/studio-actions';
import { bindAbandonTracking, track } from '../analytics/track';
import {
  advancePhase,
  createSession,
  getElapsedMs,
  getGraph,
  getJudgeResult,
  getRequirements,
  getNotes as getSessionNotes,
  getSession,
  goBackPhase,
  hydrateFromDesignSession,
  hydrateFromDraft,
  markSubmitted,
  setGraph,
  setJudgeResult,
  setRequirements,
  subscribeGraphChanges,
  subscribeSessionChanges,
} from './session-store';
import { bindDraftAutosave, type SessionDraft } from './draft';
import { isTouchLayout, MQ } from '../ui/breakpoints';
import { CANVAS_ADD_HERE_EVENT } from '../blueprint/blueprint-canvas';
import { rogueTestState, type RogueController, type RogueStart } from '../rogue/rogue-controller';
import { mountRogueChrome, type RogueChrome, type RogueTimer } from '../rogue/rogue-session';
import type { RogueScreens } from '../ui/rogue-screens';
import type { RogueWaveOptions } from '../ui/rogue-wave';
import { mountVfx } from '../vfx/mount-vfx';
import { publishFx } from '../vfx/fx-bus';
import { fxQualityChoice, isReducedMotion } from '../vfx/motion';
import { mountBoss } from '../boss/mount-boss';
import { mountVictoryScreen, type VictoryScreen } from '../victory/victory-screen';
import { bossOf, victorySpoils, type JudgeResult, type ProgressState } from '@sdq/shared';
import { canRunKeyShortcut, hasModifier } from '../ui/keyboard-guard';

export interface PhaseLayerVisibility {
  briefing: boolean;
  requirements: boolean;
  palette: boolean;
  submit: boolean;
  result: boolean;
  showBack: boolean;
}

export interface MountPhaseNavigationOptions {
  /** Ultimato run to play (mode `rogue`); its drawing replaces the lab's empty canvas. */
  rogue?: RogueController;
  /** Ultimato: start another run (end screen). */
  onRogueRestart?: (start: RogueStart) => void;
  /** Ultimato: the run ended (victory, cash-out, broken). */
  onRogueEnded?: (state: RunState, log: RunLog) => void;
  /** Ultimato: screens between waves (defaults in ui/rogue-screens). */
  rogueScreens?: Partial<RogueScreens>;
  /** Ultimato: timer of the forecast debounce (tests). */
  rogueTimer?: RogueTimer;
  /** Ultimato: wave strip timing (tests). */
  rogueWave?: RogueWaveOptions;
  /** Ultimato: hands the chrome over once mounted (tests drive the live wave clock with it). */
  onRogueChrome?: (chrome: RogueChrome) => void;
  /** Free lab: load a starter design and start an incident drill right away (F4). */
  startIncident?: boolean;
  /** Free lab: today's diagnosis, checked on the player's drawing from a card over the canvas. */
  diagnosis?: DailyDiagnosis;
  /** Game clock for incident drills (tests pass a manual clock). */
  incidentClock?: IncidentClock;
  /** Seed for incident drills (tests); defaults to the time. */
  incidentSeed?: number;
  /** Start another quest (or the same one again) from the verdict screen. */
  onStartProblem?: (problemId: string, mode: GameMode) => void;
  problemId?: string;
  mode?: GameMode;
  canvas?: HTMLElement | null;
  guidedMode?: boolean;
  /** When set, hydrate this persisted session instead of creating a new one (PP-08). */
  designSession?: DesignSessionRecord;
  /** Duelo aceito por link (`/play?duel=<slug>`, AD-178): o desafiante e o slug para enviar a resposta. */
  duel?: DuelInvite;
  /** Local draft to resume at the phase where the player left. */
  draft?: SessionDraft;
  /** Exit session and return to problem library (home). */
  onExitToLibrary?: () => void;
  /** Open sessions dashboard after saving the judged session. */
  onOpenSessions?: (status: DesignSessionStatus) => void;
  storage?: Storage;
  submitForJudging?: typeof submitForJudging;
  retryLastJudging?: typeof import('../judge/judge-api').retryLastJudging;
  upsertSessionFn?: typeof upsertSession;
  getNickname?: () => string;
  /** Injectable analytics emitter (tests). */
  trackFn?: typeof track;
  now?: () => number;
  /** Timer seam for the mission goals debounce and the idle nudge (tests). */
  missionClock?: MissionClock;
  /**
   * Game feel (AD-114): a new practice mission opens straight in the drawing, with planning (sums +
   * requirements) as an optional bonus. The F1 tutorial opens in combat: the naive design already under
   * the horde. Interviews keep the classic order (ask → sums → requirements → drawing).
   */
  quickStart?: boolean;
}

export interface PhaseNavigation {
  root: HTMLElement;
  sync(): void;
  destroy(): void;
}

export function getPhaseLayerVisibility(phase: GamePhase): PhaseLayerVisibility {
  return {
    briefing: phase === 'briefing',
    requirements: phase === 'requirements',
    palette: phase === 'canvas',
    submit: phase === 'canvas',
    result: phase === 'result',
    showBack: true,
  };
}

function injectPhaseNavigationStyles(): void {
  if (document.getElementById('sdq-phase-nav-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'sdq-phase-nav-styles';
  style.textContent = `
    /* phase-back styles live in theme/global.css */
    .sdq-phase-result-bar {
      position: fixed;
      top: max(12px, env(safe-area-inset-top));
      left: 12px;
      z-index: 25;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .sdq-phase-result-bar:empty { display: none; }
    .sdq-phase-result-bar .sdq-phase-back,
    .sdq-phase-result-bar .sdq-timer { position: static; }
    @media (max-width: 768px) {
      .sdq-phase-result-bar:not(:empty) ~ [data-testid="result-panel-host"] .sdq-result {
        top: calc(64px + env(safe-area-inset-top, 0px));
      }
    }
    /* Phone on its side: the result scrolls below the fixed Início button instead of under it. */
    @media (orientation: landscape) and (max-height: 500px) {
      .sdq-phase-result-bar { top: max(8px, env(safe-area-inset-top)); left: max(12px, env(safe-area-inset-left)); }
      .sdq-phase-result-bar:not(:empty) ~ [data-testid="result-panel-host"] .sdq-result {
        top: calc(56px + env(safe-area-inset-top, 0px));
        padding-top: 8px;
      }
    }
    .sdq-interview-expired__actions { margin-top: 8px; }
    .sdq-interview-expired__send {
      min-height: 44px; padding: 0 16px; cursor: pointer; border: 0; border-radius: var(--g-r-ctl);
      background: var(--g-parchment); color: var(--g-ink); font: 700 14px var(--g-font-body);
    }
    .sdq-interview-expired__send:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
  `;
  document.head.append(style);
}

export function mountPhaseNavigation(
  container: HTMLElement,
  options: MountPhaseNavigationOptions = {},
): PhaseNavigation {
  const problemId = options.problemId ?? URL_SHORTENER_ID;
  const mode = options.mode ?? 'study';
  const rogue = mode === 'rogue' ? (options.rogue ?? null) : null;
  const isRogue = rogue !== null;
  /** What the engine sees on this screen: the Ultimato ignores the gateway's own breaker and idempotency, preview and wave alike (AD-139, AD-142). */
  const simulated = (g: ArchitectureGraph): ArchitectureGraph => (isRogue ? withoutIdempotency(withoutGatewayBreaker(g)) : g);
  /** The judge and the saved sessions only know the mission modes; an Ultimato run is never judged. */
  const judgedMode = mode === 'rogue' ? 'sandbox' : mode;
  if (mode === 'rogue' && !options.rogue) throw new Error('Ultimato needs a run controller');
  const isSandbox = mode === 'sandbox' || mode === 'rogue' || problemId === SANDBOX_PROBLEM_ID;
  const guidedMode = options.guidedMode ?? false;
  forgetTips();
  const problem = getProblem(isSandbox ? SANDBOX_PROBLEM_ID : problemId);
  if (!problem) {
    throw new Error(`Unknown problem: ${problemId}`);
  }
  /** The Ultimato runs on the Laboratório's problem but no spec judges it: its findings are those with no problem (AD-142). */
  const findingsProblemId = isRogue ? undefined : problem.id;

  injectPhaseNavigationStyles();
  const now = options.now ?? Date.now;
  if (options.draft) {
    hydrateFromDraft(options.draft, { guidedMode }, now);
  } else if (options.designSession) {
    hydrateFromDesignSession(
      options.designSession,
      { guidedMode },
      now,
    );
  } else {
    createSession(
      isSandbox ? SANDBOX_PROBLEM_ID : problemId,
      isRogue ? 'rogue' : isSandbox ? 'sandbox' : mode,
      { guidedMode },
      now,
    );
  }

  const quickMission = !options.draft && !options.designSession && options.quickStart === true && mode === 'study' && !isSandbox ? getMission(problemId) : undefined;
  /** The guided F1 tutorial opens in combat (AD-114): the reference "bad" drawing, already failing under the horde. */
  const combatOpening = Boolean(quickMission && guidedMode && problem.isTutorial);
  if (quickMission) {
    if (combatOpening) {
      const naive = MISSION_FIXTURES[`${quickMission.id}/bad`];
      /* the sheet's fixture is packed in a grid for tests; on screen it follows the request path */
      if (naive) setGraph(flowLayout(structuredClone(naive)));
    }
    while (getSession()?.phase !== 'canvas') advancePhase();
  }

  let latestFindings: ArchitectureFinding[] = [];
  const canvasLayoutRef: { current: CanvasLayout | null } = { current: null };
  let budgetPurse: BudgetPurse | null = null;
  let lastProgress: { result: unknown; outcome: ProgressOutcome; before: ProgressState; submission: SubmissionXp | null; levelUp: boolean } | null = null;
  let victoryPending = false;
  let victory: VictoryScreen | null = null;
  const recordProgress = (event: ProgressEvent): ProgressOutcome | null => {
    try {
      const outcome = recordProgressEvent(event, options.storage);
      pushProgress(outcome.state);
      return outcome;
    } catch {
      return null;
    }
  };

  // Blueprint host survives library ↔ session transitions; always sync so a new
  // challenge never shows the previous problem's drawing.
  const bootBlueprint = (
    window as Window & { __BLUEPRINT__?: import('../blueprint/blueprint-canvas').BlueprintCanvas }
  ).__BLUEPRINT__;
  if (rogue) {
    window.__GAME_STATE__.rogue = rogueTestState(rogue.state());
    const start = rogue.workingGraph();
    setGraph({ ...start, simulation: applySimulationChange(start.simulation ?? DEFAULT_SIMULATION, { running: false, rps: rogue.nextWave().rps, readRatio: rogue.rules.load.readRatio }) });
  }
  /** C4: in a mission the load is always the mission's, from the first frame and after any draft, version or session loads. */
  const lockedMission = !isSandbox && !isRogue ? (getMission(problemId) ?? null) : null;
  if (lockedMission) {
    const fix = missionSimulationFix(getGraph(), lockedMission);
    if (fix) setGraph({ ...getGraph(), simulation: fix });
    if (combatOpening) {
      const sim = getGraph().simulation;
      if (sim) setGraph({ ...getGraph(), simulation: { ...sim, running: true } });
    }
  }
  if (bootBlueprint) {
    bootBlueprint.setGraph(getGraph());
    bootBlueprint.setNotes?.(getSessionNotes());
    bootBlueprint.resetHistory();
  }

  const getNickname = options.getNickname ?? getOrCreateNickname;
  const upsertSessionFn = options.upsertSessionFn ?? upsertSession;
  const emitTrack = options.trackFn ?? track;

  let lastTrackedPhase: GamePhase | null = null;
  let reachedResult = false;

  emitTrack('problem_start', { problemId, mode });

  const unbindAbandon = bindAbandonTracking({
    getProblemId: () => problemId,
    getPhase: () => getSession()?.phase ?? lastTrackedPhase,
    hasReachedResult: () => reachedResult,
    trackFn: emitTrack,
  });

  const shell = document.createElement('div');
  shell.className = 'sdq-phase-shell';
  shell.setAttribute('data-testid', 'phase-shell');
  container.append(shell);

  const draftAutosave = bindDraftAutosave({
    getSession,
    subscribe: subscribeSessionChanges,
    isActive: () => shell.isConnected,
    storage: options.storage,
    now,
  });

  const backButton = document.createElement('button');
  backButton.type = 'button';
  backButton.className = 'sdq-phase-back';
  backButton.setAttribute('data-testid', 'phase-back');
  backButton.textContent = t('phase.home');
  shell.append(backButton);

  const resultBar = document.createElement('div');
  resultBar.className = 'sdq-phase-result-bar';
  resultBar.setAttribute('data-testid', 'result-bar');
  shell.append(resultBar);

  const resultHost = document.createElement('div');
  resultHost.setAttribute('data-testid', 'result-panel-host');
  shell.append(resultHost);

  let resultPanel: ResultPanel | null = null;
  let confirmModal: SessionConfirmModal | null = null;

  const destroyConfirmModal = (): void => {
    confirmModal?.destroy();
    confirmModal = null;
  };

  const persistDesignSession = async (status: DesignSessionStatus): Promise<boolean> => {
    const session = getSession();
    if (!session) {
      return false;
    }
    const input: DesignSessionUpsertInput = {
      id: session.id,
      problemId: session.problemId,
      playerNickname: getNickname(),
      status,
      graph: getGraph(),
      requirements: getRequirements(),
      judgeResult: getJudgeResult(),
      mode: session.mode === 'rogue' ? 'sandbox' : session.mode,
    };
    try {
      await upsertSessionFn(input);
      confirmModal?.setError(null);
      return true;
    } catch (err) {
      confirmModal?.setError(sessionsErrorMessage(err, 'sessions.saveFailed'));
      return false;
    }
  };

  const handleResultBack = async (): Promise<void> => {
    await persistDesignSession('in_progress');
    destroyConfirmModal();
    goBackPhase();
    sync();
  };

  const handleResultConfirm = async (): Promise<void> => {
    const judgeResult = getJudgeResult();
    if (!judgeResult) {
      return;
    }
    const status = verdictToSessionStatus(judgeResult.verdict);
    const ok = await persistDesignSession(status);
    if (!ok) {
      return;
    }
    destroyConfirmModal();
    resultPanel?.setSaved(true);
  };

  const handleOpenSessions = async (): Promise<void> => {
    const judgeResult = getJudgeResult();
    if (!judgeResult) {
      return;
    }
    const status = verdictToSessionStatus(judgeResult.verdict);
    // Pending confirm → same upsert as Confirmar, then open; already confirmed → open only
    if (confirmModal) {
      const ok = await persistDesignSession(status);
      if (!ok) {
        return;
      }
      destroyConfirmModal();
    }
    options.onOpenSessions?.(status);
  };

  const briefingPanel = mountBriefingPanel(shell, {
    xpPreview: (p) => (isSandbox ? null : questXpPreview(p)),
    onStart: () => {
      advancePhase();
      sync();
    },
  });

  const mission = isSandbox ? undefined : getMission(problemId);
  const hasEstimate = Boolean(mission && mission.estimate.length > 0);
  const phaseAtMount = getSession()?.phase ?? 'briefing';
  let estimateDone = !hasEstimate || (phaseAtMount !== 'briefing' && phaseAtMount !== 'estimate');
  const renderBriefing = (): void => {
    briefingPanel.render(localizeProblem(problem, getLocale()), { hideScale: !estimateDone });
  };
  renderBriefing();
  const estimatePanel =
    mission && hasEstimate
      ? mountEstimatePanel(shell, {
          guided: guidedMode,
          onDone: ({ skipped, allOk, values }) => {
            if (!skipped && allOk) recordProgress({ kind: 'estimate', problemId, at: new Date(now()).toISOString() });
            saveEstimates(problemId, values, options.storage);
            estimateDone = true;
            renderBriefing();
            advancePhase();
            sync();
          },
        })
      : null;
  const renderEstimate = (): void => {
    if (estimatePanel && mission) estimatePanel.render(mission);
  };
  renderEstimate();
  if (estimatePanel) estimatePanel.root.hidden = true;

  const requirementsPanel = mountRequirementsPanel(
    shell,
    {
      onAdvance: (requirements) => {
        setRequirements(requirements);
        advancePhase();
        sync();
      },
      onChange: (requirements) => {
        setRequirements(requirements);
        contract?.schedule();
      },
    },
    getRequirements(),
  );

  const requirementsCard = requirementsPanel.root.querySelector<HTMLElement>('.sdq-requirements__card');
  if (requirementsCard) {
    mountSuggestionCards(requirementsCard, {
      problemId,
      ...(mission ? { suggestions: requirementChips(problem, mission, getLocale()) } : {}),
      onAdd: (text, kind) => {
        requirementsPanel.addRequirement(kind, text);
      },
    });
  }

  const briefStep = isSandbox
    ? null
    : mountBriefStep(shell, {
        parts: [
          { phase: 'briefing', root: briefingPanel.root },
          ...(estimatePanel ? [{ phase: 'estimate' as const, root: estimatePanel.root }] : []),
          { phase: 'requirements', root: requirementsPanel.root },
        ],
        onGoto: (target) => {
          while (getSession()?.phase !== target && getSession()?.phase !== 'briefing') goBackPhase();
          sync();
        },
        onSkip: () => {
          setRequirements(requirementsPanel.getRequirements());
          estimateDone = true;
          renderBriefing();
          while (getSession()?.phase !== 'canvas') advancePhase();
          sync();
        },
      });

  const missionSuggestions = (): ComponentType[] => {
    if (isSandbox) return [];
    const rubric = problem.rubric;
    const named = [...getComponentsByCategory(2).values()]
      .flat()
      .map((m) => m.type)
      .filter((type) => {
        const slug = type.replace(/_/g, '-');
        return problem.id === slug || problem.tags.includes(slug);
      });
    const fromRubric = [
      ...named,
      ...rubric.expectedComponents.flatMap((entry) => entry.split('|')),
      ...(rubric.antiPatterns ?? []).flatMap((a) => a.requiredAnyOf ?? []),
    ];
    return [...new Set(fromRubric)] as ComponentType[];
  };
  const schoolsInUse = (): ((category: ComponentCategory) => boolean) => {
    const used = new Set<ComponentCategory>();
    for (const node of getGraph().nodes) {
      try {
        used.add(getComponentMeta(node.type).category);
      } catch {
        /* unknown type from an old draft */
      }
    }
    if (used.size === 0) used.add('client');
    return (category) => used.has(category);
  };
  /** Enter in the Grimório adds next to the selected node (CANVAS-V2 §1.1), else mid-canvas. */
  const placeNearSelection = (): { clientX: number; clientY: number } | null => {
    const id = blueprint?.getSelectedNodeId?.();
    if (!id) return null;
    const card = document.querySelector<HTMLElement>(`.sdq-node[data-node-id="${CSS.escape(id)}"]`);
    if (!card) return null;
    const r = card.getBoundingClientRect();
    return { clientX: r.right + 140, clientY: r.top + r.height / 2 };
  };
  /* AD-165: Laboratório-only runes (Game Server) stay out of missions, the Interview and the Ultimato */
  const showsRune = (type: ComponentType): boolean => runeShownIn(type, { sandbox: mode !== 'rogue' && (mode === 'sandbox' || problemId === SANDBOX_PROBLEM_ID) });
  const runeLock = mission ? missionRunes(mission.id, loadProgressState(options.storage)) : null;
  const palette = mountPalette(shell, {
    tier: 2,
    hidden: (type) => !showsRune(type),
    dropTarget: options.canvas ?? undefined,
    onTapPlace: () => palette.close(),
    suggested: guidedMode ? [] : missionSuggestions(),
    openSchools: guidedMode ? 'all' : schoolsInUse(),
    placeNear: placeNearSelection,
    ...(rogue
      ? {
          lock: {
            isLocked: (type: ComponentType) => rogue.isLocked(type),
            isNew: (type: ComponentType) => !rogue.rules.startUnlocked.includes(type),
            onRefused: (type: ComponentType) => showRogueNotice(lockedRefusal(type), 'rogue-locked-refused'),
            footerKey: 'rogue.palette.hint',
          },
        }
      : runeLock
        ? { lock: missionPaletteLock(runeLock, (type) => showRogueNotice(runeLock.refusal(type), 'rune-locked-refused')) }
        : {}),
  });
  /* Ultimato (RG-02, RG-05): no locked type reaches the canvas by any path; the Juramento guards deletes. */
  const showRogueNotice = (message: string, testId: string): void => {
    shell.querySelector(`[data-testid="${testId}"]`)?.remove();
    showAppNotice(shell, message, { testId, closeLabel: t('notice.close'), autoHide: true }).classList.add('sdq-app-notice--canvas');
  };
  const onLockedDrop = (event: Event): void => {
    const type = (event as CustomEvent<{ type?: ComponentType }>).detail?.type;
    if (!type) return;
    if (rogue?.isLocked(type)) {
      event.stopImmediatePropagation();
      showRogueNotice(lockedRefusal(type), 'rogue-locked-refused');
    } else if (runeLock?.isLocked(type)) {
      event.stopImmediatePropagation();
      showRogueNotice(runeLock.refusal(type), 'rune-locked-refused');
    }
  };
  if (rogue || runeLock) document.addEventListener(PALETTE_DROP_EVENT, onLockedDrop, true);
  const unsubscribeRogueLocks = rogue?.subscribe(() => palette.refreshLocks()) ?? null;

  const sessionTitle = (): string => {
    if (!rogue) return localizeProblem(problem, getLocale()).title;
    const run = rogue.state();
    return run.mode === 'daily' ? t('rogue.title.daily') : tReplace('rogue.title.free', { seed: run.seed });
  };
  const sessionHeader = mountSessionHeader(shell, sessionTitle());
  const refreshSessionTitle = (): void => {
    if (!shell.isConnected) {
      window.removeEventListener(LOCALE_CHANGE_EVENT, refreshSessionTitle);
      return;
    }
    sessionHeader.setTitle(sessionTitle());
  };
  window.addEventListener(LOCALE_CHANGE_EVENT, refreshSessionTitle);

  const shareBtn = document.createElement('button');
  shareBtn.type = 'button';
  shareBtn.className = 'sdq-settings-btn--in-header sdq-phase-share';
  shareBtn.setAttribute('data-testid', 'share-design');
  shareBtn.textContent = t('share.cta');
  wireShareButton(shareBtn, {
    host: shell,
    problemId,
    getGraph,
    getNotes: () => {
      const notes = getSessionNotes();
      return notes.length > 0 ? notes : undefined;
    },
  });
  const settingsHost = document.createElement('div');
  const settingsPanel = mountSettingsPanel(shell, {
    anchor: settingsHost,
    storage: options.storage,
  });
  settingsPanel.setVisible(false);

  const placeBackButton = (phase: GamePhase): void => {
    const inHeader = phase === 'canvas';
    backButton.classList.toggle('sdq-phase-back--in-header', inHeader);
    if (inHeader) {
      sessionHeader.leadingSlot.append(backButton);
    } else if (phase === 'result') {
      resultBar.prepend(backButton);
    } else if (backButton.parentElement !== shell) {
      shell.append(backButton);
    }
  };

  const placeTimer = (phase: GamePhase): void => {
    const root = timerPanel.root;
    root.classList.toggle('sdq-timer--docked', phase === 'canvas' || phase === 'result');
    if (phase === 'canvas') {
      sessionHeader.timerSlot.append(root);
    } else if (phase === 'result') {
      resultBar.append(root);
    } else if (root.parentElement !== shell) {
      shell.append(root);
    }
  };

  const blueprint = (
    window as Window & { __BLUEPRINT__?: import('../blueprint/blueprint-canvas').BlueprintCanvas }
  ).__BLUEPRINT__;
  if (rogue) blueprint?.setDeleteGuard?.(juramentoGuard(rogue, getGraph, emitTrack));
  blueprint?.setUltimatumOptionsInert?.(isRogue);

  const simControlsRef: { current: ReturnType<typeof mountSimControls> | null } = { current: null };

  const findingsPanel = mountFindingsPanel(shell, {
    onShow: (nodeId) => {
      const bp = (window as Window & { __BLUEPRINT__?: import('../blueprint/blueprint-canvas').BlueprintCanvas }).__BLUEPRINT__;
      bp?.selectNode?.(nodeId, { center: true });
    },
    typeOf: (nodeId) => getGraph().nodes.find((n) => n.id === nodeId)?.type,
  });
  findingsPanel.setShowEmpty(true);
  let workloadPanel: ReturnType<typeof mountWorkloadPanel> | null = null;
  let mentorPanel: ReturnType<typeof mountMentorPanel> | null = null;
  let liveMetricsPanel: ReturnType<typeof mountLiveMetricsPanel> | null = null;
  let chaosLabPanel: ReturnType<typeof mountChaosLabPanel> | null = null;
  let quickChaos: ReturnType<typeof mountQuickChaosToolbar> | null = null;

  /** The Ultimato's curses are its chaos: no Desastre, Incidente or Mentor there (design §11.1). */
  const chaosEnabled = !isRogue;
  /** Interview mode (AD-066): no hints and no mentor while the clock runs; the rest of the canvas is the same. */
  const isInterview = mode === 'interview';

  /** F1: incidents and probes hold the player to the NFRs they chose, not to the problem's suggestions. */
  const resolveSloTargets = (): SloTargets => {
    const fallback = getGraph().simulation?.targetAvailability ?? DEFAULT_TARGET_AVAILABILITY;
    const mobile = getGraph().nodes.some((n) => n.type === 'client_mobile');
    return isSandbox ? { availabilityTarget: fallback } : promisedSlo(getRequirements().nonFunctional, fallback, { mobile });
  };

  const refreshChaosChrome = (): void => {
    const g = getGraph();
    const state = getGameState();
    const empty = g.nodes.length === 0;
    quickChaos?.sync({
      activeEvent: state.activeChaosEvent,
      disabled: empty,
    });
    chaosLabPanel?.sync({
      report: state.resilienceReport,
      activeEvent: state.activeChaosEvent,
      disabled: empty,
    });
    renderChaosTarget();
  };

  /** Desastre mode (CANVAS-V2 §1.5): clicking a card aims the targeted failures at it. */
  let disasterTarget: string | null = null;
  const chaosTarget = document.createElement('div');
  chaosTarget.className = 'sdq-chaos-target';
  chaosTarget.setAttribute('data-testid', 'chaos-target');
  chaosTarget.setAttribute('role', 'status');
  const renderChaosTarget = (): void => {
    const g = simulated(getGraph());
    const state = getGameState();
    const id =
      state.chaosTargetNodeId ??
      (g.nodes.length > 0 ? pickChaosTarget(g, disasterTarget ?? undefined, evaluateSimulation(g, null).nodes) : null);
    const node = id ? g.nodes.find((n) => n.id === id) : undefined;
    chaosTarget.hidden = !node;
    if (!node) return;
    const label = document.createElement('span');
    label.textContent = t('chaos.targetLabel');
    const name = document.createElement('b');
    name.textContent = node.label;
    const hint = document.createElement('small');
    hint.textContent = t('chaos.targetHint');
    chaosTarget.replaceChildren(label, name, hint);
  };
  const setDisasterTarget = (nodeId: string): void => {
    disasterTarget = nodeId;
    const active = getGameState().activeChaosEvent;
    if (active && getChaosEvent(active)?.scope === 'targeted' && !(incident?.isActive() ?? false)) applyChaosEvent(active);
    else renderChaosTarget();
  };

  const refreshLiveMetrics = (): void => {
    const g = simulated(getGraph());
    const state = getGameState();
    const chaos =
      state.activeChaosEvent != null
        ? { eventId: state.activeChaosEvent, targetNodeId: state.chaosTargetNodeId ?? undefined }
        : null;
    const evaluation = evaluateSimulation(g, chaos);
    const metrics = deriveLiveMetrics(g, evaluation, metricsSlo(mission, resolveSloTargets(), { mobile: g.nodes.some((n) => n.type === 'client_mobile') }));
    setLiveMetrics(metrics);
    liveMetricsPanel?.sync(metrics);
  };

  const refreshFindings = (): void => {
    const g = simulated(getGraph());
    // Always evaluate topology (structural + pressure) so the Lab mentor works without Start.
    latestFindings = analyzeTopology(g, undefined, { problemId: findingsProblemId });
    findingsPanel.sync(latestFindings);
    const layout = canvasLayoutRef.current;
    if (layout) {
      layout.setBadge('findings', latestFindings.length);
      const headroom = g.nodes.length > 0 && g.edges.length > 0 ? statusHeadroom(g, mission) : null;
      const budgetReport = problem.costBudget && !isSandbox ? evaluateCostBudget(problem, g, getLocale()) : null;
      const missionRps = mission
        ? mission.workload.totalRps
        : budgetReport
          ? budgetReport.workload.readRps + budgetReport.workload.writeRps
          : null;
      const missionOk = mission ? (headroom ? headroom.factor >= 1 : null) : (budgetReport?.capacityOk ?? null);
      layout.setCapacity(
        headroom
          ? {
              maxRps: headroom.maxRps,
              currentRps: headroom.currentRps,
              bottleneck: headroom.bottleneckLabel ?? (headroom.bottleneckId ? componentDisplayName(headroom.bottleneckId) : null),
              ceiling: headroom.bottleneckId === null,
              missionRps,
              missionOk,
              waitingRoom: waitingRoomPass(headroom),
              running: g.simulation?.running === true,
            }
          : { maxRps: null, currentRps: 0, bottleneck: null },
      );
      if (problem.costBudget && !isSandbox) {
        layout.setCost(null);
        budgetPurse?.update(budgetReport, getLocale());
      } else {
        layout.setCost(g.nodes.length > 0 && !isRogue ? evaluateSimulation(g, null).monthlyCostUsd : null);
      }
    }
    refreshLiveMetrics();
    refreshChaosChrome();
  };

  const closeOverlaysExcept = (keep: 'workload' | 'mentor' | 'metrics' | 'chaos' | null): void => {
    if (keep !== 'workload') workloadPanel?.close();
    if (keep !== 'mentor') mentorPanel?.close();
    if (keep !== 'metrics') liveMetricsPanel?.close();
    if (keep !== 'chaos') chaosLabPanel?.close();
  };

  const applyChaosEvent = (eventId: ChaosEventId): void => {
    const g = simulated(getGraph());
    if (g.nodes.length === 0) return;
    const def = getChaosEvent(eventId);
    const baseline = evaluateSimulation(g, null);
    const target =
      def?.scope === 'targeted'
        ? pickChaosTarget(g, disasterTarget ?? getGameState().chaosTargetNodeId ?? undefined, baseline.nodes)
        : null;
    setActiveChaos(eventId, target);
    const probe = runResilienceProbe(g, eventId, target, resolveSloTargets());
    if (probe) {
      appendResilienceResult(probe);
      if (probe.verdict === 'SURVIVED') {
        recordProgress({ kind: 'resilience', eventId, verdict: probe.verdict, at: new Date(now()).toISOString() });
      }
    }
    blueprint?.refreshPressures();
    refreshFindings();
  };

  const clearActiveChaos = (): void => {
    setActiveChaos(null);
    blueprint?.refreshPressures();
    refreshFindings();
  };

  const applySimPartial = (change: Partial<import('@sdq/shared').SimulationSettings>): void => {
    const partial = lockedMission ? filterMissionSimChange(change) : change;
    const starting = partial.running === true && !(getGraph().simulation?.running ?? false);
    if (blueprint) {
      blueprint.updateSimulation(partial);
    } else {
      const g = getGraph();
      setGraph({
        ...g,
        simulation: applySimulationChange(g.simulation ?? DEFAULT_SIMULATION, partial),
      });
    }
    simControlsRef.current?.sync(getGraph().simulation ?? DEFAULT_SIMULATION);
    workloadPanel?.sync(getGraph().simulation ?? DEFAULT_SIMULATION);
    refreshFindings();
    if (starting) compactForSimulation();
  };
  /** 1101–1279 simulating: the Grimório folds and the drawing is refitted (CANVAS-V2 §2, §4). */
  const compactForSimulation = (): void => {
    const layout = canvasLayoutRef.current;
    const w = typeof window !== 'undefined' ? window.innerWidth : 0;
    if (!layout || w < 1101 || w > 1279 || layout.getLeftPanel() !== 'grimoire') return;
    layout.setLeftPanel(null);
    blueprint?.fitToView();
  };

  const simControlsHost = document.createElement('div');
  const simControls = mountSimControls(simControlsHost, {
    getSettings: () => getGraph().simulation ?? { ...DEFAULT_SIMULATION },
    onChange: applySimPartial,
    isLoadLocked: () => lockedMission !== null,
  });
  simControlsRef.current = simControls;

  let submittedOnce = Boolean(getJudgeResult());
  /* AD-191: "Pedir uma dica ao Mentor" ao lado da meta; a oferta quando empaca nunca chama a IA sozinha */
  let mentorOffer: string | null = null;
  let mentorOffers = 0;
  const stuck = createStuckWatch();
  const stuckClock = options.missionClock ?? windowClock;
  let stuckHandle: unknown = null;
  const publishMentorOffer = (): void => {
    const state = getGameState().mission;
    if (!state || !mission || state.id !== mission.id) return;
    state.mentorOffer = mentorOffer;
    state.mentorOffers = mentorOffers;
  };
  const offerMentor = (stepId: string | null): void => {
    if (!stepId || mentorPanel == null) return;
    mentorOffer = stepId;
    mentorOffers += 1;
    publishMentorOffer();
    if (lastMissionSnap) missionPanel?.render(lastMissionSnap);
  };
  const armStuck = (): void => {
    if (stuckHandle != null) stuckClock.clearTimeout(stuckHandle);
    stuckHandle = null;
    const due = stuck.dueAt();
    if (due == null || mentorPanel == null) return;
    stuckHandle = stuckClock.setTimeout(() => {
      stuckHandle = null;
      if (!shell.isConnected) return;
      offerMentor(stuck.tick(now()));
      armStuck();
    }, Math.max(1000, due - now()));
  };
  const watchStuck = (snap: MissionSnapshot): void => {
    if (mentorPanel == null) return;
    const stepId = snap.evaluation.currentStepId;
    if (mentorOffer && mentorOffer !== stepId) mentorOffer = null;
    const held = snap.evaluation.gauges.find((g) => g.metric === 'capacityFactor')?.value ?? null;
    const before = stuck.dueAt();
    offerMentor(stuck.observe({ stepId, held, now: now() }));
    publishMentorOffer();
    if (stuck.dueAt() !== before || stuckHandle == null) armStuck();
  };
  const askMentorHint = (): void => {
    if (!mentorPanel) return;
    if (mentorOffer) {
      mentorOffer = null;
      publishMentorOffer();
    }
    canvasLayoutRef.current?.revealTab('mentor');
    mentorPanel.askHint();
  };
  const missionPanel: MissionPanel | null = mission
    ? mountMissionPanel({
        mission,
        hasSubmitted: () => submittedOnce,
        interview: isInterview,
        autoHintLevel: guidedMode && problem.isTutorial ? 3 : 0,
        tutorial: Boolean(guidedMode && problem.isTutorial),
        clock: options.missionClock,
        isVisible: () => getSession()?.phase === 'canvas' && (problemDrawer?.isOpen() ?? false) && problemDrawer?.selectedTab() === 'goals',
        onHint: (_stepId, level) => {
          recordProgress({ kind: 'hint', problemId, level, at: new Date(now()).toISOString() });
        },
        onShowOnCanvas: (focus, snap) => showMissionFocus(focus, snap),
        tips: { has: hasTip, reread: () => void rereadTip() },
        ...(!isRogue && !isInterview
          ? {
              mentor: {
                ask: () => askMentorHint(),
                offered: () => mentorOffer,
                dismiss: () => {
                  mentorOffer = null;
                  publishMentorOffer();
                  if (lastMissionSnap) missionPanel?.render(lastMissionSnap);
                },
              },
            }
          : {}),
      })
    : null;
  const unsubscribeTips = missionPanel ? onTipsChange(() => lastMissionSnap && missionPanel.render(lastMissionSnap)) : () => undefined;
  const contract = !isSandbox && !isRogue
    ? createMissionContract({ problem, mission: mission ?? null, getGraph, getRequirements, getLocale, clock: options.missionClock, isActive: () => shell.isConnected && getSession() !== null })
    : null;
  const contractPanel = contract ? mountContractPanel() : null;
  const goalsHost = document.createElement('div');
  /* AD-114: planning is a bonus, so in practice the goals come first and the contract sits under the plan card. */
  const planCard =
    mission && !isInterview
      ? mountPlanBonusCard({
          onPlan: () => {
            const target = hasEstimate ? 'estimate' : 'requirements';
            while (getSession()?.phase !== target && getSession()?.phase !== 'briefing') goBackPhase();
            sync();
          },
          hasPlan: () => {
            const r = getRequirements();
            return r.functional.length + r.nonFunctional.length > 0;
          },
        })
      : null;
  if (planCard) {
    if (missionPanel) goalsHost.append(missionPanel.root);
    goalsHost.append(planCard.root);
    if (contractPanel) goalsHost.append(contractPanel.root);
  } else {
    if (contractPanel) goalsHost.append(contractPanel.root);
    if (missionPanel) goalsHost.append(missionPanel.root);
  }
  const flashFocus = (el: Element | null | undefined): void => {
    if (!el) return;
    for (const old of document.querySelectorAll('[data-mission-focus]')) old.removeAttribute('data-mission-focus');
    el.setAttribute('data-mission-focus', 'true');
    window.setTimeout(() => el.removeAttribute('data-mission-focus'), 2500);
  };
  const openGrimoire = (): void => {
    if (isPhoneLayout()) {
      problemDrawer?.close();
      palette.open();
    } else canvasLayoutRef.current?.setLeftPanel('grimoire');
  };
  const showMissionFocus = (focus: NonNullable<import('@sdq/shared').Hint['focus']>, snap: MissionSnapshot): void => {
    const state = getGameState().mission;
    const byType = focus.type ? getGraph().nodes.find((n) => n.type === focus.type) : undefined;
    const nodeId = focus.nodeFrom === 'bottleneck' ? snap.bottleneck.id : byType?.id ?? null;
    if (nodeId && getGraph().nodes.some((n) => n.id === nodeId)) {
      if (state) state.focus = `node:${nodeId}`;
      if (isPhoneLayout()) problemDrawer?.close();
      blueprint?.selectNode?.(nodeId, { center: true });
      flashFocus([...document.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]')].find((el) => el.dataset.nodeId === nodeId));
      return;
    }
    openGrimoire();
    if (focus.type) {
      const tile = palette.root.querySelector<HTMLElement>(`[data-component-type="${focus.type}"]`);
      const list = tile?.closest('ul');
      if (list?.hidden) palette.root.querySelector<HTMLButtonElement>(`[aria-controls="${list.id}"]`)?.click();
      tile?.scrollIntoView?.({ block: 'nearest' });
      flashFocus(tile);
      if (state) state.focus = `type:${focus.type}`;
    } else if (focus.school) {
      const toggle = palette.root.querySelector<HTMLButtonElement>(`[data-testid="palette-school-${focus.school}"]`);
      if (toggle?.getAttribute('aria-expanded') === 'false') toggle.click();
      toggle?.scrollIntoView?.({ block: 'nearest' });
      flashFocus(toggle);
      if (state) state.focus = `school:${focus.school}`;
    }
  };
  const celebration = mission
    ? mountMissionCelebration(shell, {
        clock: options.missionClock,
        getSubmitButton: () => shell.querySelector<HTMLElement>('[data-testid="submit-button"]'),
      })
    : null;
  /* F1 tutorial (MISSOES-V2 F1 · Tutorial, M-15): the goals are the tutorial; the spotlight follows the current goal. */
  const tutorial = Boolean(mission && guidedMode && problem.isTutorial);
  let tutorialOpened = false;
  let tutorialTarget: Element | null = null;
  let lastMissionSnap: MissionSnapshot | null = null;
  const clearTutorialTarget = (): void => {
    tutorialTarget?.removeAttribute('data-tutorial-target');
    tutorialTarget = null;
  };
  const pointTutorial = (): void => {
    clearTutorialTarget();
    const snap = lastMissionSnap;
    if (!mission || !snap) return;
    const step = mission.steps.find((s) => s.id === snap.evaluation.currentStepId);
    const focus = step?.hints.map((h) => h.focus).find(Boolean);
    if (!focus) return;
    const byType = focus.type ? getGraph().nodes.find((n) => n.type === focus.type) : undefined;
    const nodeId = focus.nodeFrom === 'bottleneck' ? snap.bottleneck.id : byType?.id ?? null;
    let target: Element | null | undefined = null;
    if (nodeId) target = [...document.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]')].find((el) => el.dataset.nodeId === nodeId);
    else if (focus.type) target = palette.root.querySelector(`[data-component-type="${focus.type}"]`);
    else if (focus.school) target = palette.root.querySelector(`[data-testid="palette-school-${focus.school}"]`);
    if (!target) return;
    target.setAttribute('data-tutorial-target', 'true');
    tutorialTarget = target;
  };
  let refreshInspectorEmpty: () => void = () => undefined;
  let combatIntroShown = false;
  let combatIntro: HTMLElement | null = null;
  let combatIntroStep: string | null = null;
  let afterCombatIntro: () => void = () => undefined;
  /** Game HUD (AD-114): the horde bar under "Carga da missão" follows the drawing. */
  let syncHordeHud: () => void = () => undefined;
  const syncMissionChrome = (): void => {
    const layout = canvasLayoutRef.current;
    const snap = lastMissionSnap;
    if (!mission || !snap) return;
    if (layout) {
      const loc = getLocale();
      layout.setMissionProgress({ done: snap.evaluation.steps.filter((s) => s.done).length, total: mission.steps.length });
      layout.setMissionGoal(goalStatusText(mission, snap.evaluation, loc));
    }
    refreshInspectorEmpty();
  };
  const onMissionUpdate = (snap: MissionSnapshot, change: MissionChange): void => {
    lastMissionSnap = snap;
    watchStuck(snap);
    missionPanel?.render(snap, change.newlyDone);
    syncMissionChrome();
    syncHordeHud();
    if (quickMission && !combatIntroShown && getSession()?.phase === 'canvas') {
      combatIntroShown = true;
      const held = snap.evaluation.gauges.find((g) => g.metric === 'capacityFactor')?.value ?? null;
      const burning = combatOpening && held != null && held < 1;
      const title = burning ? t('combat.title') : null;
      const body = burning
        ? tReplace(`${tutorial ? 'combat.bodyTutorial' : 'combat.body'}${isTouchLayout() ? 'Phone' : ''}`, { pct: Math.round(Math.max(0, held) * 100) })
        : t(isTouchLayout() ? 'combat.bodyEmptyPhone' : 'combat.bodyEmpty');
      const open = (): HTMLElement => {
        combatIntro = showCombatIntro(shell, {
          title,
          body,
          onClose: () => {
            tipClosed('combat-intro');
            afterCombatIntro();
          },
        });
        rememberTip('combat-intro', combatIntro, () => (shell.isConnected && getSession()?.phase === 'canvas' ? open() : null));
        return combatIntro;
      };
      open();
      combatIntroStep = snap.evaluation.currentStepId;
    } else if (tutorial && combatIntro?.isConnected && combatIntroStep !== snap.evaluation.currentStepId) {
      /* AD-190: o passo seguinte do tutorial começou pela ação do jogador; a dica sai e fica para reler */
      combatIntro.querySelector<HTMLButtonElement>('[data-testid="combat-intro-close"]')?.click();
    }
    if (tutorial) {
      setGuidedStep(snap.evaluation.currentStepId);
      if (getSession()?.phase === 'canvas') pointTutorial();
    }
    if (!mission || !celebration) return;
    const loc = getLocale();
    const nextId = snap.evaluation.currentStepId;
    const nextIndex = nextId ? mission.steps.findIndex((s) => s.id === nextId) : -1;
    for (const id of change.newlyDone) {
      const index = mission.steps.findIndex((s) => s.id === id);
      if (index < 0) continue;
      celebration.goalDone({
        index: index + 1,
        total: mission.steps.length,
        title: mission.steps[index]!.title[loc],
        next: nextIndex >= 0 ? { index: nextIndex + 1, title: mission.steps[nextIndex]!.title[loc] } : null,
      });
    }
    if (change.objectiveNewlyDone) celebration.objectiveDone(change.newlyDone.length > 0);
  };
  const missionTracker: MissionTracker | null = mission
    ? createMissionTracker({
        mission,
        getGraph,
        getLocale,
        clock: options.missionClock,
        onUpdate: (snap, change) => onMissionUpdate(snap, change),
      })
    : null;
  const refreshMissionPanel = (): void => {
    if (!shell.isConnected) {
      window.removeEventListener(LOCALE_CHANGE_EVENT, refreshMissionPanel);
      return;
    }
    missionTracker?.flush();
  };
  window.addEventListener(LOCALE_CHANGE_EVENT, refreshMissionPanel);

  const problemDrawer = isSandbox
    ? null
    : mountProblemDrawer(shell, problem, {
        ...(missionPanel ? { goals: { root: goalsHost } } : {}),
        getRequirements,
        getCoverage: () => (contract ? contractCoverage(contract.report()) : (getJudgeResult()?.requirementCoverage ?? null)),
        onClose: () => canvasLayoutRef.current?.syncLeft(),
      });

  contract?.subscribe((report) => {
    contractPanel?.render(report);
    if (problemDrawer?.isOpen()) problemDrawer.refresh();
  });
  workloadPanel = !isRogue
    ? mountWorkloadPanel(shell, {
        getSettings: () => getGraph().simulation ?? { ...DEFAULT_SIMULATION },
        onChange: applySimPartial,
        getMissionLoad: () =>
          lockedMission ? { mission: lockedMission, facts: missionLoadFacts(lockedMission, loadEstimates(problemId, options.storage), getGraph()) } : null,
        onOpen: () => closeOverlaysExcept('workload'),
      })
    : null;

  mentorPanel = !isRogue && !isInterview
    ? mountMentorPanel(shell, {
        getFindings: () => latestFindings,
        onOpen: () => closeOverlaysExcept('mentor'),
        getProblemBrief: () => {
          if (!problem || isSandbox) return undefined;
          const copy = problem.copy[getLocale()] ?? problem.copy['pt-BR'];
          return `${copy?.title ?? problem.title}: ${copy?.description ?? problem.description}`;
        },
        getBudget: () => {
          if (isSandbox || !problem.costBudget) return undefined;
          const r = evaluateCostBudget(problem, getGraph(), getLocale());
          if (!r) return undefined;
          return {
            capUsd: r.capUsd,
            costUsd: r.costUsd,
            status: r.status,
            enforcement: r.enforcement,
            workloadRps: r.workload.readRps + r.workload.writeRps,
          };
        },
        getContext: () => {
          if (!contract) return {};
          const snap = missionTracker && mission ? missionTracker.snapshot() : null;
          return {
            requirements: mentorRequirements(contract.flush()),
            ...(snap && mission ? { goals: mentorGoals(mission, snap.evaluation, getLocale()) } : {}),
            ...(mission ? { pitfalls: triggeredPitfalls(mission, getGraph()).map((p) => p.text[getLocale()]) } : {}),
          };
        },
        onAsk: () => {
          if (!isSandbox) recordProgress({ kind: 'hint', problemId, level: 3, at: new Date(now()).toISOString() });
        },
        ruleHint: () => {
          const loc = getLocale();
          const stepId = lastMissionSnap?.evaluation.currentStepId;
          const step = mission && stepId ? mission.steps.find((s) => s.id === stepId) : null;
          const hint = step?.hints[1] ?? step?.hints[0];
          if (hint) return hint.text[loc].replace(/\{bottleneck\}/g, lastMissionSnap?.bottleneck.label ?? '—');
          const f = latestFindings[0];
          return f ? (loc === 'en' ? f.reasonEn : f.reasonPt) : null;
        },
      })
    : null;

  /* AD-176: entrevistador ao vivo nas missões, no Laboratório e na Entrevista; fora do Ultimato */
  const interviewer: InterviewerPanel | null = isRogue
    ? null
    : mountInterviewerPanel(shell, {
        problemId,
        getGraph,
        ...(mentorPanel ? { ownModel: () => mentorPanel?.ownModel() ?? null } : {}),
        onQuestion: () => {
          const layout = canvasLayoutRef.current;
          if (!layout) return;
          if (layout.getSelectedTab() !== 'interviewer' || !layout.isPanelOpen()) layout.setBadge('interviewer', 1);
        },
      });

  liveMetricsPanel = mountLiveMetricsPanel(shell, {
    onOpen: () => closeOverlaysExcept('metrics'),
  });
  if (chaosEnabled) {
    chaosLabPanel = mountChaosLabPanel(shell, {
      onRun: (eventId) => applyChaosEvent(eventId),
      onClearReport: () => {
        clearResilienceReport();
        refreshChaosChrome();
      },
      onOpen: () => closeOverlaysExcept('chaos'),
    });
    chaosLabPanel.quickSlot.before(chaosTarget);
    quickChaos = mountQuickChaosToolbar(chaosLabPanel.quickSlot, {
      onToggle: (eventId) => {
        if (getGameState().activeChaosEvent === eventId) {
          clearActiveChaos();
        } else {
          applyChaosEvent(eventId);
        }
      },
      onClear: () => clearActiveChaos(),
    });
    refreshLiveMetrics();
    refreshChaosChrome();
  }

  /* ── incident drill (F4, AD-054): practice and lab only; never during an interview or the Ultimato ── */
  const incidentEnabled = chaosEnabled && !isInterview;
  let lastIncidentGraph = getGraph();
  let incidentReported = false;
  const incidentCanStart = (): boolean => {
    const g = getGraph();
    return g.nodes.length > 0 && g.edges.length > 0;
  };
  const setCursed = (targetNodeId: string | null): void => {
    for (const el of document.querySelectorAll<HTMLElement>('.sdq-node[data-cursed]')) el.removeAttribute('data-cursed');
    if (targetNodeId) document.querySelector<HTMLElement>(`.sdq-node[data-node-id="${CSS.escape(targetNodeId)}"]`)?.setAttribute('data-cursed', 'true');
  };
  const reportIncident = (state: IncidentState, postmortemGrade?: import('@sdq/shared').IncidentGrade): void => {
    if (incidentReported) return;
    incidentReported = true;
    const grade = summarizeIncident(state).grade;
    recordProgress({
      kind: 'incident',
      key: `${isSandbox ? 'sandbox' : problemId}|${state.scenario.eventId}`,
      grade,
      ...(postmortemGrade ? { postmortemGrade } : {}),
      at: new Date(now()).toISOString(),
    });
  };
  const openPostmortem = (): void => {
    const state = incident?.state();
    if (!state || state.status !== 'ended') return;
    const report = summarizeIncident(state);
    const target = getGraph().nodes.find((n) => n.id === state.scenario.targetNodeId);
    mountPostmortemForm({
      state,
      grade: { ...report, resilientByDesign: state.noImpact },
      context: {
        eventId: state.scenario.eventId,
        targetLabel: state.scenario.targetLabel,
        targetType: target?.type ?? null,
        findingCodes: analyzeTopology(getGraph(), undefined, { problemId: problem.id }).map((f) => f.code),
      },
      onReview: mentorPanel
        ? (draft) =>
            mentorPanel!
              .ask({ action: 'postmortem', graph: getGraph(), findings: latestFindings, locale: getLocale(), postmortem: draft, incident: report })
              .then((r) => r.body)
        : undefined,
      onGraded: (_draft, g) => reportIncident(state, g.grade),
      onClose: () => {
        reportIncident(state);
        incidentLive?.root.querySelector<HTMLElement>('[data-testid="incident-postmortem"]')?.focus();
      },
    });
  };
  const renderIncident = (state: IncidentState | null): void => {
    const paused = incident?.isPaused() ?? false;
    incidentLive?.render(state, { paused });
    incidentSetup?.render(null, { canStart: incidentCanStart() && !(incident?.isActive() ?? false) });
    incidentBanner?.render(state);
    const active = state != null && state.status !== 'ended';
    window.__GAME_STATE__.incident = state
      ? { status: state.status, t: state.t, eventId: state.scenario.eventId, targetNodeId: state.scenario.targetNodeId, alertAt: state.alertAt, ackAt: state.ackAt, mitigatedAt: state.mitigatedAt, timeline: state.timeline.length, seed: state.scenario.seed }
      : null;
    if (quickChaos) {
      quickChaos.sync({ activeEvent: getGameState().activeChaosEvent, disabled: active || getGraph().nodes.length === 0 });
    }
    if (incidentLockNote) incidentLockNote.hidden = !active;
    canvasLayoutRef.current?.setTabHidden('incident', state == null);
  };
  const incident = incidentEnabled
    ? createIncidentController({
        clock: options.incidentClock ?? intervalClock(),
        getGraph,
        getSlo: () => resolveSloTargets(),
        getSpeed: () => getGraph().simulation?.speed ?? 1,
        onUpdate: (state) => renderIncident(state),
        onChaos: (eventId, targetNodeId) => {
          setActiveChaos(eventId, targetNodeId);
          setCursed(targetNodeId);
          blueprint?.refreshPressures();
          refreshFindings();
          if (eventId) canvasLayoutRef.current?.flagPanels(true);
        },
        onEnd: (state) => {
          setCursed(null);
          renderIncident(state);
        },
      })
    : null;
  const startIncidentNow = (eventId?: ChaosEventId): void => {
    if (!incident || !incidentCanStart() || incident.isActive()) return;
    if (getGameState().activeChaosEvent) clearActiveChaos();
    incidentReported = false;
    lastIncidentGraph = getGraph();
    if (!(getGraph().simulation?.running ?? false)) applySimPartial({ running: true });
    incident.start({ seed: options.incidentSeed ?? Math.floor(now() % 1_000_000), eventId });
    canvasLayoutRef.current?.setTabHidden('incident', false);
    canvasLayoutRef.current?.selectTab('incident');
  };
  const incidentCallbacks = {
    onStart: (eventId: ChaosEventId | undefined) => startIncidentNow(eventId),
    onAck: () => incident?.acknowledge(),
    onHint: () => {
      canvasLayoutRef.current?.selectTab('mentor');
      shell.querySelector<HTMLButtonElement>('[data-testid="mentor-action-hint"]')?.click();
    },
    onEnd: () => {
      incident?.end();
      openPostmortem();
    },
    onPostmortem: () => openPostmortem(),
    onTogglePause: () => {
      if (!incident) return;
      if (incident.isPaused()) incident.resume();
      else incident.pause();
      renderIncident(incident.state());
    },
  };
  const incidentLive = incident ? mountIncidentPanel(incidentCallbacks) : null;
  const incidentSetup = incident ? mountIncidentPanel(incidentCallbacks) : null;
  let incidentLockNote: HTMLElement | null = null;
  if (incidentSetup && chaosLabPanel) {
    incidentSetup.root.style.marginBottom = '16px';
    incidentSetup.root.setAttribute('data-testid', 'incident-setup');
    const first = chaosLabPanel.root.firstElementChild;
    if (first) first.after(incidentSetup.root);
    else chaosLabPanel.root.prepend(incidentSetup.root);
    incidentLockNote = document.createElement('p');
    incidentLockNote.setAttribute('data-testid', 'incident-chaos-locked');
    incidentLockNote.style.cssText = 'margin:0 0 8px;font-size:14px;color:var(--g-ash);';
    incidentLockNote.textContent = t('incident.chaosLocked');
    incidentLockNote.hidden = true;
    chaosLabPanel.quickSlot.before(incidentLockNote);
  }
  const incidentBanner = incident
    ? mountIncidentBanner(shell, () => {
        if (isPhoneLayout()) {
          canvasLayoutRef.current?.selectTab('incident');
          shell.querySelector<HTMLElement>('[data-testid="tabbar-panels"]')?.click();
        } else {
          canvasLayoutRef.current?.setPanelOpen(true);
          canvasLayoutRef.current?.selectTab('incident');
        }
      })
    : null;
  const isPhoneLayout = (): boolean => isTouchLayout();

  const problemBtn = document.createElement('button');
  problemBtn.type = 'button';
  problemBtn.className = 'sdq-header-btn sdq-problem-btn';
  problemBtn.setAttribute('data-testid', 'canvas-problem');
  const problemMenuBtn = document.createElement('button');
  problemMenuBtn.type = 'button';
  problemMenuBtn.setAttribute('data-testid', 'canvas-menu-problem');
  const glossaryMenuBtn = document.createElement('button');
  glossaryMenuBtn.type = 'button';
  glossaryMenuBtn.setAttribute('data-testid', 'canvas-menu-glossary');
  const glossaryRef: { current: { open(): void } | null } = { current: null };
  glossaryMenuBtn.addEventListener('click', () => {
    canvasLayoutRef.current?.closeMenu();
    glossaryRef.current?.open();
  });
  const introLink = document.createElement('a');
  introLink.href = '/';
  introLink.setAttribute('data-testid', 'canvas-intro-link');
  const runPaletteButtonRef: { current: HTMLButtonElement | null } = { current: null };
  const labelCanvasChrome = (): void => {
    problemBtn.textContent = t('canvas.problem');
    problemMenuBtn.textContent = t('canvas.problem');
    glossaryMenuBtn.textContent = `${t('glossary.title')} · G`;
    introLink.textContent = t('canvas.introLink');
    if (runPaletteButtonRef.current) setPaletteButtonLabel(runPaletteButtonRef.current, t('palettePicker.button'));
    if (budgetPurse) refreshFindings();
  };
  labelCanvasChrome();
  const onCanvasChromeLocale = (): void => {
    if (!shell.isConnected) {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onCanvasChromeLocale);
      return;
    }
    labelCanvasChrome();
  };
  window.addEventListener(LOCALE_CHANGE_EVENT, onCanvasChromeLocale);
  problemBtn.addEventListener('click', () => problemDrawer?.toggle());
  problemMenuBtn.addEventListener('click', () => {
    canvasLayout.closeMenu();
    problemDrawer?.toggle();
  });

  const versionsScope = isSandbox ? `sandbox:${getSession()?.id ?? 'lab'}` : problemId;
  const versionsDrawer = mountVersionsDrawer(shell, {
    scope: versionsScope,
    problem: isSandbox ? undefined : problem,
    getGraph,
    getLocale,
    storage: options.storage,
    onRestore: (graph) => {
      if (blueprint) blueprint.setGraph(graph);
      else setGraph(graph);
    },
    onChange: (count) => syncVersionsCount(count),
    onCompared: () => {
      recordProgress({ kind: 'compared', at: new Date(now()).toISOString() });
    },
  });
  const versionsBtn = document.createElement('button');
  versionsBtn.type = 'button';
  versionsBtn.className = 'sdq-header-btn sdq-versions-btn';
  versionsBtn.setAttribute('data-testid', 'canvas-versions');
  versionsBtn.setAttribute('aria-controls', 'sdq-versions-title');
  const versionsLabel = document.createElement('span');
  const versionsCount = document.createElement('span');
  versionsCount.className = 'sdq-versions-btn__count';
  versionsBtn.append(versionsLabel, versionsCount);
  const versionsMenuBtn = document.createElement('button');
  versionsMenuBtn.type = 'button';
  versionsMenuBtn.setAttribute('data-testid', 'canvas-menu-versions');
  const syncVersionsCount = (count: number): void => {
    versionsCount.textContent = count > 0 ? String(count) : '';
    versionsMenuBtn.textContent = count > 0 ? `${t('versions.button')} · ${count}` : t('versions.button');
    window.__GAME_STATE__.versions = count;
    canvasLayoutRef.current?.setRailBadge('versions', count);
  };
  const labelVersions = (): void => {
    versionsLabel.textContent = t('versions.button');
    syncVersionsCount(versionsDrawer.count());
    versionsDrawer.refresh();
  };
  versionsBtn.addEventListener('click', () => {
    versionsDrawer.toggle();
    versionsBtn.setAttribute('aria-expanded', String(versionsDrawer.isOpen()));
  });
  versionsMenuBtn.addEventListener('click', () => {
    canvasLayout.closeMenu();
    canvasLayout.closeSheet();
    versionsDrawer.open();
  });
  labelVersions();
  window.addEventListener(LOCALE_CHANGE_EVENT, labelVersions);

  const blueprintRoot = blueprint?.root ?? options.canvas ?? null;
  const historyBar = blueprintRoot?.querySelector<HTMLElement>('[data-testid="canvas-history"]') ?? null;
  const zoomBar = blueprintRoot?.querySelector<HTMLElement>('[data-testid="canvas-zoom"]') ?? null;
  const panelTabs: CanvasPanelTab[] = [];
  const rogueChrome = rogue
    ? mountRogueChrome({
        controller: rogue,
        statusSlot: sessionHeader.statusSlot,
        host: shell,
        getGraph,
        applyLoad: (rps, readRatio) => {
          if ((getGraph().simulation?.rps ?? null) !== rps) applySimPartial({ rps, readRatio });
        },
        notify: (message, testId) => showRogueNotice(message, testId),
        openPanel: () => {
          const layout = canvasLayoutRef.current;
          if (!layout) return;
          if (isPhoneLayout()) layout.openSheet('rogue');
          else {
            layout.setPanelOpen(true);
            layout.selectTab('rogue');
          }
        },
        restart: (start) => options.onRogueRestart?.(start),
        exit: () => options.onExitToLibrary?.(),
        onEnded: (state, log) => options.onRogueEnded?.(state, log),
        screens: options.rogueScreens,
        timer: options.rogueTimer,
        wave: options.rogueWave,
        canvas: blueprint
          ? {
              setPressureSource: (source) => blueprint.setPressureSource?.(source),
              refreshPressures: () => blueprint.refreshPressures(),
            }
          : undefined,
      })
    : null;
  /* test doubles of the canvas have no DOM root: no stage to draw on, no effects */
  if (rogueChrome) options.onRogueChrome?.(rogueChrome);
  const vfx = blueprint?.root instanceof HTMLElement ? mountVfx({ canvas: blueprint, rogue, storage: options.storage, ambient: true }) : null;
  const bossEncounter = lockedMission ? bossOf(lockedMission.id) : null;
  let bossFighting = false;
  const boss =
    bossEncounter && lockedMission && blueprint?.root instanceof HTMLElement
      ? mountBoss({
          host: shell,
          encounter: bossEncounter,
          workload: lockedMission.workload,
          isRunning: () => getGraph().simulation?.running ?? false,
          speed: () => getGraph().simulation?.speed ?? 1,
          judge: () => ({
            held: lastMissionSnap?.evaluation.gauges.find((g) => g.metric === 'capacityFactor')?.value ?? null,
            bottleneck: lastMissionSnap?.bottleneck ?? { id: null, label: null },
          }),
          startHorde: () => applySimPartial({ running: true }),
          finish: () => shell.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')?.click(),
          emit: publishFx,
          still: () => isReducedMotion(options.storage) || fxQualityChoice(options.storage) === 'off',
          setPressureSource: (source) => blueprint.setPressureSource?.(source),
          refreshPressures: () => blueprint.refreshPressures(),
          onChange: (view) => {
            syncHordeHud();
            const fighting = view.status === 'fighting';
            /* the boss bar takes the top of the canvas: frame below it, again once the dock has settled */
            if (fighting && !bossFighting) for (const ms of [0, 450]) window.setTimeout(() => shell.isConnected && blueprint.fitToView(), ms);
            bossFighting = fighting;
          },
        })
      : null;
  if (rogueChrome) {
    panelTabs.push({ id: 'rogue', labelKey: 'rogue.tab', root: rogueChrome.panel.root });
    panelTabs.push({ id: 'codex', labelKey: 'rogueCodex.tab', root: rogueChrome.codex.root });
  }
  if (incidentLive) {
    panelTabs.push({ id: 'incident', labelKey: 'panel.incident', root: incidentLive.root });
  }
  const componentPanel =
    blueprint?.onSelectionChange
      ? mountComponentPanel({
          getGraph,
          getLive: () => {
            const g = simulated(getGraph());
            if (!(g.simulation?.running ?? false) || g.nodes.length === 0) return null;
            const state = getGameState();
            return evaluateSimulation(
              g,
              state.activeChaosEvent ? { eventId: state.activeChaosEvent, targetNodeId: state.chaosTargetNodeId ?? undefined } : null,
            );
          },
          onReplicas: (id, replicas) => blueprint.setNodeReplicas?.(id, replicas),
          onConfigure: (id) => blueprint.openNodeConfig?.(id),
          onDelete: (id) => blueprint.deleteNode?.(id),
          onConfigChange: blueprint.setNodeConfig ? (id, config) => blueprint.setNodeConfig!(id, config) : undefined,
          onNotesChange: (id, notes) => blueprint.setNodeNotes?.(id, notes),
          onLabelChange: blueprint.setNodeLabel ? (id, label) => blueprint.setNodeLabel!(id, label) : undefined,
          isUltimatumOptionsInert: () => isRogue,
          getOverview: () => {
            const g = getGraph();
            const headroom = g.nodes.length > 0 && g.edges.length > 0 ? statusHeadroom(g, mission) : null;
            return {
              costUsd:
                g.nodes.length === 0
                  ? null
                  : problem.costBudget && !isSandbox
                    ? (evaluateCostBudget(problem, g, getLocale())?.costUsd ?? null)
                    : evaluateSimulation(g, null).monthlyCostUsd,
              capacity: headroom
                ? capacityText(
                    {
                      maxRps: headroom.maxRps,
                      currentRps: headroom.currentRps,
                      bottleneck: headroom.bottleneckLabel ?? (headroom.bottleneckId ? componentDisplayName(headroom.bottleneckId) : null),
                      ceiling: headroom.bottleneckId === null,
                      waitingRoom: waitingRoomPass(headroom),
                    },
                    getLocale(),
                  ).text
                : null,
              findings: latestFindings.length,
              mission: (() => {
                const snap = lastMissionSnap;
                if (!mission || !snap) return null;
                const goal = currentGoal(mission, snap.evaluation, getLocale());
                return { next: goal?.title ?? null, done: !goal && snap.evaluation.objectiveDone };
              })(),
            };
          },
          onOpenMission: () => {
            const layout = canvasLayoutRef.current;
            if (!layout) return;
            if (layout.isSheetOpen()) layout.closeSheet();
            layout.setLeftPanel('mission');
          },
        })
      : null;
  if (componentPanel) {
    panelTabs.push({ id: 'inspector', labelKey: 'panel.inspector', root: componentPanel.root });
  }
  panelTabs.push({ id: 'findings', labelKey: 'panel.findings', root: findingsPanel.root });
  if (liveMetricsPanel) {
    const p = liveMetricsPanel;
    panelTabs.push({ id: 'metrics', labelKey: 'panel.metrics', root: p.root, open: () => p.open(), close: () => p.close() });
  }
  if (mentorPanel) {
    const p = mentorPanel;
    panelTabs.push({ id: 'mentor', labelKey: 'panel.mentor', root: p.root, open: () => p.open(), close: () => p.close() });
  }
  if (interviewer) {
    panelTabs.push({ id: 'interviewer', labelKey: 'panel.interviewer', root: interviewer.root, open: () => canvasLayoutRef.current?.setBadge('interviewer', 0) });
  }
  let interviewerRequested = false;
  const openInterviewer = (): void => {
    const layout = canvasLayoutRef.current;
    if (!layout || !interviewer) return;
    layout.closeMenu();
    interviewerRequested = true;
    syncPanelTabs();
    if (canvasMode === 'diagram') applyMode('design');
    if (isPhoneLayout()) layout.openSheet('interviewer');
    else {
      layout.setPanelOpen(true);
      layout.selectTab('interviewer');
    }
  };
  let workloadRequested = false;
  if (workloadPanel) {
    const p = workloadPanel;
    panelTabs.push({
      id: 'workload',
      labelKey: 'panel.workload',
      root: p.root,
      open: () => p.open(),
      close: () => {
        p.close();
        if (workloadRequested && canvasLayoutRef.current?.getSelectedTab() !== 'workload') {
          workloadRequested = false;
          syncPanelTabs();
        }
      },
    });
  }
  if (chaosLabPanel) {
    const p = chaosLabPanel;
    panelTabs.push({ id: 'chaos', labelKey: 'panel.failures', root: p.root, open: () => p.open(), close: () => p.close() });
  }
  /**
   * CANVAS-V2 §1.3 on desktop: Inspetor · Achados · Métricas · Mentor. Carga lives in the HUD popover (its
   * full form opens here only on request) and the failure catalogue only shows in Desastre mode. Phones keep
   * every tab in the Painéis sheet until the mobile pass.
   */
  const syncPanelTabs = (): void => {
    const layout = canvasLayoutRef.current;
    if (!layout) return;
    const phone = isPhoneLayout();
    const disaster = canvasMode === 'disaster';
    if (workloadPanel) layout.setTabHidden('workload', !phone && !workloadRequested);
    /* AD-176: no desktop a fileira segue Inspetor · Achados · Métricas · Mentor; o Entrevistador entra sob pedido (na Entrevista, no lugar do Mentor) */
    if (interviewer) layout.setTabHidden('interviewer', !phone && !isInterview && !interviewerRequested);
    if (chaosLabPanel) layout.setTabHidden('chaos', !phone && !disaster);
    /* Ultimato: the row already carries Ultimato and Códex, so Inspetor only shows while a node is selected. */
    const idleInRogue = isRogue && (blueprint?.getSelectedNodeId?.() ?? null) === null;
    if (componentPanel) layout.setTabHidden('inspector', !phone && (disaster || idleInRogue));
  };
  const configInInspector = (id: string): void => {
    const layout = canvasLayoutRef.current;
    if (!layout || !componentPanel) return;
    if (canvasMode === 'disaster') applyMode('design');
    layout.setPanelOpen(true);
    layout.selectTab('inspector');
    componentPanel.openConfig(id);
  };
  const syncConfigHost = (): void => {
    blueprint?.setConfigHandler?.(componentPanel && !isPhoneLayout() ? configInInspector : null);
  };
  const leftPanels: CanvasLeftPanel[] = [
    ...(problemDrawer
      ? [
          {
            id: 'mission' as const,
            labelKey: 'canvas.rail.mission',
            icon: 'scroll' as const,
            open: () => problemDrawer.open(),
            close: () => problemDrawer.close(),
            isOpen: () => problemDrawer.isOpen(),
          },
        ]
      : []),
    {
      id: 'grimoire',
      labelKey: 'palette.title',
      icon: 'grimoire',
      open: () => palette.open(),
      close: () => palette.close(),
      isOpen: () => palette.isOpen(),
    },
    {
      id: 'versions',
      labelKey: 'versions.button',
      icon: 'versions',
      open: () => versionsDrawer.open(),
      close: () => versionsDrawer.close(),
      isOpen: () => versionsDrawer.isOpen(),
    },
  ];
  const minimapHost = blueprint?.root ?? options.canvas ?? null;
  const minimap =
    minimapHost && blueprint?.getView && blueprint.centerOn
      ? mountCanvasMinimap(minimapHost, {
          getGraph,
          getView: () => blueprint.getView!(),
          centerOn: (x, y) => blueprint.centerOn!(x, y),
        })
      : null;
  const diagramView = mountDiagramView(shell, getGraph);
  const shortcutsDialog = mountShortcutsDialog(shell);
  let canvasMode: CanvasMode = 'design';
  let beforeDiagram: { left: ReturnType<CanvasLayout['getLeftPanel']>; right: boolean } | null = null;
  const applyMode = (next: CanvasMode): void => {
    const layout = canvasLayoutRef.current;
    if (!layout || next === canvasMode) return;
    if (next === 'disaster' && !chaosLabPanel) return;
    const prev = canvasMode;
    canvasMode = next;
    if (prev === 'diagram') {
      diagramView.setOpen(false);
      if (beforeDiagram) {
        layout.setLeftPanel(beforeDiagram.left);
        layout.setPanelOpen(beforeDiagram.right);
        beforeDiagram = null;
      }
    }
    syncPanelTabs();
    if (prev === 'disaster' && layout.getSelectedTab() !== 'incident') layout.selectTab(componentPanel ? 'inspector' : 'findings');
    if (next === 'disaster') {
      if (!isPhoneLayout()) layout.setPanelOpen(true);
      layout.selectTab('chaos');
    }
    if (next === 'diagram') {
      beforeDiagram = { left: layout.getLeftPanel(), right: layout.isPanelOpen() };
      layout.setLeftPanel(null);
      layout.setPanelOpen(false);
      diagramView.setOpen(true);
    }
    layout.setMode(next);
    window.__GAME_STATE__.canvasView = { zoom: 1, panX: 0, panY: 0, locked: false, ...window.__GAME_STATE__.canvasView, mode: next };
  };
  const toggleMinimap = (): void => {
    if (!minimap) return;
    minimap.setOpen(!minimap.isOpen());
    canvasLayoutRef.current?.setMapOpen(minimap.isOpen());
    window.__GAME_STATE__.canvasView = { zoom: 1, panX: 0, panY: 0, locked: false, ...window.__GAME_STATE__.canvasView, minimap: minimap.isOpen() };
  };
  const toggleLock = (): void => {
    if (!blueprint?.setLocked) return;
    const next = !(blueprint.isLocked?.() ?? false);
    blueprint.setLocked(next);
    canvasLayoutRef.current?.setLocked(next);
  };
  const focusGrimoireSearch = (): void => {
    if (canvasMode === 'diagram') applyMode('design');
    if (!isPhoneLayout()) canvasLayoutRef.current?.setLeftPanel('grimoire');
    palette.focusSearch();
  };
  const toggleSimulation = (): void => {
    if (isRogue) return;
    applySimPartial({ running: !(getGraph().simulation?.running ?? false) });
  };
  const addFromCommand = (type: ComponentType): void => {
    const target = resolvePaletteDropTarget(options.canvas ?? undefined);
    if (!target) return;
    if (canvasMode === 'diagram') applyMode('design');
    const point = placeNearSelection() ?? visibleCenterOf(target, isPhoneLayout() ? palette.root : null);
    dispatchPalettePlace(target, type, point.clientX, point.clientY, 'tap');
  };
  const importOptions: ImportButtonOptions = {
    host: shell,
    getGraph,
    applyGraph: (graph) => {
      if (blueprint) blueprint.setGraph(graph);
      else setGraph(graph);
    },
    beforeOpen: () => canvasLayoutRef.current?.closeMenu(),
  };
  const videoOptions: VideoButtonOptions = {
    host: shell,
    problemId,
    getGraph,
    getMissionTitle: () => (isSandbox ? null : localizeProblem(problem, getLocale()).title),
  };
  /* AD-173: o import só no Laboratório (todas as runas abertas, nada valendo nota); AD-175: o vídeo onde houver desenho, fora do Ultimato */
  const importBtn = isSandbox && !isRogue ? createImportButton(importOptions) : null;
  const videoBtn = isRogue ? null : createVideoButton(videoOptions);
  /* AD-178: duelo só nas missões (o Laboratório não tem nota nem carga fixa) */
  const duelOptions = {
    host: shell,
    problemId,
    getGraph,
    getMissionTitle: () => localizeProblem(problem, getLocale()).title,
    beforeOpen: () => canvasLayoutRef.current?.closeMenu(),
  };
  const duelInvite = !isSandbox && !isRogue && options.duel?.challenger ? options.duel : null;
  const duelBtn = !isSandbox && !isRogue ? createDuelButton(duelOptions) : null;
  const interviewerBtn = interviewer && !isInterview ? document.createElement('button') : null;
  if (interviewerBtn) {
    interviewerBtn.type = 'button';
    interviewerBtn.setAttribute('data-testid', 'live-interview-open');
    interviewerBtn.dataset.labelKey = 'liveInterview.open';
    interviewerBtn.textContent = t('liveInterview.open');
    interviewerBtn.addEventListener('click', openInterviewer);
  }
  const duelSendBtn = duelInvite ? createDuelSendButton({ ...duelOptions, invite: duelInvite }) : null;
  const labelStudio = (): void => {
    for (const b of [duelBtn, duelSendBtn, interviewerBtn]) if (b?.dataset.labelKey) b.textContent = t(b.dataset.labelKey);
    if (importBtn) importBtn.textContent = t('infraImport.button');
    if (videoBtn && videoBtn.getAttribute('aria-busy') !== 'true') videoBtn.textContent = t('video.button');
  };
  window.addEventListener(LOCALE_CHANGE_EVENT, labelStudio);
  const commandList = (): CanvasCommand[] => {
    const running = getGraph().simulation?.running ?? false;
    const locked = blueprint?.isLocked?.() ?? false;
    const metas = [...getComponentsByCategory(2).values()].flat().filter((m) => showsRune(m.type));
    const modeLabels: Record<CanvasMode, string> = {
      design: t('canvas.mode.design'),
      disaster: t('panel.chaos'),
      diagram: t('canvas.mode.diagram'),
    };
    return [
      ...(isRogue ? [] : [{ id: 'simulate', group: 'action' as const, label: t(running ? 'sim.stop' : 'sim.start'), keys: 'Shift+Enter', run: toggleSimulation }]),
      { id: 'search', group: 'action', label: t('cmd.searchGrimoire'), keys: '/', run: focusGrimoireSearch },
      { id: 'fit', group: 'action', label: t('canvas.fit'), keys: 'F', run: () => blueprint?.fitToView() },
      { id: 'zoom-in', group: 'action', label: t('cmd.zoomIn'), keys: '+', run: () => blueprint?.zoomBy(0.1) },
      { id: 'zoom-out', group: 'action', label: t('cmd.zoomOut'), keys: '−', run: () => blueprint?.zoomBy(-0.1) },
      { id: 'map', group: 'action', label: t('canvas.map'), keys: 'M', run: toggleMinimap, disabled: !minimap },
      { id: 'lock', group: 'action', label: t(locked ? 'canvas.unlock' : 'canvas.lock'), keys: 'L', run: toggleLock },
      { id: 'undo', group: 'action', label: t('undo.label'), keys: 'Ctrl+Z', run: () => blueprint?.undo() },
      { id: 'redo', group: 'action', label: t('redo.label'), keys: 'Ctrl+Shift+Z', run: () => blueprint?.redo() },
      { id: 'left', group: 'action', label: t('cmd.collapseLeft'), keys: 'Ctrl+B', run: () => canvasLayoutRef.current?.toggleLeft() },
      {
        id: 'right',
        group: 'action',
        label: t('cmd.collapseRight'),
        keys: ']',
        run: () => canvasLayoutRef.current?.setPanelOpen(!canvasLayoutRef.current.isPanelOpen()),
      },
      { id: 'shortcuts', group: 'action', label: t('cmd.shortcuts'), keys: '?', run: () => shortcutsDialog.open() },
      ...(importBtn
        ? [{ id: 'import-yaml', group: 'action' as const, label: t('infraImport.cmd'), keywords: 'yaml compose manifesto manifest importar import contêiner container deployment ingress', run: () => openImportDialog(importOptions), disabled: locked }]
        : []),
      ...(duelSendBtn && duelInvite
        ? [{ id: 'duel-send', group: 'action' as const, label: t('duel.sendCmd'), keywords: 'duelo duel enviar send placar scoreboard', run: () => openDuelSend({ ...duelOptions, invite: duelInvite }) }]
        : []),
      ...(interviewer
        ? [{ id: 'live-interview', group: 'action' as const, label: t('liveInterview.cmd'), keywords: 'entrevista interview entrevistador interviewer perguntas questions falar speak voz voice justificar', run: openInterviewer }]
        : []),
      ...(duelBtn ? [{ id: 'duel-challenge', group: 'action' as const, label: t('duel.cmd'), keywords: 'duelo duel desafiar challenge amigo friend link placar', run: () => openDuelChallenge(duelOptions) }] : []),
      ...(videoBtn ? [{ id: 'video-export', group: 'action' as const, label: t('video.cmd'), keywords: 'vídeo video shorts reels vertical exportar export 9:16', run: () => startVideoExport(videoBtn, videoOptions) }] : []),
      ...PALETTE_IDS.map(
        (id): CanvasCommand => ({
          id: `palette-${id}`,
          group: 'action',
          label: tReplace('cmd.palette', { name: t(`settings.palette.${id}`) }),
          keywords: 'paleta palette tema theme cores colors',
          disabled: effectivePalette() === id,
          run: () => setPalette(id),
        }),
      ),
      { id: 'palette-surprise', group: 'action', label: t('cmd.paletteSurprise'), keywords: 'paleta palette aleatória random sortear surprise', run: () => void surprisePalette() },
      ...modeOptions.map((m, i): CanvasCommand => ({ id: `mode-${m}`, group: 'mode', label: modeLabels[m], keys: String(i + 1), run: () => applyMode(m) })),
      ...metas.map(
        (meta): CanvasCommand => ({
          id: `add-${meta.type}`,
          group: 'add',
          label: tReplace('cmd.add', { name: meta.label }),
          keywords: `${meta.type} ${componentUse(meta.type, 'pt-BR')} ${componentUse(meta.type, 'en')} ${t(`category.${meta.category}`)}`,
          run: () => addFromCommand(meta.type),
          disabled: locked,
        }),
      ),
    ];
  };
  const commandPalette = mountCommandPalette(shell, commandList);
  const modeOptions: CanvasMode[] = chaosLabPanel ? ['design', 'disaster', 'diagram'] : ['design', 'diagram'];
  const canvasLayout: CanvasLayout = mountCanvasLayout(shell, {
    header: sessionHeader,
    tabs: panelTabs,
    simControls: simControls.root,
    zoomBar,
    historyBar,
    leftPanels,
    modes: modeOptions,
    onMode: applyMode,
    onToggleMap: toggleMinimap,
    onToggleLock: toggleLock,
    onOpenShortcuts: () => shortcutsDialog.open(),
    onHome: () => backButton.click(),
    submit: null,
    problemButton: isSandbox ? null : problemBtn,
    menuItems: [
      ...(isSandbox ? [] : [{ element: problemMenuBtn, phoneOnly: true }]),
      { element: versionsMenuBtn, phoneOnly: true },
      { element: glossaryMenuBtn },
      ...(isRogue ? [] : [{ element: shareBtn }]),
      ...(interviewerBtn ? [{ element: interviewerBtn }] : []),
      ...(duelSendBtn ? [{ element: duelSendBtn }] : []),
      ...(duelBtn ? [{ element: duelBtn }] : []),
      ...(videoBtn ? [{ element: videoBtn }] : []),
      ...(importBtn ? [{ element: importBtn }] : []),
      { element: settingsPanel.root },
      { element: introLink },
    ],
    onOpenPalette: () => palette.open(),
    onClosePalette: () => palette.close(),
  });
  canvasLayoutRef.current = canvasLayout;
  if (duelInvite) {
    const c = duelInvite.challenger;
    const nf = new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR');
    window.__GAME_STATE__.duel = { role: 'rival', slug: duelInvite.slug, status: 'invited', challenger: c };
    showAppNotice(
      shell,
      tReplace('duel.invite', { name: c.name || t('duel.anon'), mission: duelOptions.getMissionTitle(), score: c.score, stars: c.stars, total: c.starsTotal, cost: nf.format(c.costUsd), p99: nf.format(c.p99Ms) }) +
        (duelInvite.board?.length
          ? ` ${tReplace('duel.inviteBoard', { n: duelInvite.responses ?? duelInvite.board.length, best: duelInvite.board[0]!.score, name: duelInvite.board[0]!.name || t('duel.anon') })}`
          : ''),
      { testId: 'duel-invite', closeLabel: t('notice.close'), teach: true },
    ).classList.add('sdq-app-notice--canvas');
  }
  /* AD-148: o Ultimato no /play tem o botão da paleta no topo, também a corrida aberta direto por link */
  const runPaletteButton = isRogue ? createPaletteButton(t('palettePicker.button'), 'run-palette-open') : null;
  const unbindRunPalette = runPaletteButton ? bindPaletteButton(runPaletteButton, { locale: () => getLocale() }) : () => undefined;
  /*
   * No toque vai antes do "Mais ações" (cabe nos 360 px). No desktop o status do Ultimato ocupa a direita
   * inteira, então ele fica depois do Início, antes do título (o título é que encolhe com reticências).
   */
  const placeRunPalette = (): void => {
    if (!runPaletteButton) return;
    const touch = isTouchLayout();
    /* o Início entra no slot a cada volta ao canvas (placeBackButton): a ordem do flex mantém o botão depois dele */
    runPaletteButton.style.order = touch ? '' : '1';
    const host = touch ? sessionHeader.trailingSlot : sessionHeader.leadingSlot;
    if (runPaletteButton.parentElement !== host) host.prepend(runPaletteButton);
  };
  placeRunPalette();
  const touchQuery = runPaletteButton && typeof matchMedia === 'function' ? matchMedia(MQ.touch) : null;
  touchQuery?.addEventListener?.('change', placeRunPalette);
  runPaletteButtonRef.current = runPaletteButton;
  syncMissionChrome();
  canvasLayout.setRailBadge('versions', versionsDrawer.count());
  const leftObserver =
    typeof MutationObserver === 'function'
      ? new MutationObserver(() => canvasLayout.syncLeft())
      : null;
  for (const el of [palette.root, problemDrawer?.root, versionsDrawer.root]) {
    if (el) leftObserver?.observe(el, { attributes: true, attributeFilter: ['class', 'hidden'] });
  }
  const unbindCanvasShortcuts = bindCanvasShortcuts({
    isActive: () =>
      shell.isConnected &&
      getSession()?.phase === 'canvas' &&
      !commandPalette.isOpen() &&
      !shortcutsDialog.isOpen() &&
      ![...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].some((el) => !el.closest('[hidden]') && el.getClientRects().length > 0),
    toggleMinimap,
    toggleLock,
    toggleLeft: () => canvasLayout.toggleLeft(),
    toggleRight: () => {
      if (!isPhoneLayout()) canvasLayout.setPanelOpen(!canvasLayout.isPanelOpen());
    },
    toggleSimulation,
    setMode: (m) => {
      if (modeOptions.includes(m)) applyMode(m);
    },
    focusSearch: focusGrimoireSearch,
    openCommands: () => commandPalette.open(),
    zoomIn: () => blueprint?.zoomBy(0.1),
    zoomOut: () => blueprint?.zoomBy(-0.1),
    openShortcuts: () => shortcutsDialog.open(),
  });
  if (incidentLive) {
    canvasLayout.setTabHidden('incident', true);
    renderIncident(null);
  }
  const loadPopover = !isRogue
    ? mountLoadPopover(document.createElement('div'), {
        getSettings: () => getGraph().simulation ?? { ...DEFAULT_SIMULATION },
        missionRps: () => lockedMission?.workload.totalRps ?? null,
        missionHeld: () => {
          if (!lockedMission || getGraph().nodes.length === 0) return null;
          return lastMissionSnap?.evaluation.gauges.find((g) => g.metric === 'capacityFactor')?.value ?? null;
        },
        missionMultiplier: () => {
          const fight = boss?.view();
          return fight ? dockMultiplier(fight.status, fight.multiplier) : 1;
        },
        onMore: workloadPanel
          ? () => {
              canvasLayout.setPanelOpen(true);
              workloadRequested = true;
              syncPanelTabs();
              canvasLayout.selectTab('workload');
            }
          : undefined,
      })
    : null;
  if (loadPopover) {
    simControls.root.after(loadPopover.root);
    canvasLayout.attachLoad(loadPopover.root);
    syncHordeHud = () => loadPopover.sync();
  }
  let selectedComponent: string | null = null;
  refreshInspectorEmpty = () => {
    if (componentPanel && selectedComponent === null) componentPanel.render(null);
  };
  let tabBeforeSelection: CanvasTabId | null = null;
  /**
   * Touch (CANVAS-V2 §5, MOBILE §3): tapping a card opens the component sheet (portrait) or the right
   * drawer (landscape) and the canvas slides so the card sits in what is left free. A drag is not a tap:
   * the sheet waits for the finger to lift and only opens if the card did not move.
   */
  let pointerIsDown = false;
  let sheetFromSelection = false;
  const onWindowPointerDown = (): void => {
    pointerIsDown = true;
  };
  const onWindowPointerUp = (): void => {
    pointerIsDown = false;
  };
  window.addEventListener('pointerdown', onWindowPointerDown, true);
  window.addEventListener('pointerup', onWindowPointerUp, true);
  window.addEventListener('pointercancel', onWindowPointerUp, true);
  const freeInsets = (): Partial<Record<'top' | 'right' | 'bottom' | 'left', number>> => {
    const layout = canvasLayoutRef.current;
    const root = blueprint?.root;
    if (!layout || !root) return {};
    const rect = root.getBoundingClientRect();
    if (layout.getBand() === 'landscape') return { right: Math.min(rect.width - 80, layout.panel.offsetWidth) };
    return { bottom: Math.max(0, rect.bottom - (window.innerHeight - layout.panel.offsetHeight)) };
  };
  const openComponentSheet = (nodeId: string): void => {
    const layout = canvasLayoutRef.current;
    if (!layout || !componentPanel || selectedComponent !== nodeId) return;
    if (!layout.isSheetOpen()) sheetFromSelection = true;
    layout.openSheet('inspector');
    blueprint?.revealNode?.(nodeId, freeInsets());
  };
  const openSheetAfterTap = (nodeId: string): void => {
    if (!pointerIsDown) {
      openComponentSheet(nodeId);
      return;
    }
    const before = getGraph().nodes.find((n) => n.id === nodeId)?.position;
    const onUp = (): void => {
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      const after = getGraph().nodes.find((n) => n.id === nodeId)?.position;
      const moved = !before || !after || Math.hypot(after.x - before.x, after.y - before.y) > 1;
      const linking = window.__GAME_STATE__.canvasInteraction?.mode === 'linking';
      if (!moved && !linking && !document.querySelector('[data-testid="canvas-context-menu"]:not([hidden])')) openComponentSheet(nodeId);
    };
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
  };
  let panelWaitsForSelection = false;
  const unbindSelection =
    componentPanel && blueprint?.onSelectionChange
      ? blueprint.onSelectionChange((nodeId) => {
          const wasNone = selectedComponent == null;
          selectedComponent = nodeId;
          componentPanel.render(nodeId);
          if (canvasMode === 'disaster') {
            if (nodeId) setDisasterTarget(nodeId);
            return;
          }
          if (isPhoneLayout()) {
            if (incident?.isActive() ?? false) return;
            if (nodeId) {
              openSheetAfterTap(nodeId);
            } else if (sheetFromSelection && canvasLayout.isSheetOpen() && canvasLayout.getSelectedTab() === 'inspector') {
              sheetFromSelection = false;
              canvasLayout.closeSheet();
            }
            return;
          }
          if (nodeId) syncPanelTabs();
          /* AD-114: the right panel starts closed in a quick mission and opens with the first selected card. */
          if (nodeId && panelWaitsForSelection && !isPhoneLayout()) {
            panelWaitsForSelection = false;
            canvasLayout.setPanelOpen(true);
          }
          if (!canvasLayout.isPanelOpen() || (incident?.isActive() ?? false)) {
            if (!nodeId) syncPanelTabs();
            return;
          }
          if (nodeId && wasNone) {
            const current = canvasLayout.getSelectedTab();
            tabBeforeSelection = current !== 'inspector' ? current : null;
            canvasLayout.selectTab('inspector');
          } else if (!nodeId && tabBeforeSelection && canvasLayout.getSelectedTab() === 'inspector') {
            const back = tabBeforeSelection;
            tabBeforeSelection = null;
            if (!shell.querySelector<HTMLElement>(`[data-testid="canvas-tab-${back}"]`)?.hidden) canvasLayout.selectTab(back);
          }
          if (!nodeId) syncPanelTabs();
        })
      : null;
  if (rogueChrome) {
    canvasLayout.attachSubmit(rogueChrome.hud.action);
    canvasLayout.attachLoad(rogueChrome.hud.waveLoad);
    canvasLayout.selectTab('rogue');
    window.setTimeout(() => blueprint?.fitToView(), 80);
  } else if (componentPanel) canvasLayout.selectTab('inspector');
  if (quickMission && !isPhoneLayout()) {
    canvasLayout.setPanelOpen(false);
    panelWaitsForSelection = true;
  }
  /* prebuilt drawings (combat opening, daily diagnosis) open framed, so nothing starts off screen on a phone */
  if (combatOpening || options.diagnosis) {
    /* again once the side panels and the dock have settled, so the first frame never leaves a card cut off */
    for (const ms of [80, 450]) window.setTimeout(() => shell.isConnected && blueprint?.fitToView(), ms);
  }
  syncPanelTabs();
  syncConfigHost();
  const onLayoutResize = (): void => {
    syncPanelTabs();
    syncConfigHost();
  };
  window.addEventListener('resize', onLayoutResize);
  /** Long press on the background → "Adicionar aqui…": the Grimório opens and the next tap places there. */
  const onAddHere = (): void => {
    if (canvasMode !== 'design') applyMode('design');
    canvasLayout.closeSheet();
    canvasLayout.setLeftPanel('grimoire');
  };
  blueprint?.root?.addEventListener(CANVAS_ADD_HERE_EVENT, onAddHere);
  if (problem.costBudget && !isSandbox) budgetPurse = mountBudgetPurse(sessionHeader.statusSlot);
  const unbindZoom = blueprint?.onViewChange?.((zoom) => {
    setZoomReadout(canvasLayout, zoom);
    minimap?.refresh();
  });
  setZoomReadout(canvasLayout, blueprint?.getZoom?.() ?? 1);
  refreshFindings();
  componentPanel?.render(selectedComponent);

  const glossaryPanel = openGlossaryPanel(isSandbox ? URL_SHORTENER_ID : problemId, shell);
  glossaryRef.current = glossaryPanel;
  const unbindGlossaryShortcut = bindGlossaryShortcut(glossaryPanel);

  const escapeTargets = (): Array<{
    isOpen: () => boolean;
    close: () => void;
    trigger: () => HTMLElement | null;
  }> => [
    {
      isOpen: () => canvasLayoutRef.current?.isSheetOpen() ?? false,
      close: () => canvasLayoutRef.current?.closeSheet(),
      trigger: () =>
        shell.querySelector<HTMLElement>(
          canvasLayoutRef.current?.getBand() === 'landscape' ? '[data-testid="canvas-land-panels"]' : '[data-testid="tabbar-panels"]',
        ),
    },
    {
      isOpen: () => versionsDrawer.isOpen() && isPhoneLayout(),
      close: () => versionsDrawer.close(),
      trigger: () => versionsBtn,
    },
    {
      isOpen: () => settingsPanel.isOpen(),
      close: () => settingsPanel.close(),
      trigger: () => settingsPanel.root.querySelector<HTMLElement>('[data-testid="settings-open"]'),
    },
    ...[mentorPanel, workloadPanel, chaosLabPanel, liveMetricsPanel]
      .filter((panel): panel is NonNullable<typeof panel> => panel !== null)
      .map((panel) => ({
        isOpen: () => panel.isOpen(),
        close: () => panel.close(),
        trigger: () => panel.fab,
      })),
    ...(problemDrawer
      ? [
          {
            isOpen: () => problemDrawer.isOpen(),
            close: () => problemDrawer.close(),
            trigger: () => shell.querySelector<HTMLElement>('[data-testid="problem-tab"]'),
          },
        ]
      : []),
    {
      isOpen: () => palette.isOpen() && isPhoneDrawerPalette(),
      close: () => palette.close(),
      trigger: () =>
        shell.querySelector<HTMLElement>(
          canvasLayoutRef.current?.getBand() === 'landscape' ? '[data-testid="canvas-land-grimoire"]' : '[data-testid="tabbar-components"]',
        ) ?? palette.fab,
    },
  ];

  /** The Grimório is a sheet/drawer in both touch layouts; the FAB it used to hang on is hidden there. */
  const isPhoneDrawerPalette = (): boolean => !palette.root.hidden && isTouchLayout();

  const onEscapeKey = (event: KeyboardEvent): void => {
    if (!shell.isConnected) {
      document.removeEventListener('keydown', onEscapeKey);
      return;
    }
    if ((event.key === 'f' || event.key === 'F') && !hasModifier(event) && getSession()?.phase === 'canvas') {
      if (canRunKeyShortcut(event)) blueprint?.fitToView?.();
      return;
    }
    if (event.key !== 'Escape') {
      return;
    }
    if (canvasLayoutRef.current?.closeMenu()) {
      event.preventDefault();
      return;
    }
    for (const target of escapeTargets()) {
      if (target.isOpen()) {
        event.preventDefault();
        target.close();
        target.trigger()?.focus();
        return;
      }
    }
  };
  document.addEventListener('keydown', onEscapeKey);

  const timerPanel = mountTimerPanel(shell, {
    getMode: () => getSession()?.mode ?? mode,
    now,
    onExpire: () => {
      shell.querySelector('[data-testid="interview-expired"]')?.remove();
      const actions = document.createElement('div');
      actions.className = 'sdq-interview-expired__actions';
      const send = document.createElement('button');
      send.type = 'button';
      send.className = 'sdq-interview-expired__send';
      send.setAttribute('data-testid', 'interview-expired-submit');
      send.textContent = t('interview.expired.submit');
      actions.append(send);
      const notice = showAppNotice(shell, t('interview.expired'), { testId: 'interview-expired', closeLabel: t('notice.close'), body: actions });
      send.addEventListener('click', () => {
        notice.remove();
        for (let guard = 4; guard > 0 && getSession()?.phase !== 'canvas' && getSession()?.phase !== 'result'; guard -= 1) advancePhase();
        sync();
        submitPanel?.root.querySelector<HTMLButtonElement>('[data-testid="submit-button"]')?.click();
      });
    },
  });

  const diagnosisCheck = options.diagnosis && isSandbox && !isRogue
    ? mountDiagnosisCheck(shell, {
        diagnosis: options.diagnosis,
        getGraph,
        onFixed: (date) => {
          const outcome = recordProgress({ kind: 'diagnosis', date, at: new Date(now()).toISOString() });
          return { xp: outcome?.xpGained ?? 0, streak: diagnosisStreak(loadProgressState(options.storage), date) };
        },
      })
    : null;

  const submitPanel = isSandbox
    ? null
    : mountSubmitPanel(shell, {
        getGraph,
        ...(missionTracker && mission
          ? {
              getOpenGoals: () => {
                missionTracker.flush();
                return openGoalTitles(mission, missionTracker.snapshot().evaluation, getLocale());
              },
            }
          : {}),
        buildJudgeInput: (graph) => ({
          problemId,
          requirements: getRequirements(),
          graph: normalizeGraph(graph),
          mode: judgedMode,
          locale: getLocale(),
        }),
        onSubmitStart: () => {
          if (isInterview) {
            markSubmitted(now);
            timerPanel.sync();
          }
        },
        onJudgeSuccess: (result) => {
          setGraph(getGraph());
          versionsDrawer.seal({
            name: t('versions.submitted'),
            judge: { score: result.score, verdict: result.verdict },
          });
          setJudgeResult(result);
          victoryPending = true;
          advancePhase();
          sync();
        },
        submitForJudging: options.submitForJudging,
        retryLastJudging: options.retryLastJudging,
      });

  if (submitPanel) {
    sessionHeader.trailingSlot.append(submitPanel.root);
    canvasLayout.attachSubmit(submitPanel.root);
  }

  let unsubscribeGraphChanges: (() => void) | null = null;

  unsubscribeGraphChanges = subscribeGraphChanges((graph) => {
    const loadFix = lockedMission && shell.isConnected && getSession()?.problemId === lockedMission.id ? missionSimulationFix(graph, lockedMission) : null;
    if (loadFix) {
      if (typeof blueprint?.updateSimulation === 'function') blueprint.updateSimulation(loadFix);
      else setGraph({ ...graph, simulation: loadFix });
      return;
    }
    contract?.schedule();
    rogue?.saveDraft(graph);
    rogueChrome?.graphChanged();
    interviewer?.graphChanged(graph);
    minimap?.refresh();
    diagramView.refresh();
    if (incident) {
      if (incident.isActive()) incident.graphChanged(lastIncidentGraph, graph);
      lastIncidentGraph = graph;
      if (!incident.state()) incidentSetup?.render(null, { canStart: incidentCanStart() });
    }
    const simulation = graph.simulation ?? DEFAULT_SIMULATION;
    simControls.sync(simulation);
    loadPopover?.sync();
    workloadPanel?.sync(simulation);
    refreshFindings();
    missionTracker?.schedule();
    missionPanel?.noteActivity();
    if (componentPanel) componentPanel.render(selectedComponent && graph.nodes.some((n) => n.id === selectedComponent) ? selectedComponent : null);
  });

  let soundedResult: JudgeResult | null = null;
  let missionResultFor: unknown = null;

  let runeUnlock: HTMLElement | null = null;
  let runeUnlockShown = false;
  /** The rune card never covers the combat card: when they would overlap it waits for "Entendi". */
  const showRunes = (blockedBy: HTMLElement | null): void => {
    if (!runeLock) return;
    runeUnlock = showRuneUnlock(shell, runeLock.fresh, { storage: options.storage, onOpen: onAddHere, blockedBy });
    afterCombatIntro = !runeUnlock && blockedBy?.isConnected && runeLock.fresh.length > 0
      ? () => {
          afterCombatIntro = () => undefined;
          if (getSession()?.phase === 'canvas') showRunes(null);
        }
      : () => undefined;
  };
  const settleSubmissionXp = (result: unknown): SubmissionXp | null => {
    if (!lastProgress || lastProgress.result !== result) return null;
    if (!lastProgress.submission) {
      const submission = submissionXp(lastProgress.before, loadProgressState(options.storage));
      lastProgress.submission = submission;
      lastProgress.levelUp = levelOf(submission.totalAfter).level > levelOf(submission.totalBefore).level;
    }
    return lastProgress.submission;
  };

  const refreshXpBox = (result: JudgeResult): void => {
    if (!lastProgress || lastProgress.result !== result || !resultPanel) return;
    const submission = submissionXp(lastProgress.before, loadProgressState(options.storage));
    lastProgress.submission = submission;
    renderXpBox(resultPanel.xpSlot, lastProgress.outcome, submission.totalAfter, { problem, score: result.score, submission, quiet: true });
  };

  const showVictory = (
    sealedMission: NonNullable<typeof mission>,
    result: JudgeResult,
    before: ProgressState,
    view: ReturnType<typeof renderResultMission>,
    saveThen: (then: () => void) => Promise<void>,
  ): void => {
    victory?.destroy();
    const after = loadProgressState(options.storage);
    const spoils = victorySpoils({
      missionId: problemId,
      score: result.score,
      sealed: view.sealed,
      before,
      after,
      stars: view.stars,
      gauges: view.evaluation.gauges.map((g, i) => ({ ...g, cmp: sealedMission.objective.gauges[i]?.cmp ?? 'gte' })),
      bossSlain: bossEncounter && boss?.view().status === 'won' ? bossEncounter.id : null,
    });
    if (!spoils) return;
    const nextId = nextMissionAfter(after, problemId);
    const startProblem = options.onStartProblem;
    victory = mountVictoryScreen(shell, {
      spoils,
      missionName: sealedMission.kind[getLocale()],
      starTitle: (id) => view.stars.find((s) => s.id === id)?.title ?? id,
      boss: spoils.loot.some((l) => l.kind === 'boss'),
      still: () => isReducedMotion(options.storage) || fxQualityChoice(options.storage) === 'off',
      emit: publishFx,
      locale: getLocale,
      actions: {
        next: nextId && startProblem ? () => void saveThen(() => startProblem(nextId, 'study')) : null,
        review: () => void handleResultBack(),
        replay: startProblem ? () => void saveThen(() => startProblem(problemId, mode)) : null,
        details: () => {
          victory = null;
        },
      },
    });
  };

  const sync = (): void => {
    const session = getSession();
    const phase = session?.phase ?? 'briefing';
    const visibility = getPhaseLayerVisibility(phase);
    planCard?.refresh();
    if (phase !== 'canvas' && combatIntro) {
      combatIntro.remove();
      combatIntro = null;
    }
    if (phase !== 'canvas') {
      runeUnlock?.remove();
      runeUnlock = null;
    } else if (runeLock && !runeUnlockShown) {
      runeUnlockShown = true;
      showRunes(combatIntro);
    }

    if (phase !== lastTrackedPhase) {
      lastTrackedPhase = phase;
      if (phase === 'requirements') {
        emitTrack('phase_requirements', { problemId });
      } else if (phase === 'canvas') {
        emitTrack('phase_canvas', { problemId });
        contract?.schedule();
      } else if (phase === 'result') {
        reachedResult = true;
        emitTrack('phase_result', { problemId });
      }
    }

    briefingPanel.root.hidden = !visibility.briefing || isSandbox;
    briefStep?.sync(phase);
    if (estimatePanel) {
      const showEstimate = phase === 'estimate';
      if (showEstimate && estimatePanel.root.hidden) renderEstimate();
      estimatePanel.root.hidden = !showEstimate;
    }
    requirementsPanel.root.hidden = !visibility.requirements || isSandbox;
    palette.setVisible(visibility.palette);
    if (submitPanel) {
      submitPanel.root.hidden = !visibility.submit;
    }
    findingsPanel.setVisible(phase === 'canvas');
    if (phase === 'canvas') {
      refreshFindings();
    }
    if (workloadPanel) {
      workloadPanel.setVisible(phase === 'canvas');
    }
    if (mentorPanel) {
      mentorPanel.setVisible(phase === 'canvas');
    }
    liveMetricsPanel?.setVisible(phase === 'canvas');
    chaosLabPanel?.setVisible(phase === 'canvas');
    if (quickChaos) {
      quickChaos.root.hidden = phase !== 'canvas';
    }
    backButton.hidden = !visibility.showBack;
    blueprint?.setShortcutsEnabled(phase === 'canvas');
    setCanvasInteractive(options.canvas, phase === 'canvas');
    placeBackButton(phase);
    placeTimer(phase);
    sessionHeader.setVisible(phase === 'canvas');
    canvasLayoutRef.current?.setActive(phase === 'canvas');
    settingsPanel.setVisible(phase === 'canvas');
    if (phase !== 'canvas') {
      problemDrawer?.close();
      versionsDrawer.close();
    }
    if (problemDrawer) {
      const showProblem = phase === 'requirements' || phase === 'canvas';
      problemDrawer.root.hidden = !showProblem;
      const tab = shell.querySelector<HTMLElement>('[data-testid="problem-tab"]');
      if (tab) tab.hidden = !showProblem;
    }

    if (phase === 'requirements') {
      requirementsPanel.setRequirements(getRequirements());
    }

    const judgeResult = getJudgeResult();
    if (judgeResult && !submittedOnce) {
      submittedOnce = true;
      missionTracker?.flush();
    }
    if (phase !== 'canvas') boss?.dismiss();
    if (phase !== 'result') {
      victory?.destroy();
      victory = null;
    }
    if (phase === 'result' && judgeResult) {
      const progressBefore = victoryPending && mission ? loadProgressState(options.storage) : null;
      victoryPending = false;
      if (!isSandbox && lastProgress?.result !== judgeResult) {
        const active = getSession();
        const before = loadProgressState(options.storage);
        const outcome = recordProgress({
          kind: 'judged',
          problem,
          result: judgeResult,
          mode: judgedMode,
          elapsedMs: active ? getElapsedMs(active, now) : undefined,
          findings: analyzeTopology(getGraph(), undefined, { problemId: problem.id }),
          locale: getLocale(),
          goals: mission ? submissionGoals(mission, getGraph()) : null,
          at: new Date(now()).toISOString(),
        });
        if (outcome) lastProgress = { result: judgeResult, outcome, before, submission: null, levelUp: false };
      }
      const saveThen = async (then: () => void): Promise<void> => {
        if (confirmModal) {
          await handleResultConfirm();
        }
        draftAutosave.flush();
        then();
      };
      if (!resultPanel) {
        const nextId = isSandbox ? null : nextMissionAfter(loadProgressState(options.storage), problemId);
        const next = nextId ? getProblem(nextId) ?? null : null;
        resultPanel = mountResultPanel(resultHost, judgeResult, {
          problemTitle: localizeProblem(problem, getLocale()).title,
          onOpenSessions: options.onOpenSessions ? () => handleOpenSessions() : undefined,
          onBackToCanvas: () => handleResultBack(),
          onRetry: options.onStartProblem
            ? () => saveThen(() => options.onStartProblem?.(problemId, mode))
            : undefined,
          onOpenLibrary: options.onExitToLibrary ? () => saveThen(() => options.onExitToLibrary?.()) : undefined,
          onIncident: incident
            ? async () => {
                await handleResultBack();
                startIncidentNow();
              }
            : undefined,
          nextQuest:
            next && options.onStartProblem
              ? {
                  title: localizeProblem(next, getLocale()).title,
                  onSelect: () => void saveThen(() => options.onStartProblem?.(next.id, 'study')),
                }
              : null,
        });
      } else {
        resultPanel.render(judgeResult);
      }
      resultHost.hidden = false;
      if (soundedResult !== judgeResult) {
        soundedResult = judgeResult;
        playSfx('judge-note', { storage: options.storage });
      }
      if (resultPanel && interviewer) {
        resultPanel.root.querySelector('[data-testid="live-interview-result"]')?.remove();
        const sum = interviewer.tally();
        if (sum.score !== null) {
          const section = document.createElement('section');
          section.setAttribute('data-testid', 'live-interview-result');
          section.dataset.score = String(sum.score);
          const h = document.createElement('h3');
          h.textContent = t('liveInterview.result.title');
          const p = document.createElement('p');
          p.textContent = tReplace('liveInterview.result.body', { score: sum.score, band: t(`liveInterview.band.${interviewBand(sum.score)}`), asked: sum.asked });
          section.append(h, p);
          resultPanel.attachSection(section);
        }
      }
      if (resultPanel && mission && missionResultFor !== judgeResult) {
        missionResultFor = judgeResult;
        const record = loadProgressState(options.storage).quests[problemId];
        const gain = (event: ProgressEvent): number =>
          (recordProgress(event)?.breakdown ?? []).filter((l) => l.key === event.kind).reduce((sum, l) => sum + l.amount, 0);
        const missionView = renderResultMission(resultPanel.missionSlot, {
          mission,
          graph: getGraph(),
          result: judgeResult,
          earned: { stars: record?.stars ?? [], followUps: record?.followUps ?? [] },
          estimateOk: record?.estimateOk === true,
          onStar: (starId) => gain({ kind: 'star', problemId, starId, at: new Date(now()).toISOString() }),
          onFollowUp: (followUpId) => {
            const amount = gain({ kind: 'followUp', problemId, followUpId, at: new Date(now()).toISOString() });
            if (amount > 0) refreshXpBox(judgeResult);
            return amount;
          },
        });
        settleSubmissionXp(judgeResult);
        if (progressBefore && missionView.sealed) showVictory(mission, judgeResult, progressBefore, missionView, saveThen);
      }
      const submission = settleSubmissionXp(judgeResult);
      if (resultPanel && lastProgress && submission) {
        renderXpBox(resultPanel.xpSlot, lastProgress.outcome, submission.totalAfter, { problem, score: judgeResult.score, submission });
        const progress = lastProgress;
        if (progress.levelUp && !resultPanel.noticeSlot.querySelector('[data-testid="level-up-notice"]')) {
          showLevelUpNotice(resultPanel.noticeSlot, submission.totalAfter, () => {
            progress.levelUp = false;
          });
        }
      }

      if (!confirmModal) {
        const status = verdictToSessionStatus(judgeResult.verdict);
        confirmModal = mountSessionConfirmModal(resultPanel?.saveSlot ?? shell, {
          inline: Boolean(resultPanel),
          status,
          onConfirm: () => {
            void handleResultConfirm();
          },
          onBack: () => {
            void handleResultBack();
          },
        });
      }
    } else {
      resultHost.hidden = true;
      destroyConfirmModal();
    }

    if (phase !== 'canvas') celebration?.hide();
    if (tutorial) {
      setGuidedStep(lastMissionSnap?.evaluation.currentStepId ?? null);
      if (phase === 'canvas' && !tutorialOpened && problemDrawer) {
        tutorialOpened = true;
        if (!isPhoneLayout()) {
          problemDrawer.selectTab('goals');
          problemDrawer.open();
          canvasLayoutRef.current?.syncLeft();
        }
      }
      if (phase === 'canvas') pointTutorial();
      else clearTutorialTarget();
    }

    timerPanel.sync();
    window.__GAME_STATE__.versions = versionsDrawer.count();
  };

  backButton.addEventListener('click', () => {
    void (async () => {
      if (getSession()?.phase === 'result' && confirmModal) {
        await handleResultConfirm();
        destroyConfirmModal();
      }
      draftAutosave.flush();
      options.onExitToLibrary?.();
    })();
  });

  sync();

  if (options.startIncident && incident && isSandbox) {
    if (getGraph().nodes.length === 0) {
      const starter = BUDGET_REFERENCE_GRAPHS['pastebin']!;
      if (blueprint) blueprint.setGraph(starter);
      else setGraph(starter);
    }
    startIncidentNow();
  }

  let destroyed = false;
  return {
    root: shell,
    sync,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      unsubscribeTips();
      if (stuckHandle != null) stuckClock.clearTimeout(stuckHandle);
      cancelVideoExport();
      document.removeEventListener(PALETTE_DROP_EVENT, onLockedDrop, true);
      if (rogue) blueprint?.setDeleteGuard?.(null);
      unsubscribeRogueLocks?.();
      boss?.destroy();
      victory?.destroy();
      vfx?.destroy();
      rogueChrome?.destroy();
      draftAutosave.dispose();
      document.removeEventListener('keydown', onEscapeKey);
      window.removeEventListener(LOCALE_CHANGE_EVENT, refreshSessionTitle);
      blueprint?.setShortcutsEnabled(false);
      unbindAbandon();
      unbindGlossaryShortcut();
      glossaryPanel.destroy();
      unsubscribeGraphChanges?.();
      window.removeEventListener('resize', onLayoutResize);
      window.removeEventListener('pointerdown', onWindowPointerDown, true);
      window.removeEventListener('pointerup', onWindowPointerUp, true);
      window.removeEventListener('pointercancel', onWindowPointerUp, true);
      blueprint?.root?.removeEventListener(CANVAS_ADD_HERE_EVENT, onAddHere);
      clearTutorialTarget();
      unbindZoom?.();
      window.removeEventListener(LOCALE_CHANGE_EVENT, onCanvasChromeLocale);
      if (blueprintRoot) {
        if (historyBar) blueprintRoot.append(historyBar);
        if (zoomBar) blueprintRoot.append(zoomBar);
      }
      unbindCanvasShortcuts();
      unbindRunPalette();
      touchQuery?.removeEventListener?.('change', placeRunPalette);
      leftObserver?.disconnect();
      commandPalette.destroy();
      shortcutsDialog.destroy();
      diagramView.destroy();
      minimap?.destroy();
      canvasLayout.destroy();
      budgetPurse?.destroy();
      versionsDrawer.destroy();
      versionsBtn.remove();
      unbindSelection?.();
      loadPopover?.destroy();
      briefStep?.destroy();
      contract?.destroy();
      componentPanel?.destroy();
      incident?.dispose();
      incidentBanner?.destroy();
      incidentLive?.destroy();
      incidentSetup?.destroy();
      window.removeEventListener(LOCALE_CHANGE_EVENT, labelVersions);
      window.removeEventListener(LOCALE_CHANGE_EVENT, labelStudio);
      simControls.destroy();
      palette.destroy();
      settingsPanel.destroy();
      sessionHeader.destroy();
      problemDrawer?.destroy();
      estimatePanel?.destroy();
      missionTracker?.destroy();
      missionPanel?.destroy();
      celebration?.destroy();
      window.removeEventListener(LOCALE_CHANGE_EVENT, refreshMissionPanel);
      findingsPanel.destroy();
      workloadPanel?.destroy();
      mentorPanel?.destroy();
      interviewer?.destroy();
      liveMetricsPanel?.destroy();
      chaosLabPanel?.destroy();
      quickChaos?.destroy();
      submitPanel?.root.remove();
      timerPanel.destroy();
      diagnosisCheck?.destroy();
      destroyConfirmModal();
      /* o canvas fica montado entre telas: a horda para nele, senão as setas e o calor seguem rodando por baixo do Quadro */
      blueprint?.setPressureSource?.(null);
      blueprint?.setUltimatumOptionsInert?.(false);
      if (blueprint && getGraph().simulation?.running) blueprint.updateSimulation({ running: false });
    },
  };
}
