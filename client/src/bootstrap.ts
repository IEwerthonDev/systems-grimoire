import { mountPhaseNavigation, type MountPhaseNavigationOptions } from './session/phase-navigation';
import { setCanvasInteractive } from './ui/canvas-interactivity';
import { loadPreferences, type UserPreferences } from './storage/preferences';
import { getProblem, isArchivedProblemId, SANDBOX_PROBLEM_ID, type ArchitectureGraph, type CanvasNote, type DesignSessionStatus } from '@sdq/shared';
import { mountProblemLibrary, type LibrarySelection } from './ui/problem-library';
import { mountSessionsDashboard } from './ui/sessions-dashboard';
import { clearShareHash, inspectShareHash } from './share/codec';
import { showAppNotice } from './ui/app-notice';
import { isKnownAppPath, mountNotFound } from './ui/not-found';
import { t } from './i18n/t';
import { clearDraft, loadDraft } from './session/draft';
import { reopenMode } from './session/session-store';
import { sharedPayloadToDesignSession } from './share/share-design';
import { fetchSharedDesign, readSharedSlug } from './share/short-link';
import { mountSharedView } from './share/shared-view';
import { fetchDuel, readDuelSlug } from './duel/duel-api';
import type { BlueprintCanvas } from './blueprint/blueprint-canvas';
import { PLAY_PATH, SANDBOX_PATH } from './routing/routes';
import { getLocale } from './i18n/locale';
import { tReplace } from './i18n/t';
import { ULTIMATUM_ENABLED } from './landing/facts';
import { createRogueController, type RogueController, type RogueStart } from './rogue/rogue-controller';
import { readUltimatoParam, withUltimatoParam } from './rogue/rogue-start';
import { claimUltimatoIntro, showUltimatoIntro } from './ui/ultimato-intro';

export interface BootstrapOptions {
  storage?: Storage;
  /** VITE_ULTIMATUM_ENABLED by default (tests). */
  ultimatumEnabled?: boolean;
  /** Injectable location for share-hash bootstrap (tests). */
  location?: Location;
  history?: Pick<History, 'replaceState'>;
}

let optionsStorage: Storage | undefined;
let optionsHistory: Pick<History, 'replaceState'> | undefined;
let optionsLocation: Pick<Location, 'pathname' | 'search' | 'hash'> | undefined;
let optionsUltimatumEnabled = ULTIMATUM_ENABLED;

/**
 * A URL acompanha a tela do jogo sem empilhar histórico: Quadro = /play, Laboratório = /play/sandbox,
 * Ultimato = /play?ultimato=<semente> (recarregar volta à mesma corrida).
 */
function syncPlayUrl(path: string, run: { mode: 'daily' | 'free'; seed: number; dailyDate: string | null } | null = null): void {
  const loc = optionsLocation;
  if (!loc || !optionsHistory) return;
  const search = withUltimatoParam(loc.search ?? '', run);
  if (loc.pathname === path && (loc.search ?? '') === search) return;
  optionsHistory.replaceState(null, '', `${path}${search}`);
}

/** CTA da demo da landing (AD-185): `/play?tutorial=f1` abre o tutorial guiado da missão 1. */
export function readTutorialParam(search: string): boolean {
  return new URLSearchParams(search).get('tutorial') === 'f1';
}

/** O tutorial da F1 abre com o mesmo desenho quebrado da demo (AD-114); o recado liga um ao outro. */
function startDemoTutorial(container: HTMLElement, blueprintHost: HTMLElement | null, preferences: UserPreferences): void {
  const loc = optionsLocation;
  if (loc && optionsHistory) {
    const params = new URLSearchParams(loc.search ?? '');
    params.delete('tutorial');
    const q = params.toString();
    optionsHistory.replaceState(null, '', `${PLAY_PATH}${q ? `?${q}` : ''}`);
  }
  startGame(container, blueprintHost, preferences, { problemId: 'url-shortener', mode: 'study', guided: true });
  showAppNotice(container, t('demo.carry'), { testId: 'demo-carry', closeLabel: t('notice.close'), timeoutMs: 16000 });
}

/**
 * A tela montada agora (sessão no canvas, link só-leitura, Minhas sessões). Sair dela desmonta tudo o que ela agenda:
 * horda, efeitos, sons, relógios e ouvintes globais, não só o DOM.
 */
let activeScreen: { destroy(): void } | null = null;

function track<T extends { destroy(): void }>(screen: T): T {
  activeScreen?.destroy();
  activeScreen = screen;
  return screen;
}

function phase(container: HTMLElement, options: MountPhaseNavigationOptions): void {
  track(mountPhaseNavigation(container, options));
}

/** Clear UI chrome without destroying the blueprint host. */
export function clearAppUi(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
): void {
  const screen = activeScreen;
  activeScreen = null;
  screen?.destroy();
  (window as Window & { __BLUEPRINT__?: { setShortcutsEnabled(enabled: boolean): void } })
    .__BLUEPRINT__?.setShortcutsEnabled(false);
  for (const child of [...container.children]) {
    if (child !== blueprintHost) {
      child.remove();
    }
  }
  if (blueprintHost && !container.contains(blueprintHost)) {
    container.prepend(blueprintHost);
  }
  setCanvasInteractive(blueprintHost, false);
}

function startRogue(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
  start: RogueStart,
): void {
  let controller: RogueController | null = null;
  if (optionsUltimatumEnabled) {
    try {
      controller = createRogueController({ start, mode: 'rogue', storage: optionsStorage });
    } catch {
      controller = null;
    }
  }
  if (!controller) {
    syncPlayUrl(PLAY_PATH);
    showLibrary(container, blueprintHost, preferences);
    return;
  }
  syncPlayUrl(PLAY_PATH, controller.state());
  phase(container, {
    canvas: blueprintHost,
    problemId: SANDBOX_PROBLEM_ID,
    mode: 'rogue',
    rogue: controller,
    storage: optionsStorage,
    onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
    onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
    onRogueRestart: (next) => {
      clearAppUi(container, blueprintHost);
      startRogue(container, blueprintHost, preferences, next);
    },
    onRogueEnded: () => syncPlayUrl(PLAY_PATH),
  });
  if (!controller.resumed && claimUltimatoIntro(optionsStorage)) {
    const intro = showUltimatoIntro(container, {
      locale: getLocale(optionsStorage),
      onMissions: () => returnHome(container, blueprintHost, preferences),
    });
    const stop = controller.subscribe(() => {
      intro.dismiss();
      stop();
    });
  }
}

/**
 * The game is already mounted on the board and the URL now asks for an Ultimato run (the landing's
 * "Ultimato" after a visit to the board): open it, like a fresh /play?ultimato= load would.
 */
export function reenterFromUrl(container: HTMLElement, blueprintHost: HTMLElement | null): void {
  const loc = optionsLocation;
  if (loc && readTutorialParam(loc.search ?? '')) {
    if (!leftForLanding && !container.querySelector('[data-testid="problem-library"]')) return;
    leftForLanding = false;
    clearAppUi(container, blueprintHost);
    startDemoTutorial(container, blueprintHost, loadPreferences(optionsStorage));
    return;
  }
  if (leftForLanding) {
    leftForLanding = false;
    reopenAfterLanding(container, blueprintHost, loc);
    return;
  }
  const ultimato = loc ? readUltimatoParam(loc.search ?? '') : { present: false as const };
  if (!ultimato.present || !ultimato.start || !container.querySelector('[data-testid="problem-library"]')) return;
  clearAppUi(container, blueprintHost);
  startRogue(container, blueprintHost, loadPreferences(optionsStorage), ultimato.start);
}

let leftForLanding = false;

/**
 * Ir para a landing (logo, link "O que é", voltar do navegador) desmonta a tela do jogo como o Início: a horda para,
 * os efeitos e sons somem e nada fica agendado por baixo da landing.
 */
export function leaveForLanding(container: HTMLElement, blueprintHost: HTMLElement | null): void {
  clearAppUi(container, blueprintHost);
  leftForLanding = true;
}

/**
 * Volta da landing: o link só-leitura e a corrida do Ultimato reabrem pela URL (nada do jogador se perde: a corrida
 * fica salva); o resto abre o Quadro, que oferece continuar o rascunho em vez de começar outro por cima dele.
 */
function reopenAfterLanding(container: HTMLElement, blueprintHost: HTMLElement | null, loc: Pick<Location, 'pathname' | 'search' | 'hash'> | undefined): void {
  const preferences = loadPreferences(optionsStorage);
  const search = loc?.search ?? '';
  const slug = readSharedSlug(search);
  if (slug && slug !== 'invalid') {
    showSharedDesign(container, blueprintHost, preferences, slug);
    return;
  }
  const ultimato = readUltimatoParam(search);
  if (ultimato.present && ultimato.start) {
    startRogue(container, blueprintHost, preferences, ultimato.start);
    return;
  }
  showLibrary(container, blueprintHost, preferences);
}

function startGame(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
  selection: LibrarySelection,
): void {
  if (selection.mode === 'rogue') {
    if (selection.rogue) startRogue(container, blueprintHost, preferences, selection.rogue);
    else showLibrary(container, blueprintHost, preferences);
    return;
  }
  syncPlayUrl(selection.mode === 'sandbox' && !selection.incident ? SANDBOX_PATH : PLAY_PATH);
  const notice = (): void => {
    if (selection.notice) showAppNotice(container, selection.notice, { testId: 'lab-notice', closeLabel: t('notice.close'), timeoutMs: 8000 });
  };
  if (selection.graph) {
    const record = {
      ...sharedPayloadToDesignSession({ v: 1, problemId: SANDBOX_PROBLEM_ID, graph: selection.graph }),
      mode: 'sandbox' as const,
      ...(selection.notes?.length ? { notes: selection.notes } : {}),
    };
    phase(container, {
      canvas: blueprintHost,
      problemId: SANDBOX_PROBLEM_ID,
      mode: 'sandbox',
      designSession: record,
      ...(selection.diagnosis ? { diagnosis: selection.diagnosis } : {}),
      storage: optionsStorage,
      onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
      onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
      onOpenSessions: (status) => {
        clearAppUi(container, blueprintHost);
        showSessionsDashboard(container, blueprintHost, preferences, status);
      },
    });
    notice();
    return;
  }
  phase(container, {
    canvas: blueprintHost,
    problemId: selection.problemId,
    mode: selection.mode,
    guidedMode: selection.guided === true,
    startIncident: selection.incident === true,
    quickStart: true,
    storage: optionsStorage,
    onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
    onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
    onOpenSessions: (status) => {
      clearAppUi(container, blueprintHost);
      showSessionsDashboard(container, blueprintHost, preferences, status);
    },
  });
  notice();
}

function startSharedDesign(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
  problemId: string,
  graph: ArchitectureGraph,
  notes?: CanvasNote[],
): void {
  const record = { ...sharedPayloadToDesignSession({ v: 1, problemId, graph }), ...(notes?.length ? { notes } : {}) };
  phase(container, {
    canvas: blueprintHost,
    problemId,
    mode: 'study',
    designSession: record,
    storage: optionsStorage,
    onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
    onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
    onOpenSessions: (status) => {
      clearAppUi(container, blueprintHost);
      showSessionsDashboard(container, blueprintHost, preferences, status);
    },
  });
}

/** Sai do `?d=<slug>` sem empilhar histórico: o fork e o Quadro vivem em /play. */
function leaveSharedUrl(): void {
  optionsHistory?.replaceState(null, '', PLAY_PATH);
}

/**
 * `/play?d=<slug>` (AD-125): busca o desenho publicado e mostra em só-leitura; "Abrir no meu canvas" vira uma
 * sessão nova do jogador, como o link por hash.
 */
function showSharedDesign(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
  slug: string,
): void {
  setCanvasInteractive(blueprintHost, false);
  const loading = showAppNotice(container, t('shareLink.loading'), { testId: 'shared-view-loading', closeLabel: t('notice.close') });
  void fetchSharedDesign(slug).then((result) => {
    loading.remove();
    if (result.status !== 'ok') {
      leaveSharedUrl();
      showLibrary(container, blueprintHost, preferences);
      showAppNotice(container, t(result.status === 'missing' ? 'shareLink.missing' : 'shareLink.error'), {
        testId: 'shared-view-missing',
        closeLabel: t('notice.close'),
        timeoutMs: 8000,
      });
      return;
    }
    const { design } = result.view;
    const canvas = (window as Window & { __BLUEPRINT__?: BlueprintCanvas }).__BLUEPRINT__ ?? null;
    track(mountSharedView(container, {
      canvas,
      canvasHost: blueprintHost,
      view: result.view,
      storage: optionsStorage,
      onFork: () => {
        clearAppUi(container, blueprintHost);
        leaveSharedUrl();
        if (design.problemId === SANDBOX_PROBLEM_ID) {
          startGame(container, blueprintHost, preferences, { problemId: SANDBOX_PROBLEM_ID, mode: 'sandbox', graph: design.graph, notes: design.notes });
          return;
        }
        startSharedDesign(container, blueprintHost, preferences, design.problemId, design.graph, design.notes);
      },
      onExit: () => {
        clearAppUi(container, blueprintHost);
        leaveSharedUrl();
        showLibrary(container, blueprintHost, preferences);
      },
    }));
  });
}

/**
 * `/play?duel=<slug>` (AD-178): busca quem desafiou (sem o desenho dele) e abre a mesma missão do zero, na mesma carga.
 * O envio vai pelo "Mais ações" → Enviar ao duelo; voltar ao Quadro tira o `?duel=` da URL.
 */
function showDuel(container: HTMLElement, blueprintHost: HTMLElement | null, preferences: UserPreferences, slug: string): void {
  setCanvasInteractive(blueprintHost, false);
  const loading = showAppNotice(container, t('duel.loading'), { testId: 'duel-loading', closeLabel: t('notice.close') });
  void fetchDuel(slug).then((result) => {
    loading.remove();
    if (result.status !== 'ok' || !getProblem(result.duel.problemId) || isArchivedProblemId(result.duel.problemId)) {
      syncPlayUrl(PLAY_PATH);
      showLibrary(container, blueprintHost, preferences);
      showAppNotice(container, t(result.status === 'error' ? 'shareLink.error' : 'duel.missing'), { testId: 'duel-missing', closeLabel: t('notice.close'), timeoutMs: 8000 });
      return;
    }
    phase(container, {
      canvas: blueprintHost,
      problemId: result.duel.problemId,
      mode: 'study',
      quickStart: true,
      duel: { slug, challenger: result.duel.challenger, board: result.duel.board, responses: result.duel.responses },
      storage: optionsStorage,
      onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
      onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
      onOpenSessions: (status) => {
        clearAppUi(container, blueprintHost);
        showSessionsDashboard(container, blueprintHost, preferences, status);
      },
    });
  });
}

function restartWith(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
  problemId: string,
  mode: LibrarySelection['mode'],
): void {
  clearAppUi(container, blueprintHost);
  startGame(container, blueprintHost, preferences, { problemId, mode });
}

function returnHome(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
): void {
  if (typeof window !== 'undefined') {
    clearShareHash(window.location, window.history);
  }
  clearAppUi(container, blueprintHost);
  showLibrary(container, blueprintHost, preferences);
}

function showSessionsDashboard(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
  initialFilter?: DesignSessionStatus,
): void {
  track(mountSessionsDashboard(container, {
    storage: optionsStorage,
    initialFilter,
    onBack: () => {
      clearAppUi(container, blueprintHost);
      showLibrary(container, blueprintHost, preferences);
    },
    onOpenSession: (record) => {
      clearAppUi(container, blueprintHost);
      phase(container, {
        canvas: blueprintHost,
        problemId: record.problemId,
        mode: reopenMode(record.mode),
        designSession: record,
        storage: optionsStorage,
        onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
        onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
        onOpenSessions: (status) => {
          clearAppUi(container, blueprintHost);
          showSessionsDashboard(container, blueprintHost, preferences, status);
        },
      });
    },
  }));
}

function showLibrary(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  preferences: UserPreferences,
): void {
  setCanvasInteractive(blueprintHost, false);
  syncPlayUrl(PLAY_PATH);
  mountProblemLibrary(
    container,
    {
      onSelect: (selection) => {
        clearAppUi(container, blueprintHost);
        startGame(container, blueprintHost, preferences, selection);
      },
      onOpenSessions: () => {
        clearAppUi(container, blueprintHost);
        showSessionsDashboard(container, blueprintHost, preferences);
      },
      getLocalDraft: () => loadDraft(optionsStorage),
      onResumeDraft: () => {
        const draft = loadDraft(optionsStorage);
        if (!draft) {
          return;
        }
        clearAppUi(container, blueprintHost);
        phase(container, {
          canvas: blueprintHost,
          problemId: draft.problemId,
          mode: draft.mode,
          draft,
          storage: optionsStorage,
          onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
          onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
          onOpenSessions: (status) => {
            clearAppUi(container, blueprintHost);
            showSessionsDashboard(container, blueprintHost, preferences, status);
          },
        });
      },
      onDiscardDraft: () => clearDraft(optionsStorage),
      onContinueSession: (record) => {
        clearAppUi(container, blueprintHost);
        phase(container, {
          canvas: blueprintHost,
          problemId: record.problemId,
          mode: reopenMode(record.mode),
          designSession: record,
          storage: optionsStorage,
          onExitToLibrary: () => returnHome(container, blueprintHost, preferences),
          onStartProblem: (id, nextMode) => restartWith(container, blueprintHost, preferences, id, nextMode),
          onOpenSessions: (status) => {
            clearAppUi(container, blueprintHost);
            showSessionsDashboard(container, blueprintHost, preferences, status);
          },
        });
      },
    },
    optionsStorage,
  );
}

export function bootstrapApp(
  container: HTMLElement,
  blueprintHost: HTMLElement | null,
  options: BootstrapOptions = {},
): void {
  const { storage } = options;
  optionsStorage = storage;
  const preferences = loadPreferences(storage);
  const loc = options.location ?? (typeof window !== 'undefined' ? window.location : undefined);
  const history = options.history ?? (typeof window !== 'undefined' ? window.history : undefined);
  optionsHistory = history;
  optionsLocation = loc;
  optionsUltimatumEnabled = options.ultimatumEnabled ?? ULTIMATUM_ENABLED;
  if (loc && !isKnownAppPath(loc.pathname)) {
    setCanvasInteractive(blueprintHost, false);
    mountNotFound(container, () => {
      history?.replaceState(null, '', PLAY_PATH);
      clearAppUi(container, blueprintHost);
      showLibrary(container, blueprintHost, preferences);
    });
    return;
  }
  const sharedSlug = loc ? readSharedSlug(loc.search ?? '') : null;
  if (sharedSlug === 'invalid') {
    leaveSharedUrl();
    showLibrary(container, blueprintHost, preferences);
    showAppNotice(container, t('shareLink.missing'), { testId: 'shared-view-missing', closeLabel: t('notice.close'), timeoutMs: 8000 });
    return;
  }
  if (sharedSlug) {
    showSharedDesign(container, blueprintHost, preferences, sharedSlug);
    return;
  }
  const duelSlug = loc ? readDuelSlug(loc.search ?? '') : null;
  if (duelSlug) {
    if (duelSlug === 'invalid') {
      syncPlayUrl(PLAY_PATH);
      showLibrary(container, blueprintHost, preferences);
      showAppNotice(container, t('duel.missing'), { testId: 'duel-missing', closeLabel: t('notice.close'), timeoutMs: 8000 });
      return;
    }
    showDuel(container, blueprintHost, preferences, duelSlug);
    return;
  }
  const inspection = loc ? inspectShareHash(loc.hash) : { status: 'none' as const };
  const ultimato = loc ? readUltimatoParam(loc.search) : { present: false as const };
  if (ultimato.present && inspection.status === 'none') {
    if (ultimato.start === null) {
      syncPlayUrl(PLAY_PATH);
      showLibrary(container, blueprintHost, preferences);
      showAppNotice(container, tReplace('rogue.link.invalid', { seed: ultimato.raw.slice(0, 24) }), {
        testId: 'rogue-link-invalid',
        closeLabel: t('notice.close'),
        timeoutMs: 8000,
      });
      return;
    }
    startRogue(container, blueprintHost, preferences, ultimato.start);
    return;
  }
  if (inspection.status === 'none' || !loc) {
    if (loc && loc.pathname === PLAY_PATH && readTutorialParam(loc.search ?? '')) {
      startDemoTutorial(container, blueprintHost, preferences);
      return;
    }
    if (loc?.pathname === SANDBOX_PATH) {
      startGame(container, blueprintHost, preferences, { problemId: SANDBOX_PROBLEM_ID, mode: 'sandbox' });
      return;
    }
    showLibrary(container, blueprintHost, preferences);
    return;
  }
  if (inspection.status === 'ok' && getProblem(inspection.payload.problemId) && !isArchivedProblemId(inspection.payload.problemId)) {
    clearShareHash(loc, history);
    try {
      startSharedDesign(
        container,
        blueprintHost,
        preferences,
        inspection.payload.problemId,
        inspection.payload.graph,
      );
      return;
    } catch {
      clearAppUi(container, blueprintHost);
    }
  }
  clearShareHash(loc, history);
  showLibrary(container, blueprintHost, preferences);
  showAppNotice(container, t('share.invalid'), {
    testId: 'share-invalid-notice',
    closeLabel: t('notice.close'),
    timeoutMs: 8000,
  });
}
