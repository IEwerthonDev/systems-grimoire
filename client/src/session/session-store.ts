import type { ArchitectureGraph, CanvasNote, DesignSessionRecord, JudgeResult } from '@sdq/shared';
import { DEFAULT_SIMULATION, getMission, migrateRequirements, normalizeCanvasNotes, parseGameMode, SANDBOX_PROBLEM_ID } from '@sdq/shared';
import type { GameMode, GamePhase, GameState } from '../test-hook';
import { initGameState } from '../test-hook';
import { generateSessionId } from './session-id';
import { advancePhase as computeNextPhase, retreatPhase as computePreviousPhase } from './phase-machine';

type GraphChangeListener = (graph: ArchitectureGraph) => void;

const graphChangeListeners = new Set<GraphChangeListener>();
const sessionChangeListeners = new Set<() => void>();

export interface SessionRequirements {
  functional: string[];
  nonFunctional: string[];
}

export interface CreateSessionOptions {
  guidedMode?: boolean;
}

export interface Session {
  id: string;
  problemId: string;
  mode: GameMode;
  phase: GamePhase;
  requirements: SessionRequirements;
  graph: ArchitectureGraph;
  /** Notas do canvas (AD-126): ficam fora do grafo, a simulação e o juiz não as veem. */
  notes: CanvasNote[];
  guidedMode: boolean;
  startedAt: number;
  submittedAt: number | null;
  judgeResult: JudgeResult | null;
}

let activeSession: Session | null = null;

/** Only v2 missions carry a napkin estimate (MISSOES-V2 §2.1). */
export function hasEstimate(problemId: string): boolean {
  return (getMission(problemId)?.estimate.length ?? 0) > 0;
}

function cloneGraph(graph: ArchitectureGraph): ArchitectureGraph {
  return {
    nodes: graph.nodes.map((node) => ({
      ...node,
      position: { ...node.position },
      ...(node.config ? { config: { ...node.config } } : {}),
    })),
    edges: graph.edges.map((edge) => ({ ...edge })),
    ...(graph.simulation ? { simulation: { ...graph.simulation } } : {}),
  };
}

function cloneNotes(notes: readonly CanvasNote[] | undefined): CanvasNote[] {
  return (notes ?? []).map((note) => ({ ...note, anchor: { ...note.anchor } }));
}

function cloneRequirements(requirements: SessionRequirements): SessionRequirements {
  return {
    functional: [...requirements.functional],
    nonFunctional: [...requirements.nonFunctional],
  };
}

function cloneJudgeResult(result: JudgeResult): JudgeResult {
  return JSON.parse(JSON.stringify(result)) as JudgeResult;
}

/** Estado de camadas que não vivem na sessão (efeitos, sons, chefe, vitória, entrevistador): mudar o desenho não apaga. */
const CARRIED_KEYS = ['fx', 'sfx', 'tones', 'ambient', 'boss', 'victory', 'liveInterview', 'duel', 'videoExport'] as const;

function carriedOver(previous: GameState | undefined): Partial<GameState> {
  const out: Partial<GameState> = {};
  if (!previous) return out;
  for (const key of CARRIED_KEYS) {
    if (previous[key] !== undefined) (out as Record<string, unknown>)[key] = previous[key];
  }
  return out;
}

function syncToGameState(session: Session, now: () => number = Date.now): void {
  const previous = typeof window !== 'undefined' ? window.__GAME_STATE__ : undefined;
  initGameState({
    problemId: session.problemId,
    mode: session.mode,
    phase: session.phase,
    graph: cloneGraph(session.graph),
    notes: cloneNotes(session.notes),
    requirements: cloneRequirements(session.requirements),
    guidedMode: session.guidedMode,
    judgeResult: session.judgeResult ? cloneJudgeResult(session.judgeResult) : null,
    judgingStep: previous?.judgingStep ?? null,
    elapsedMs: session.mode === 'interview' ? getElapsedMs(session, now) : null,
    canvasInteraction: previous?.canvasInteraction ?? null,
    ...(previous?.canvasView ? { canvasView: previous.canvasView } : {}),
    ...(previous?.mission && previous.problemId === session.problemId ? { mission: previous.mission, guidedStep: previous.guidedStep } : {}),
    ...(previous?.rogue && session.mode === 'rogue' ? { rogue: previous.rogue } : {}),
    ...(previous?.followX ? { followX: previous.followX } : {}),
    ...carriedOver(previous),
  });
  for (const listener of sessionChangeListeners) {
    listener();
  }
}

export function subscribeSessionChanges(listener: () => void): () => void {
  sessionChangeListeners.add(listener);
  return () => {
    sessionChangeListeners.delete(listener);
  };
}

export function getElapsedMs(session: Session, now: () => number = Date.now): number {
  const end = session.submittedAt ?? now();
  return Math.max(0, end - session.startedAt);
}

export function markSubmitted(now: () => number = Date.now): void {
  if (!activeSession) {
    throw new Error('No active session');
  }

  if (activeSession.submittedAt !== null) {
    return;
  }

  activeSession = {
    ...activeSession,
    submittedAt: now(),
  };
  syncToGameState(activeSession, now);
}

export function createSession(
  problemId: string,
  mode: GameMode,
  options: CreateSessionOptions = {},
  now: () => number = Date.now,
): Session {
  const isSandbox = mode === 'sandbox' || mode === 'rogue' || problemId === SANDBOX_PROBLEM_ID;
  activeSession = {
    id: generateSessionId(),
    problemId: isSandbox ? SANDBOX_PROBLEM_ID : problemId,
    mode: mode === 'rogue' ? 'rogue' : isSandbox ? 'sandbox' : mode,
    phase: isSandbox ? 'canvas' : 'briefing',
    requirements: { functional: [], nonFunctional: [] },
    graph: isSandbox
      ? {
          nodes: [],
          edges: [],
          simulation: {
            ...DEFAULT_SIMULATION,
            rps: 1_000,
            readRps: 800,
            writeRps: 200,
            concurrentUsers: 5_000,
            targetAvailability: 99.9,
            growthFactor: 1,
            networkLatencyMs: 20,
            bandwidthMbps: 1000,
            avgObjectKb: 64,
            avgResponseKb: 16,
            dailyDataGb: 10,
          },
        }
      : { nodes: [], edges: [] },
    notes: [],
    guidedMode: options.guidedMode ?? false,
    startedAt: now(),
    submittedAt: null,
    judgeResult: null,
  };
  syncToGameState(activeSession, now);
  return activeSession;
}

/** Mode a saved session reopens in. Its interview clock is long gone, so it comes back as practice; the lab stays the lab. */
export function reopenMode(mode: unknown): GameMode {
  return parseGameMode(mode) === 'sandbox' ? 'sandbox' : 'study';
}

/**
 * Restore a persisted design session into the active session store (PP-08).
 * Keeps the same id so later confirm upserts update the same record.
 * Starts at canvas so the player can continue drawing / re-submit.
 */
export function hydrateFromDesignSession(
  record: DesignSessionRecord,
  options: CreateSessionOptions = {},
  now: () => number = Date.now,
): Session {
  const mode = reopenMode(record.mode);
  activeSession = {
    id: record.id,
    problemId: record.problemId,
    mode,
    phase: 'canvas',
    requirements: record.requirements
      ? migrateRequirements(record.problemId, record.requirements)
      : { functional: [], nonFunctional: [] },
    graph: cloneGraph(record.graph),
    notes: normalizeCanvasNotes(record.notes, record.graph),
    guidedMode: options.guidedMode ?? false,
    startedAt: now(),
    submittedAt: null,
    judgeResult: record.judgeResult ? cloneJudgeResult(record.judgeResult) : null,
  };
  syncToGameState(activeSession, now);
  return activeSession;
}

export interface SessionDraftSnapshot {
  sessionId: string;
  problemId: string;
  mode: GameMode;
  phase: GamePhase;
  requirements: SessionRequirements;
  graph: ArchitectureGraph;
  notes?: CanvasNote[];
  elapsedMs: number;
}

/** Restore a local draft at the phase it was saved, keeping the elapsed time. */
export function hydrateFromDraft(
  draft: SessionDraftSnapshot,
  options: CreateSessionOptions = {},
  now: () => number = Date.now,
): Session {
  activeSession = {
    id: draft.sessionId,
    problemId: draft.problemId,
    mode: draft.mode,
    phase: draft.phase,
    requirements: migrateRequirements(draft.problemId, draft.requirements),
    graph: cloneGraph(draft.graph),
    notes: normalizeCanvasNotes(draft.notes, draft.graph),
    guidedMode: options.guidedMode ?? false,
    startedAt: now() - Math.max(0, draft.elapsedMs),
    submittedAt: null,
    judgeResult: null,
  };
  syncToGameState(activeSession, now);
  return activeSession;
}

export function getSession(): Session | null {
  return activeSession;
}

export function advancePhase(): Session {
  if (!activeSession) {
    throw new Error('No active session');
  }

  activeSession = {
    ...activeSession,
    phase: computeNextPhase(activeSession.phase, { hasEstimate: hasEstimate(activeSession.problemId) }),
  };
  syncToGameState(activeSession);
  return activeSession;
}

export function goBackPhase(): Session {
  if (!activeSession) {
    throw new Error('No active session');
  }

  activeSession = {
    ...activeSession,
    phase: computePreviousPhase(activeSession.phase, { hasEstimate: hasEstimate(activeSession.problemId) }),
  };
  syncToGameState(activeSession);
  return activeSession;
}

export function setRequirements(requirements: SessionRequirements): void {
  if (!activeSession) {
    throw new Error('No active session');
  }

  activeSession = {
    ...activeSession,
    requirements: cloneRequirements(requirements),
  };
  syncToGameState(activeSession);
}

export function getRequirements(): SessionRequirements {
  if (!activeSession) {
    throw new Error('No active session');
  }
  return cloneRequirements(activeSession.requirements);
}

export function setGraph(graph: ArchitectureGraph): void {
  if (!activeSession) {
    throw new Error('No active session');
  }

  activeSession = {
    ...activeSession,
    graph: cloneGraph(graph),
  };
  syncToGameState(activeSession);
  const snapshot = cloneGraph(graph);
  for (const listener of graphChangeListeners) {
    listener(snapshot);
  }
}

/** Notas do canvas da sessão (AD-126): vão para o rascunho local e para o link, nunca para o grafo. */
export function setNotes(notes: readonly CanvasNote[]): void {
  if (!activeSession) {
    throw new Error('No active session');
  }
  activeSession = { ...activeSession, notes: cloneNotes(notes) };
  syncToGameState(activeSession);
}

export function getNotes(): CanvasNote[] {
  return cloneNotes(activeSession?.notes);
}

export function subscribeGraphChanges(listener: GraphChangeListener): () => void {
  graphChangeListeners.add(listener);
  return () => {
    graphChangeListeners.delete(listener);
  };
}

export function getGraph(): ArchitectureGraph {
  if (!activeSession) {
    throw new Error('No active session');
  }
  return cloneGraph(activeSession.graph);
}

export function setJudgeResult(result: JudgeResult): void {
  if (!activeSession) {
    throw new Error('No active session');
  }

  activeSession = {
    ...activeSession,
    judgeResult: cloneJudgeResult(result),
  };
  syncToGameState(activeSession);
}

export function getJudgeResult(): JudgeResult | null {
  if (!activeSession?.judgeResult) {
    return null;
  }
  return cloneJudgeResult(activeSession.judgeResult);
}

export function clearJudgeResult(): void {
  if (!activeSession) {
    throw new Error('No active session');
  }

  activeSession = {
    ...activeSession,
    judgeResult: null,
  };
  syncToGameState(activeSession);
}

/** Test helper — clears module session state between tests */
export function resetSessionStore(): void {
  activeSession = null;
}
