import type {
  ArchitectureGraph,
  CanvasNote,
  ChaosEventId,
  JudgeResult,
  LiveMetrics,
  ResilienceResult,
} from '@sdq/shared';
import type { FxTestState } from './vfx/effects-director';
import type { BossView } from './boss/boss-fight';

export type GamePhase = 'briefing' | 'estimate' | 'requirements' | 'canvas' | 'result';
/** `rogue` = Ultimato (roguelike run); never reached from the interview mode. */
export type GameMode = 'study' | 'interview' | 'sandbox' | 'rogue';
export type JudgingStep = 'analyzing' | 'rigorous' | 'pragmatic' | 'consensus';

export interface GameRequirements {
  functional: string[];
  nonFunctional: string[];
}

export interface GameState {
  problemId: string;
  graph: ArchitectureGraph;
  phase: GamePhase;
  mode: GameMode;
  requirements: GameRequirements;
  guidedMode: boolean;
  guidedStep: string | null;
  judgeResult: JudgeResult | null;
  judgingStep: JudgingStep | null;
  elapsedMs: number | null;
  canvasInteraction: {
    mode: string;
    hoverComponentId: string | null;
    linkingFromId: string | null;
    selectedEdgeId: string | null;
    previewActive: boolean;
    reconnectEnd: 'from' | 'to' | null;
  } | null;
  /** Ephemeral chaos (AD-037) — never persisted on ArchitectureGraph */
  activeChaosEvent: ChaosEventId | null;
  chaosTargetNodeId: string | null;
  liveMetrics: LiveMetrics | null;
  resilienceReport: ResilienceResult[];
  /** Sealed design versions for the current quest (F2). */
  versions?: number;
  /** Canvas v2 view state (CANVAS-V2 §3): zoom, lock, mode, minimap and the open left panel. */
  canvasView?: {
    zoom: number;
    panX: number;
    panY: number;
    locked: boolean;
    mode?: 'design' | 'disaster' | 'diagram';
    minimap?: boolean;
    leftPanel?: string | null;
  };
  /** Mission v2 goals at the mission load (MISSOES-V2 §5); never persisted on the graph. */
  mission?: {
    id: string;
    currentStepId: string | null;
    done: string[];
    objectiveDone: boolean;
    bonuses: string[];
    /** Hint levels opened on the current step (0–3). */
    hintLevel: number;
    /** The idle nudge is showing on the current step. */
    nudge: boolean;
    /** AD-191: the goal on which "Pedir uma dica ao Mentor" is being offered (player got stuck), and offers so far. */
    mentorOffer?: string | null;
    mentorOffers?: number;
    /** Last thing "Mostrar no canvas" pointed at: node:<id>, type:<type> or school:<school>. */
    focus?: string;
  } | null;
  /** Ephemeral incident drill (AD-054); never persisted on the graph. */
  incident?: {
    status: 'calm' | 'active' | 'mitigated' | 'ended';
    t: number;
    eventId: ChaosEventId;
    targetNodeId: string | null;
    alertAt: number | null;
    ackAt: number | null;
    mitigatedAt: number | null;
    timeline: number;
    seed: number;
  } | null;
  /** Ultimato run (T15, design §11.3 + §13.7); mirrors the reducer, never persisted on the graph. */
  rogue?: RogueTestState | null;
  /** Effects layer (VFX.md §3.2): what fired, without looking at pixels. */
  fx?: FxTestState;
  /** Last themed sound asked for and how many played (AD-172): what the player would hear, never the audio itself. */
  sfx?: { last: string | null; count: number };
  /** Sons curtos de tom pedidos (acerto, dano, meta): quantos, para conferir que nada toca fora do canvas. */
  tones?: number;
  /** Boss fight of the last mission (AD-117). */
  boss?: (BossView & { id: string }) | null;
  /** Victory screen of a sealed mission (AD-119), while it is open. */
  victory?: { state: 'revealing' | 'done'; revealed: number; loot: string[]; stars: number } | null;
  /** Read-only page of a published design (`/play?d=<slug>`, AD-125), while it is open. */
  sharedView?: { slug: string; readOnly: true; nodes: number; edges: number } | null;
  /** Veredito do juiz na página do link (AD-135): o que o bloco mostra; `flagged` = achado destacado no canvas. */
  sharedVerdict?: {
    kind: 'mission' | 'lab';
    score?: number;
    status?: 'PASS' | 'PARTIAL' | 'FAIL';
    seal?: boolean;
    blockers: number;
    majors: number;
    codes: string[];
    expanded: boolean;
    flagged: string | null;
  } | null;
  /** Notes on the canvas (AD-126), in tour order: the active session's, or the shared design's on `?d=`. */
  notes?: CanvasNote[];
  /** Tour of the notes on the read-only page (AD-126): `index` is 1-based, 0 while closed. */
  tour?: { open: boolean; index: number; total: number; noteId: string | null } | null;
  /** Home arena on the quest board (AD-120). */
  /** Convite "me segue no X" (AD-127). */
  followX?: { open: boolean; reason: string } | null;
  /** Vídeo vertical do desenho (AD-175): o último Blob gravado, em bytes e milissegundos. */
  videoExport?: { status: 'recording' | 'done' | 'failed' | 'unsupported' | 'cancelled'; bytes: number; mimeType: string; durationMs: number } | null;
  /** Duelo assíncrono (AD-178): o último duelo criado ou respondido nesta aba. */
  duel?: {
    role: 'challenger' | 'rival';
    slug: string;
    status: 'created' | 'invited' | 'answered';
    challenger: import('@sdq/shared').DuelEntry;
    you?: import('@sdq/shared').DuelEntry;
    winner?: import('@sdq/shared').DuelSide;
    place?: number;
    responses?: number;
  } | null;
  /** Entrevistador ao vivo (AD-176/AD-177): perguntas feitas, nota de cada resposta e a de comunicação. */
  liveInterview?: {
    active: boolean;
    current: string | null;
    asked: Array<{ id: string; topic: string; score: number | null; mode: 'ai' | 'rules' | null; source?: 'server' | 'own' | null }>;
    /** A IA do jogador está destravada e é ela que afina as notas (AD-183). */
    ownModel?: boolean;
    communication: number | null;
    voice: 'unsupported' | 'idle' | 'listening';
  } | null;
  /** Som ambiente: clima pedido e se está tocando. */
  ambient?: { mood: 'calm' | 'tense' | null; playing: boolean } | null;
  arena?: { state: 'loading' | 'live' | 'still' | 'paused'; origin: 'draft' | 'sealed' | 'sample'; missionId: string; rps: number; wounded: string[] } | null;
}

export interface RogueTestState {
  seed: number;
  mode: 'daily' | 'free';
  round: number;
  status: 'building' | 'wave' | 'crossroads' | 'blessing' | 'ended';
  integrity: number;
  integrityMax: number;
  spoils: number;
  curses: { id: string; tier: number; target: string | null }[];
  relics: string[];
  unlocked: string[];
  offer: string[] | null;
  boons: { id: string; until: number | null; charges: number | null }[];
  boonOffer: string[] | null;
  result: 'victory' | 'cashout' | 'broken' | null;
  finalScore: number | null;
  lastWave: { round: number; outcome: 'clean' | 'wounded'; damage: number; points: number } | null;
  /** Node the Pato de borracha marks on the canvas (`data-duck`), while it acts. */
  duck?: string | null;
  /** Live wave: game second reached, speed, pause and the fixes made so far (status `wave`). */
  live?: { clock: number; speed: 'normal' | 'fast'; paused: boolean; edits: number; damageSoFar: number; resolved: string | null } | null;
}

declare global {
  interface Window {
    __GAME_STATE__: GameState;
  }
}

const emptyGraph: ArchitectureGraph = { nodes: [], edges: [] };

const emptyRequirements: GameRequirements = { functional: [], nonFunctional: [] };

const initialState: GameState = {
  problemId: '',
  graph: emptyGraph,
  phase: 'canvas',
  mode: 'study',
  requirements: emptyRequirements,
  guidedMode: false,
  guidedStep: null,
  judgeResult: null,
  judgingStep: null,
  elapsedMs: null,
  canvasInteraction: null,
  activeChaosEvent: null,
  chaosTargetNodeId: null,
  liveMetrics: null,
  resilienceReport: [],
};

export function initGameState(overrides?: Partial<GameState>): GameState {
  window.__GAME_STATE__ = {
    ...initialState,
    graph: { ...emptyGraph, nodes: [], edges: [] },
    requirements: { functional: [], nonFunctional: [] },
    guidedMode: false,
      guidedStep: null,
    judgeResult: null,
    judgingStep: null,
    elapsedMs: null,
    canvasInteraction: null,
    activeChaosEvent: null,
    chaosTargetNodeId: null,
    liveMetrics: null,
    resilienceReport: [],
    ...overrides,
  };
  return window.__GAME_STATE__;
}

export function getGameState(): GameState {
  if (!window.__GAME_STATE__) {
    return initGameState();
  }
  return window.__GAME_STATE__;
}

export function setGraph(graph: ArchitectureGraph): void {
  getGameState().graph = {
    nodes: graph.nodes.map((n) => ({
      ...n,
      position: { ...n.position },
      ...(n.config ? { config: { ...n.config } } : {}),
    })),
    edges: graph.edges.map((e) => ({ ...e })),
    ...(graph.simulation ? { simulation: { ...graph.simulation } } : {}),
  };
}

export function setPhase(phase: GamePhase): void {
  getGameState().phase = phase;
}

export function setRequirements(requirements: GameRequirements): void {
  getGameState().requirements = {
    functional: [...requirements.functional],
    nonFunctional: [...requirements.nonFunctional],
  };
}

export function setMode(mode: GameMode): void {
  getGameState().mode = mode;
}

export function setGuidedStep(step: string | null): void {
  getGameState().guidedStep = step;
}

export function setJudgingStep(step: JudgingStep | null): void {
  getGameState().judgingStep = step;
}

export function setCanvasInteraction(
  state: GameState['canvasInteraction'],
): void {
  getGameState().canvasInteraction = state
    ? {
        mode: state.mode,
        hoverComponentId: state.hoverComponentId,
        linkingFromId: state.linkingFromId,
        selectedEdgeId: state.selectedEdgeId,
        previewActive: state.previewActive,
        reconnectEnd: state.reconnectEnd,
      }
    : null;
}

export function setActiveChaos(
  eventId: GameState['activeChaosEvent'],
  targetNodeId: string | null = null,
): void {
  const state = getGameState();
  state.activeChaosEvent = eventId;
  state.chaosTargetNodeId = eventId ? targetNodeId : null;
}

export function setLiveMetrics(metrics: GameState['liveMetrics']): void {
  getGameState().liveMetrics = metrics ? { ...metrics, slo: metrics.slo.map((s) => ({ ...s })) } : null;
}

export function setResilienceReport(report: GameState['resilienceReport']): void {
  getGameState().resilienceReport = report.map((r) => ({ ...r }));
}

export function appendResilienceResult(result: NonNullable<GameState['resilienceReport'][number]>): void {
  getGameState().resilienceReport = [...getGameState().resilienceReport, { ...result }];
}

export function clearResilienceReport(): void {
  getGameState().resilienceReport = [];
}
