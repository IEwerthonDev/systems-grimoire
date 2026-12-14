import { CANVAS_BEFORE_FIT_EVENT, CANVAS_VIEW_EVENT } from './canvas-events';
import {
  assessConnectionPair,
  applySimulationChange,
  cacheWorkloadFor,
  DEFAULT_SIMULATION,
  evaluateSimulation,
  withoutGatewayBreaker,
  withoutIdempotency,
  getComponentMeta,
  getChaosEvent,
  MAX_REPLICAS,
  normalizeGraph,
  resolveChaosEffects,
  detachNotesFromNode,
  type ArchitectureGraph,
  type CanvasNote,
  type CanvasNoteAnchor,
  type ChaosContext,
  type ComponentConfig,
  type ComponentNode,
  type ComponentType,
  type ConnectionEdge,
  type ConnectionPairStatus,
  type PressureLevel,
  type SimulationEvaluation,
  type SimulationSettings,
  engineReasonText,
} from '@sdq/shared';
import { createGraphHistory } from '../canvas/history';
import { chromeIcon } from '../theme/ui-glyphs';
import { t, tReplace } from '../i18n/t';
import { showAppNotice } from '../ui/app-notice';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { PALETTE_DROP_EVENT, type PaletteDropDetail } from '../ui/palette';
import { getGameState } from '../test-hook';
import { getSession, setGraph as setSessionGraph, setNotes as setSessionNotes } from '../session/session-store';
import { createNotesLayer } from './notes-layer';
import { buildNewNode, createNodeCard, fitNodeLabels, type NodeCardHandle } from './node-card';
import { mountConfigPopover } from './config-popover';
import { mountConnectionIntentPopover } from './connection-intent-popover';
import {
  clearDbIntentRole,
  defaultLabelForDestination,
  rememberDbIntentRole,
  shortLabelForIntentId,
  type ConnectionIntentId,
} from './connection-intents';
import { createSvgEdgeLayer, type EdgeEndpoints } from './svg-edges';
import { NODE_BOX, edgeAnchors, findFreePosition, fitAroundPanels, refitScreenBox, traySide, withOverhang, type Box, type Point } from './layout';
import { bandFor } from '../ui/breakpoints';
import { publishFx } from '../vfx/fx-bus';
import { motionChoice } from '../vfx/motion';
import { canRunKeyShortcut, isModalOpen, isTypingTarget } from '../ui/keyboard-guard';

export interface BlueprintCanvas {
  root: HTMLElement;
  getGraph(): ArchitectureGraph;
  setGraph(graph: ArchitectureGraph): void;
  updateSimulation(partial: Partial<SimulationSettings>): void;
  resetHistory(): void;
  setShortcutsEnabled(enabled: boolean): void;
  refreshPressures(): void;
  /**
   * Ultimato live wave: the heat on the cards comes from this evaluation (the drawing with the curses that act now)
   * instead of the plain drawing; while it is set the board counts as running. null goes back to normal.
   */
  setPressureSource?(source: ((graph: ArchitectureGraph) => SimulationEvaluation | null) | null): void;
  /** Ultimato (AD-139, AD-142): the gateway's own circuit breaker and idempotency do nothing; the live preview ignores them and their switches show disabled. */
  setUltimatumOptionsInert?(inert: boolean): void;
  undo(): boolean;
  redo(): boolean;
  /** Zoom by a step (+0.1 / −0.1), clamped to 0.4–2. */
  zoomBy(delta: number): void;
  getZoom(): number;
  /** Pan/zoom so the whole drawing fits the visible canvas ("Enquadrar"). */
  fitToView(): void;
  /** Called whenever pan/zoom changes (dock shows the % readout). */
  onViewChange(listener: (zoom: number) => void): () => void;
  /** Zoom to `scale` keeping the world point under (clientX, clientY) still (wheel, pinch). */
  zoomAt?(scale: number, clientX: number, clientY: number): void;
  /** Current view in canvas pixels and world units, for the minimap. */
  getView?(): CanvasView;
  /** Pan so the world point (x, y) sits at the center of the canvas. */
  centerOn?(x: number, y: number): void;
  /** Lock: navigation only — no moving cards, no new edges, no drops, no deletes. */
  setLocked?(locked: boolean): void;
  isLocked?(): boolean;
  /** Called when the selected node changes (Componente tab). */
  onSelectionChange?(listener: (nodeId: string | null) => void): () => void;
  getSelectedNodeId?(): string | null;
  setNodeReplicas?(id: string, replicas: number): void;
  deleteNode?(id: string): void;
  /**
   * Veto on deleting a node (Ultimato's Juramento): return a message to refuse, shown to the player, or
   * null to allow. Every delete path (keys, card menu, inspector) goes through it.
   */
  setDeleteGuard?(guard: ((node: ComponentNode, after: ArchitectureGraph) => string | null) | null): void;
  openNodeConfig?(id: string): void;
  /** Desktop: the gear and Enter open the config in the side Inspector instead of the floating popover. */
  setConfigHandler?(handler: ((id: string) => void) | null): void;
  setNodeConfig?(id: string, config: ComponentConfig): void;
  setNodeNotes?(id: string, notes: string): void;
  /** Renomeia a peça; só o texto do grafo muda (o cartão separa nome e complemento na hora de desenhar). */
  setNodeLabel?(id: string, label: string): void;
  selectNode?(id: string | null, opts?: { center?: boolean }): void;
  /**
   * Touch: slide so the node sits in the middle of what a sheet or drawer leaves free
   * (insets in canvas pixels). Jumps instead of sliding with reduced motion.
   */
  revealNode?(id: string, insets?: Partial<Record<'top' | 'right' | 'bottom' | 'left', number>>): void;
  /** Flow direction: vertical on portrait touch (ports top/bottom), horizontal elsewhere. */
  isVertical?(): boolean;
  /**
   * Notas do canvas (AD-126). `persist: false` não grava na sessão (página só-leitura do link).
   * Trocar as notas não entra no desfazer; quem monta a sessão chama resetHistory depois.
   */
  setNotes?(notes: readonly CanvasNote[], options?: { persist?: boolean }): void;
  getNotes?(): CanvasNote[];
  /** Ferramenta Nota: presa à peça/conexão selecionada, ou espera um clique no canvas para soltar. */
  startNote?(): void;
  /** Cria a nota já com a âncora dada (abre a edição). */
  addNote?(anchor: CanvasNoteAnchor): string | null;
  /** Travado: clique num marcador numerado. */
  onNoteMarker?(listener: (noteId: string) => void): () => void;
  /** Marcador em destaque (nota aberta no leitor). */
  setActiveNote?(noteId: string | null): void;
  /** Ponto do mundo que a câmera centraliza para a nota. */
  getNoteFocusPoint?(noteId: string): { x: number; y: number } | null;
  /** Centraliza o ponto do mundo na área livre (desconta os cartões `data-canvas-occluder`), sem mudar o zoom. */
  revealPoint?(point: { x: number; y: number }): void;
  /**
   * Página do link (AD-135): destaca as peças de um achado do juiz (sem selecionar nem mexer no grafo) e devolve
   * o centro delas no mundo do canvas, ou null quando nenhuma existe.
   */
  setFlaggedNodes?(ids: readonly string[]): { x: number; y: number } | null;
  destroy(): void;
}

/** Fired on the canvas root by the long-press menu's "Adicionar aqui…" (detail: client point). */
export const CANVAS_ADD_HERE_EVENT = 'sdq:canvas-add-here';

export interface CanvasView {
  scale: number;
  panX: number;
  panY: number;
  width: number;
  height: number;
}

export const ZOOM_MIN = 0.4;
export const ZOOM_MAX = 2;
const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

/** Below this zoom the cards switch to the simplified, large-type view (DESIGN 2026-12-04). */
export const SEMANTIC_ZOOM_THRESHOLD = 0.6;

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}-${Date.now().toString(36)}`;
}

function injectBlueprintStyles(): void {
  if (document.getElementById('sdq-blueprint-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-blueprint-styles';
  style.textContent = `
    .sdq-blueprint-host {
      position: absolute;
      inset: 0;
      overflow: hidden;
      /* a câmera é pan/zoom: o canvas nunca rola. Com hidden, foco ou scrollIntoView numa peça ou nota fora
         da vista rolava o canvas e tudo ficava deslocado (embaixo do Grimório) sem jeito de voltar */
      overflow: clip;
      touch-action: none;
      background-color: var(--sdq-canvas-bg);
      background-image:
        linear-gradient(var(--sdq-canvas-grid) 1px, transparent 1px),
        linear-gradient(90deg, var(--sdq-canvas-grid) 1px, transparent 1px);
      background-size: 32px 32px;
      z-index: 0;
    }
    .sdq-blueprint--grab, .sdq-blueprint--grab * { cursor: grab !important; }
    .sdq-blueprint--panning, .sdq-blueprint--panning * { cursor: grabbing !important; }
    .sdq-blueprint--locked .sdq-node { cursor: default; }
    .sdq-blueprint--chaos {
      box-shadow: inset 0 0 0 2px var(--g-hot);
    }
    .sdq-blueprint-world {
      position: absolute;
      left: 0;
      top: 0;
      width: 4000px;
      height: 3000px;
      transform-origin: 0 0;
    }
    .sdq-blueprint-zoom {
      position: fixed;
      left: 236px;
      bottom: 16px;
      z-index: 20;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .sdq-blueprint-zoom button {
      width: 32px; height: 32px; border-radius: var(--sdq-radius-sm);
      border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-elevated); color: var(--sdq-text); cursor: pointer; font-weight: 700;
      touch-action: manipulation;
    }
    .sdq-blueprint-link-hint {
      position: fixed;
      left: 50%;
      top: 72px;
      transform: translateX(-50%);
      z-index: 41;
      width: max-content;
      max-width: min(92vw, 420px);
      padding: 10px 14px;
      border-radius: var(--sdq-radius);
      background: var(--sdq-bg-elevated);
      border: 1px solid var(--sdq-accent-border);
      color: var(--sdq-text);
      font: 600 13px var(--sdq-font);
      text-align: center;
      box-shadow: 0 8px 24px rgba(0,0,0,0.35);
      pointer-events: none;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
    }
    .sdq-blueprint-link-hint__cancel {
      pointer-events: auto;
      flex: none;
      min-width: 44px;
      min-height: 44px;
      padding: 0 16px;
      font-size: 14px;
      touch-action: manipulation;
    }
    .sdq-blueprint-link-hint[hidden] {
      display: none !important;
    }
    .sdq-blueprint-history {
      position: fixed;
      left: 236px;
      bottom: 92px;
      z-index: 20;
      display: none;
      flex-direction: column;
      gap: 6px;
    }
    .sdq-blueprint-history--visible {
      display: flex;
    }
    .sdq-blueprint-history button {
      min-width: 44px;
      min-height: 44px;
      padding: 8px 12px;
      border-radius: var(--sdq-radius-sm);
      border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-elevated);
      color: var(--sdq-text);
      cursor: pointer;
      font: 600 13px var(--sdq-font);
      touch-action: manipulation;
    }
    .sdq-blueprint-history button:disabled {
      opacity: 0.45;
      cursor: default;
    }
    .sdq-blueprint-world--slide { transition: transform 0.22s var(--g-ease, ease); }
    .sdq-ctx-menu {
      position: fixed;
      z-index: 45;
      min-width: 200px;
      display: grid;
      gap: 2px;
      padding: 6px;
      background: var(--g-crypt);
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-panel);
      box-shadow: var(--g-float);
      font-family: var(--g-font-body);
    }
    .sdq-ctx-menu[hidden] { display: none; }
    .sdq-ctx-menu button {
      min-height: var(--g-touch, 44px);
      padding: 0 12px;
      display: flex;
      align-items: center;
      background: none;
      border: 0;
      border-radius: var(--g-r-ctl);
      color: var(--g-bone);
      font: 500 15px var(--g-font-body);
      text-align: left;
      cursor: pointer;
      touch-action: manipulation;
    }
    .sdq-ctx-menu button:hover, .sdq-ctx-menu button:focus-visible { background: var(--g-stone-hi); }
    .sdq-ctx-menu button[data-danger="true"] { color: var(--g-hot); }
  `;
  document.head.append(style);
}

function isTrafficSource(type: ComponentType): boolean {
  try {
    return getComponentMeta(type).category === 'client';
  } catch {
    return false;
  }
}

/** Labels that stick out of a card and must stay on screen after Enquadrar. */
/** Janela depois de um Enquadrar em que o canvas mudar de tamanho enquadra de novo (layout ainda assentando). */
const REFIT_AFTER_RESIZE_MS = 1000;

const OVERHANG = '[data-handle], .sdq-node__flag:not([hidden]), .sdq-fx-queue, .sdq-fx-flag, .sdq-fx-boon__badge, .sdq-fx-curse__name';

function cardBox(card: HTMLElement): Box {
  return {
    x: Number.parseFloat(card.style.left) || 0,
    y: Number.parseFloat(card.style.top) || 0,
    w: card.offsetWidth || NODE_BOX.w,
    h: card.offsetHeight || NODE_BOX.h,
  };
}

function cardAnchor(card: HTMLElement, vertical = false): { out: { x: number; y: number }; in: { x: number; y: number } } {
  const w = card.offsetWidth || 140;
  const h = card.offsetHeight || 70;
  const x = Number.parseFloat(card.style.left) || 0;
  const y = Number.parseFloat(card.style.top) || 0;
  if (vertical) return { out: { x: x + w / 2, y: y + h }, in: { x: x + w / 2, y } };
  return {
    out: { x: x + w, y: y + h / 2 },
    in: { x, y: y + h / 2 },
  };
}

let activeCanvas: BlueprintCanvas | null = null;

export function getActiveCanvas(): BlueprintCanvas | null {
  return activeCanvas;
}

export function mountBlueprintCanvas(host: HTMLElement): BlueprintCanvas {
  injectBlueprintStyles();

  const root = host;
  /* o jogador mexeu na câmera: um redimensionamento depois disso não refaz o enquadramento */
  for (const type of ['pointerdown', 'wheel'] as const) root.addEventListener(type, () => (lastFitAt = 0), { capture: true, passive: true });
  /* navegador sem overflow: clip — mesmo efeito: o canvas não guarda rolagem nenhuma */
  root.addEventListener('scroll', () => {
    if (root.scrollLeft !== 0 || root.scrollTop !== 0) root.scrollTo(0, 0);
  });
  root.classList.add('sdq-blueprint-host');
  root.setAttribute('data-testid', 'blueprint-canvas');

  const world = document.createElement('div');
  world.className = 'sdq-blueprint-world';
  world.setAttribute('data-testid', 'blueprint-world');
  root.append(world);

  const edgeLayer = createSvgEdgeLayer(world, {
    onEdgeActivate: (edgeId) => {
      activateEdge(edgeId);
    },
  });
  const cards = new Map<string, NodeCardHandle>();

  let graph: ArchitectureGraph = normalizeGraph({
    nodes: [],
    edges: [],
    simulation: { ...DEFAULT_SIMULATION },
  });
  let selectedNodeId: string | null = null;
  let selectedEdgeId: string | null = null;
  /** Portrait touch draws the flow top to bottom: model (x, y) shows at (y, x); the model never changes. */
  let vertical = false;
  const toView = (p: Point): Point => (vertical ? { x: p.y, y: p.x } : { x: p.x, y: p.y });
  const toModel = toView;
  let addHerePoint: { x: number; y: number } | null = null;
  let scale = 1;
  let panX = 80;
  let panY = 80;
  let linkingFrom: string | null = null;
  let dragNodeId: string | null = null;
  let dragOffset = { x: 0, y: 0 };
  let panning = false;
  let panStart = { x: 0, y: 0, panX: 0, panY: 0 };
  let locked = false;
  let spaceHeld = false;
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { dist: number; worldX: number; worldY: number; scale: number } | null = null;
  let bgTap: { pointerId: number; x: number; y: number } | null = null;
  let linkGesture: {
    pointerId: number;
    x: number;
    y: number;
    moved: boolean;
  } | null = null;

  let ultimatumOptionsInert = false;
  /** The Ultimato's ruleset v3 between waves: no gateway breaker, no idempotency (AD-139, AD-142), queues push (AD-147). */
  const ultimatumRulesGraph = (g: ArchitectureGraph): ArchitectureGraph => {
    const inert = withoutIdempotency(withoutGatewayBreaker(g));
    return { ...inert, simulation: { ...(inert.simulation ?? DEFAULT_SIMULATION), engineRules: 'v3' } };
  };
  const popover = mountConfigPopover(document.body, {
    isUltimatumOptionsInert: () => ultimatumOptionsInert,
    onClose: () => {
      popover.close();
      selectedNodeId = null;
      for (const card of cards.values()) {
        card.setSelected(false);
      }
      publishInteraction();
    },
    onNotesChange: (id, notes) => {
      updateNode(id, (n) => ({ ...n, implementationNotes: notes }));
    },
    onConfigChange: (id, config) => {
      updateNode(id, (n) => ({ ...n, config }));
    },
    getWorkload: (nodeId) => cacheWorkloadFor(graph, nodeId),
  });

  const intentPopover = mountConnectionIntentPopover(document.body, {
    onClose: () => {
      intentPopover.close();
    },
    onSelect: (edgeId, intentId) => {
      applyIntent(edgeId, intentId);
    },
    isCelebrity: (edgeId) => graph.edges.some((e) => e.id === edgeId && e.intent === 'celebrity'),
    onCelebrity: (edgeId, on) => {
      if (locked) return;
      graph = {
        ...graph,
        edges: graph.edges.map((e) => {
          if (e.id !== edgeId) return e;
          const { intent: _drop, ...rest } = e;
          return on ? { ...rest, intent: 'celebrity' as const } : rest;
        }),
      };
      persist({ recordHistory: true });
      intentPopover.open(edgeId, graph.edges.find((e) => e.id === edgeId)?.label);
    },
    onDelete: (edgeId) => {
      clearDbIntentRole(edgeId);
      detachEdgeNotes(edgeId);
      graph = {
        ...graph,
        edges: graph.edges.filter((e) => e.id !== edgeId),
      };
      if (selectedEdgeId === edgeId) {
        selectedEdgeId = null;
      }
      intentPopover.close();
      persist({ recordHistory: true });
    },
  });

  const activateEdge = (edgeId: string): void => {
    notesLayer.select(null);
    selectedEdgeId = edgeId;
    selectedNodeId = null;
    for (const card of cards.values()) {
      card.setSelected(false);
    }
    popover.close();
    /* Ferramenta Nota ativa: clicar na seta a seleciona e ancora a nota nela, sem abrir o popover. */
    if (notePlacing && !locked) {
      intentPopover.close();
      renderEdges();
      publishInteraction();
      openOrAddNote('edge', edgeId);
      return;
    }
    const edge = graph.edges.find((e) => e.id === edgeId);
    const fromCard = cards.get(edge?.from ?? '')?.root;
    const toCard = cards.get(edge?.to ?? '')?.root;
    let anchor: { x: number; y: number } | undefined;
    if (fromCard && toCard) {
      const a = fromCard.getBoundingClientRect();
      const b = toCard.getBoundingClientRect();
      anchor = {
        x: (a.right + b.left) / 2,
        y: (a.top + a.bottom + b.top + b.bottom) / 4,
      };
    }
    intentPopover.open(edgeId, edge?.label, anchor);
    renderEdges();
    publishInteraction();
  };

  const applyIntent = (edgeId: string, intentId: ConnectionIntentId): void => {
    const short = shortLabelForIntentId(intentId);
    if (intentId === 'db-default' || intentId === 'db-origin-fallback') {
      rememberDbIntentRole(edgeId, intentId);
    }
    graph = {
      ...graph,
      edges: graph.edges.map((e) => (e.id === edgeId ? { ...e, label: short } : e)),
    };
    persist({ recordHistory: true });
    intentPopover.open(edgeId, short);
  };

  const zoomBar = document.createElement('div');
  zoomBar.className = 'sdq-blueprint-zoom';
  const zoomIn = document.createElement('button');
  zoomIn.type = 'button';
  zoomIn.textContent = '+';
  zoomIn.setAttribute('data-testid', 'canvas-zoom-in');
  const zoomOut = document.createElement('button');
  zoomOut.type = 'button';
  zoomOut.textContent = '−';
  zoomOut.setAttribute('data-testid', 'canvas-zoom-out');
  zoomBar.setAttribute('data-testid', 'canvas-zoom');
  zoomBar.append(zoomOut, zoomIn);
  root.append(zoomBar);

  const linkHint = document.createElement('div');
  linkHint.className = 'sdq-blueprint-link-hint';
  linkHint.setAttribute('data-testid', 'blueprint-link-hint');
  linkHint.hidden = true;
  linkHint.setAttribute('role', 'status');
  const linkHintText = document.createElement('span');
  linkHintText.setAttribute('data-testid', 'blueprint-link-hint-text');
  const linkCancel = document.createElement('button');
  linkCancel.type = 'button';
  linkCancel.className = 'sdq-btn sdq-btn--primary sdq-blueprint-link-hint__cancel';
  linkCancel.setAttribute('data-testid', 'blueprint-link-cancel');
  linkHint.append(linkHintText, linkCancel);
  // On body so the hint and its Cancel button stack above app notices (goal toast) while a link is armed.
  document.body.append(linkHint);

  const coarsePointer = (): boolean =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  let linkByTouch = false;
  let linkHistoryEntry = false;
  let skipLinkPop = false;
  const labelLinkHint = (): void => {
    linkHintText.textContent = t(linkByTouch ? 'canvas.linkHintTouch' : 'canvas.linkHintDesktop');
    linkCancel.textContent = t('canvas.linkCancel');
  };

  /** On touch, Back (Android) cancels a pending connection: one same-URL history entry while it is armed. */
  const setLinking = (fromId: string | null, touch = false): void => {
    const wasLinking = linkingFrom !== null;
    linkingFrom = fromId;
    linkHint.hidden = !fromId;
    if (fromId) {
      linkByTouch = touch || coarsePointer();
      labelLinkHint();
      if (!wasLinking && linkByTouch && !linkHistoryEntry && typeof window.history?.pushState === 'function') {
        window.history.pushState({ ...(window.history.state as object | null), sdqLinking: true }, '');
        linkHistoryEntry = true;
      }
    } else {
      linkGesture = null;
      edgeLayer.setPreview(null);
      if (linkHistoryEntry) {
        linkHistoryEntry = false;
        if ((window.history.state as { sdqLinking?: boolean } | null)?.sdqLinking) {
          skipLinkPop = true;
          window.history.back();
        }
      }
    }
    publishInteraction();
  };
  const onLinkPop = (): void => {
    if (skipLinkPop) {
      skipLinkPop = false;
      return;
    }
    if (!linkHistoryEntry) return;
    linkHistoryEntry = false;
    if (linkingFrom) setLinking(null);
  };
  window.addEventListener('popstate', onLinkPop);
  linkCancel.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  linkCancel.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setLinking(null);
  });
  window.addEventListener(LOCALE_CHANGE_EVENT, labelLinkHint);

  const viewListeners = new Set<(zoom: number) => void>();
  /** Card size changes with semantic zoom, so edge anchors are measured again when it flips. */
  const farChange: { current: (() => void) | null } = { current: null };
  /** Os marcadores das notas têm tamanho fixo na tela: com o zoom mudando, eles se reposicionam. */
  const noteZoomChange: { current: ((scale: number) => void) | null } = { current: null };
  const applyTransform = (): void => {
    world.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
    world.style.setProperty('--sdq-note-inv', String(1 / scale));
    noteZoomChange.current?.(scale);
    const view = getGameState();
    view.canvasView = { ...view.canvasView, zoom: scale, panX, panY, locked };
    const far = scale < SEMANTIC_ZOOM_THRESHOLD;
    if (root.classList.contains('sdq-blueprint--far') !== far) {
      root.classList.toggle('sdq-blueprint--far', far);
      root.dataset.zoomLevel = far ? 'far' : 'near';
      farChange.current?.();
    }
    for (const listener of viewListeners) listener(scale);
    root.dispatchEvent(new Event(CANVAS_VIEW_EVENT));
  };
  applyTransform();

  const zoomBy = (delta: number): void => {
    scale = Math.round(clampZoom(scale + delta) * 10) / 10;
    applyTransform();
  };
  const zoomAt = (next: number, clientX: number, clientY: number): void => {
    const rect = root.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const worldX = (px - panX) / scale;
    const worldY = (py - panY) / scale;
    scale = clampZoom(next);
    panX = px - worldX * scale;
    panY = py - worldY * scale;
    applyTransform();
  };
  const onWheel = (ev: WheelEvent): void => {
    ev.preventDefault();
    if (ev.shiftKey && !ev.ctrlKey) {
      panX -= ev.deltaY || ev.deltaX;
      applyTransform();
      return;
    }
    if (!ev.ctrlKey && !ev.metaKey && ev.deltaX !== 0) {
      panX -= ev.deltaX;
      panY -= ev.deltaY;
      applyTransform();
      return;
    }
    if (ev.deltaY === 0) return;
    const step = ev.ctrlKey && Math.abs(ev.deltaY) < 40 ? Math.min(0.1, Math.abs(ev.deltaY) / 100) : 0.1;
    const next = Math.round((scale + (ev.deltaY < 0 ? step : -step)) * 100) / 100;
    zoomAt(next, ev.clientX, ev.clientY);
  };
  root.addEventListener('wheel', onWheel, { passive: false });
  zoomIn.addEventListener('click', () => zoomBy(0.1));
  zoomOut.addEventListener('click', () => zoomBy(-0.1));

  /**
   * Cards that float over the canvas (`data-canvas-occluder`) shrink the area Enquadrar fits the drawing into:
   * each one takes the top, the bottom or the side it is nearest to, whichever leaves the larger free area.
   * Passing lines (`data-canvas-occluder="soft"`, the status line) claim their room last, so they never cost a card its room.
   */
  const fitInsets = (rect: DOMRect, withSoft = true): { top: number; bottom: number; left: number; right: number } => {
    const out = { top: 0, bottom: 0, left: 0, right: 0 };
    const free = (i: typeof out): number => {
      const w = rect.width - i.left - i.right;
      const h = rect.height - i.top - i.bottom;
      return w < rect.width * 0.4 || h < rect.height * 0.4 ? -1 : w * h;
    };
    const all = [...document.querySelectorAll<HTMLElement>('[data-canvas-occluder]')];
    const rects = [...all.filter((el) => el.dataset.canvasOccluder !== 'soft'), ...(withSoft ? all.filter((el) => el.dataset.canvasOccluder === 'soft') : [])].map((el) => el.getBoundingClientRect());
    for (const r of rects) {
      if (r.width === 0 || r.height === 0 || r.right <= rect.left || r.left >= rect.right || r.bottom <= rect.top || r.top >= rect.bottom) continue;
      const vertical = r.top + r.height / 2 >= rect.top + rect.height / 2
        ? { ...out, bottom: Math.max(out.bottom, rect.bottom - r.top + 8) }
        : { ...out, top: Math.max(out.top, r.bottom - rect.top + 8) };
      const side = rect.right - r.right <= r.left - rect.left
        ? { ...out, right: Math.max(out.right, rect.right - r.left + 8) }
        : { ...out, left: Math.max(out.left, r.right - rect.left + 8) };
      const best = free(side) > free(vertical) ? side : vertical;
      if (free(best) > 0) Object.assign(out, best);
    }
    return out;
  };
  const fitBox = (card: HTMLElement): Box => {
    const parts = [...card.querySelectorAll<HTMLElement>(OVERHANG)].map((el) => el.getBoundingClientRect());
    return withOverhang(cardBox(card), card.getBoundingClientRect(), parts, scale);
  };
  /** Crossing the semantic zoom threshold resizes the cards, so the fit measures them once more. */
  /** Quando foi o último Enquadrar; zera quando o jogador mexe na câmera (toque, clique ou roda). */
  let lastFitAt = 0;
  const fitToView = (): void => {
    lastFitAt = typeof performance === 'undefined' ? Date.now() : performance.now();
    root.dispatchEvent(new Event(CANVAS_BEFORE_FIT_EVENT));
    /* travado com notas: os marcadores dependem do zoom, então mede de novo até o zoom assentar */
    const markers = locked && notesLayer.getNotes().length > 0;
    /* o que sai do cartão (alças, selos) é medido na tela com o zoom atual: repete até o zoom assentar */
    for (let pass = 0; pass < 4; pass++) {
      const before = scale;
      const boxes = [...[...cards.values()].map((c) => fitBox(c.root)), ...notesLayer.boxes()];
      const rect = root.getBoundingClientRect();
      if (boxes.length === 0 || rect.width === 0 || rect.height === 0) {
        return;
      }
      const insets = fitInsets(rect);
      const narrow = rect.width - insets.left - insets.right < 600 || rect.height - insets.top - insets.bottom < 400;
      /* travado (página do link): o desenho inteiro tem que caber, mesmo grande (AD-126) */
      const lockedFit = locked ? { minScale: 0.2, ...(narrow ? { margin: 12 } : { margin: 32 }) } : {};
      const next = fitAroundPanels(boxes, { width: rect.width, height: rect.height }, { hard: fitInsets(rect, false), all: insets }, { ...(narrow ? { margin: 12, minScale: 0.3 } : {}), ...lockedFit });
      const wasFar = root.classList.contains('sdq-blueprint--far');
      scale = next.scale;
      panX = next.panX;
      panY = next.panY;
      applyTransform();
      if (Math.abs(scale - before) > 0.005) continue;
      if (root.classList.contains('sdq-blueprint--far') === wasFar) break;
    }
    if (markers) refitMarkers();
  };
  /**
   * Os marcadores têm tamanho fixo na tela e a coluna das notas soltas fica à esquerda do desenho a uma distância
   * em px da tela, então o ajuste em coordenadas do mundo pode errar (e o teto de zoom mínimo cortava a coluna no
   * celular em pé). Aqui leva-se peças + marcadores para a tela com o zoom e o pan atuais e compara-se com a área
   * livre (sem painéis, com margem), corrigindo zoom e pan até tudo caber.
   */
  const refitMarkers = (): void => {
    for (let pass = 0; pass < 8; pass++) {
      const rect = root.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const insets = fitInsets(rect);
      const margin = rect.width - insets.left - insets.right < 600 || rect.height - insets.top - insets.bottom < 400 ? 12 : 32;
      const free = { left: insets.left + margin, top: insets.top + margin, right: rect.width - insets.right - margin, bottom: rect.height - insets.bottom - margin };
      /* pelo modelo (pan + zoom × mundo), não pelo getBoundingClientRect: a câmera pode estar no meio do deslize */
      const boxes = [...[...cards.values()].map((c) => fitBox(c.root)), ...notesLayer.boxes()];
      if (boxes.length === 0) return;
      const union = {
        left: panX + scale * Math.min(...boxes.map((b) => b.x)),
        top: panY + scale * Math.min(...boxes.map((b) => b.y)),
        right: panX + scale * Math.max(...boxes.map((b) => b.x + b.w)),
        bottom: panY + scale * Math.max(...boxes.map((b) => b.y + b.h)),
      };
      const next = refitScreenBox(union, free, { scale, panX, panY });
      if (!next) return;
      scale = next.scale;
      panX = next.panX;
      panY = next.panY;
      applyTransform();
    }
  };
  const fitBtn = document.createElement('button');
  fitBtn.type = 'button';
  fitBtn.setAttribute('data-testid', 'canvas-fit');
  fitBtn.setAttribute('aria-keyshortcuts', 'F');
  const fitLabel = document.createElement('span');
  fitLabel.className = 'sdq-blueprint-fit__label';
  fitBtn.append(chromeIcon('frame'), fitLabel);
  fitBtn.addEventListener('click', fitToView);
  zoomBar.append(fitBtn);
  const noteBtn = document.createElement('button');
  noteBtn.type = 'button';
  noteBtn.className = 'sdq-blueprint-note-tool';
  noteBtn.setAttribute('data-testid', 'canvas-note-tool');
  noteBtn.setAttribute('aria-keyshortcuts', 'N');
  const noteLabel = document.createElement('span');
  noteLabel.className = 'sdq-blueprint-fit__label';
  noteBtn.append(noteLabel);
  noteBtn.addEventListener('click', () => startNote());
  zoomBar.append(noteBtn);
  const labelZoomBar = (): void => {
    zoomIn.setAttribute('aria-label', t('canvas.zoomIn'));
    zoomOut.setAttribute('aria-label', t('canvas.zoomOut'));
    zoomIn.title = t('canvas.zoomIn');
    zoomOut.title = t('canvas.zoomOut');
    fitLabel.textContent = t('canvas.fit');
    fitBtn.title = t('canvas.fitHint');
    noteLabel.textContent = t('notes.tool');
    noteBtn.title = t('notes.toolHint');
  };
  labelZoomBar();
  window.addEventListener(LOCALE_CHANGE_EVENT, labelZoomBar);
  const relabelPressures = (): void => {
    if (lastPressures) applyPressures();
  };
  window.addEventListener(LOCALE_CHANGE_EVENT, relabelPressures);

  const selectionListeners = new Set<(nodeId: string | null) => void>();
  let lastSelected: string | null = null;
  const publishInteraction = (): void => {
    if (selectedNodeId !== lastSelected) {
      lastSelected = selectedNodeId;
      for (const listener of selectionListeners) listener(selectedNodeId);
    }
    const state = getGameState();
    state.canvasInteraction = {
      mode: linkingFrom ? 'linking' : dragNodeId ? 'dragging' : selectedEdgeId ? 'edgeSelected' : 'idle',
      hoverComponentId: null,
      linkingFromId: linkingFrom,
      selectedEdgeId,
      previewActive: Boolean(linkingFrom),
      reconnectEnd: null,
    };
    (state as GameStateWithPressure).pressures = lastPressures;
    (state as GameStateWithPressure).latencyMs = lastLatencyMs;
    (state as GameStateWithPressure).pressureReasons = lastPressureReasons;
  };

  let lastPressures: Record<string, PressureLevel> | null = null;
  let lastLatencyMs: Record<string, number> | null = null;
  let lastEdgeRps: Record<string, number> | null = null;
  let lastPressureReasons: Record<string, string> | null = null;

  const history = createGraphHistory<CanvasSnapshot>();
  const snapshot = (): CanvasSnapshot => ({ graph, notes: notesLayer.getNotes() });
  let historyVersion = 0;
  let wasDragging = false;
  let syncHistoryButtons = (): void => undefined;

  const persist = (options: { recordHistory?: boolean } = {}): void => {
    graph = normalizeGraph(graph);
    if (options.recordHistory) {
      history.push(snapshot());
      historyVersion += 1;
    }
    if (getSession()) {
      setSessionGraph(graph);
    }
    const state = getGameState();
    state.graph = graph;
    publishInteraction();
    applyPressures();
    renderEdges();
    syncHistoryButtons();
  };

  const updateNode = (
    id: string,
    fn: (n: ComponentNode) => ComponentNode,
    options: { recordHistory?: boolean } = {},
  ): void => {
    graph = {
      ...graph,
      nodes: graph.nodes.map((n) => (n.id === id ? fn(n) : n)),
    };
    const node = graph.nodes.find((n) => n.id === id);
    const card = cards.get(id);
    if (node && card) {
      card.sync(node);
      placeCard(id, node);
    }
    persist({ recordHistory: options.recordHistory ?? true });
  };

  const applyHistorySnapshot = (next: CanvasSnapshot): void => {
    graph = normalizeGraph({ ...next.graph, simulation: graph.simulation });
    remountCards();
    notesLayer.setNotes(next.notes);
    persistNotes(next.notes);
    persist({ recordHistory: false });
  };

  const performUndo = (): boolean => {
    const prev = history.undo();
    if (!prev) {
      return false;
    }
    historyVersion += 1;
    applyHistorySnapshot(prev);
    return true;
  };

  const performRedo = (): boolean => {
    const next = history.redo();
    if (!next) {
      return false;
    }
    historyVersion += 1;
    applyHistorySnapshot(next);
    return true;
  };

  const historyBar = document.createElement('div');
  historyBar.className = 'sdq-blueprint-history';
  historyBar.setAttribute('data-testid', 'canvas-history');
  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.setAttribute('data-testid', 'canvas-undo');
  undoBtn.textContent = t('undo.label');
  const redoBtn = document.createElement('button');
  redoBtn.type = 'button';
  redoBtn.setAttribute('data-testid', 'canvas-redo');
  redoBtn.textContent = t('redo.label');
  historyBar.append(undoBtn, redoBtn);
  root.append(historyBar);

  syncHistoryButtons = (): void => {
    historyBar.classList.add('sdq-blueprint-history--visible');
    undoBtn.title = t('undo.shortcut');
    redoBtn.title = t('redo.shortcut');
    undoBtn.disabled = !history.canUndo();
    redoBtn.disabled = !history.canRedo();
  };

  undoBtn.addEventListener('click', () => {
    performUndo();
  });
  redoBtn.addEventListener('click', () => {
    performRedo();
  });

  const applyChaosHighlight = (chaos: ChaosContext | null): void => {
    const def = chaos ? getChaosEvent(chaos.eventId) : undefined;
    root.classList.toggle('sdq-blueprint--chaos', Boolean(chaos && def && graph.nodes.length > 0));
    if (chaos && def) {
      root.dataset.chaosEvent = chaos.eventId;
    } else {
      delete root.dataset.chaosEvent;
    }
    if (!chaos || !def || graph.nodes.length === 0) {
      for (const card of cards.values()) {
        card.setChaos(null);
      }
      return;
    }
    const effects = resolveChaosEffects(normalizeGraph(graph), chaos);
    const eventLabel = getLocale() === 'pt-BR' ? def.labelPt : def.labelEn;
    for (const [id, card] of cards) {
      const capacity = effects.capacityMultiplierByNode[id] ?? 1;
      const affected =
        capacity < 1 ||
        (effects.serviceMultiplierByNode[id] ?? 1) > 1 ||
        (effects.errorRateByNode[id] ?? 0) > 0 ||
        effects.targetNodeId === id;
      card.setChaos(
        affected
          ? { eventLabel, severity: capacity <= 0 ? 'down' : 'degraded', target: effects.targetNodeId === id }
          : null,
      );
    }
  };

  let pressureSource: ((graph: ArchitectureGraph) => SimulationEvaluation | null) | null = null;
  const applyPressures = (): void => {
    const sim = graph.simulation ?? DEFAULT_SIMULATION;
    const gameState = getGameState();
    const chaos =
      gameState.activeChaosEvent != null
        ? {
            eventId: gameState.activeChaosEvent,
            targetNodeId: gameState.chaosTargetNodeId ?? undefined,
          }
        : null;
    applyChaosHighlight(chaos);
    const sourced = pressureSource && graph.nodes.length > 0 ? pressureSource(graph) : null;
    if (!sim.running && !chaos && !sourced) {
      lastPressures = null;
      lastLatencyMs = null;
      lastEdgeRps = null;
      lastPressureReasons = null;
      for (const card of cards.values()) {
        card.setPressure(null);
      }
      const state = getGameState();
      (state as GameStateWithPressure).pressures = null;
      (state as GameStateWithPressure).latencyMs = null;
      (state as GameStateWithPressure).pressureReasons = null;
      (state as GameStateWithPressure).backingUp = null;
      (state as GameStateWithPressure).atPace = null;
      publishFx({ kind: 'sim.stopped' });
      return;
    }
    const result = sourced ?? evaluateSimulation(ultimatumOptionsInert ? ultimatumRulesGraph(graph) : graph, chaos);
    lastPressures = result.nodes;
    lastLatencyMs = result.latencyMs;
    lastEdgeRps = result.edgeRps;
    lastPressureReasons = result.reasons;
    /* motivo do motor no idioma de quem joga (AD-133): código + parâmetros, texto só aqui */
    const locale = getLocale();
    const reasonText = (id: string): string | null => {
      const code = result.reasonCodes?.[id];
      return code ? engineReasonText(code, locale) : result.reasons[id] ?? null;
    };
    const errorRate = chaos && graph.nodes.length > 0 ? resolveChaosEffects(normalizeGraph(graph), chaos).errorRateByNode : {};
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    for (const [id, card] of cards) {
      const level = result.nodes[id] ?? 'ok';
      const rt = result.runtime[id];
      const node = byId.get(id);
      const source = node ? isTrafficSource(node.type) : false;
      const offered = rt ? rt.servedRps + rt.droppedRps + (rt.waitingRps ?? 0) : 0;
      const refused = rt && offered > 0 ? rt.droppedRps / offered : 0;
      const failing = errorRate[id] ?? 0;
      card.setPressure(
        level,
        result.latencyMs[id] ?? null,
        reasonText(id),
        rt
          ? {
              inRps: offered,
              outRps: rt.servedRps,
              success: Math.max(0, (1 - refused) * (1 - failing)),
              utilization: rt.utilization,
              source,
              refused,
              failing,
              backlogLagSeconds: result.backingUp?.includes(id) ? rt.queueLagSeconds : null,
              busy: result.atPace?.includes(id) ?? false,
            }
          : null,
      );
    }
    if (sim.running || sourced) {
      publishFx({
        kind: 'sim.tick',
        edgeRps: result.edgeRps,
        nodes: graph.nodes.map((n) => {
          const rt = result.runtime[n.id];
          const offered = rt ? rt.servedRps + rt.droppedRps : 0;
          return {
            id: n.id,
            label: n.label,
            utilization: rt?.utilization ?? 0,
            droppedRps: rt?.droppedRps ?? 0,
            refused: rt && offered > 0 ? rt.droppedRps / offered : 0,
            reason: reasonText(n.id),
            down: cards.get(n.id)?.root.dataset.chaos === 'down',
            busy: result.atPace?.includes(n.id) ?? false,
          };
        }),
      });
    } else {
      publishFx({ kind: 'sim.stopped' });
    }
    const state = getGameState();
    (state as GameStateWithPressure).pressures = lastPressures;
    (state as GameStateWithPressure).latencyMs = lastLatencyMs;
    (state as GameStateWithPressure).pressureReasons = lastPressureReasons;
    (state as GameStateWithPressure).hotReadPath = result.hotReadPath;
    (state as GameStateWithPressure).backingUp = result.backingUp ?? [];
    (state as GameStateWithPressure).atPace = result.atPace ?? [];
  };

  const renderEdges = (): void => {
    const endpoints: Record<string, EdgeEndpoints> = {};
    const pairStatus: Record<string, ConnectionPairStatus> = {};
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    for (const edge of graph.edges) {
      const fromCard = cards.get(edge.from)?.root;
      const toCard = cards.get(edge.to)?.root;
      if (!fromCard || !toCard) {
        continue;
      }
      endpoints[edge.id] = edgeAnchors(cardBox(fromCard), cardBox(toCard), { vertical });
      const fromNode = byId.get(edge.from);
      const toNode = byId.get(edge.to);
      if (fromNode && toNode) {
        pairStatus[edge.id] = assessConnectionPair(fromNode.type, toNode.type).status;
      }
    }
    const sim = graph.simulation ?? DEFAULT_SIMULATION;
    edgeLayer.setSelected(selectedEdgeId);
    const obstacles = [...cards.values()].map((c) => cardBox(c.root));
    edgeLayer.sync(graph.edges, endpoints, sim.running, sim.speed, pairStatus, lastEdgeRps, obstacles);
    placeTray();
    notesLayer.layout();
  };

  /** The selected card's tray goes where it covers no neighbour (below, above, or to the right). */
  const placeTray = (): void => {
    const card = selectedNodeId ? cards.get(selectedNodeId) : undefined;
    if (!card) return;
    const others = [...cards.entries()].filter(([id]) => id !== selectedNodeId).map(([, c]) => cardBox(c.root));
    card.root.dataset.tray = traySide(cardBox(card.root), others, { w: 0, h: 48, gap: 9 });
  };

  const placeCard = (id: string, node: ComponentNode): void => {
    const card = cards.get(id);
    if (!card) return;
    const p = toView(node.position);
    card.root.style.left = `${p.x}px`;
    card.root.style.top = `${p.y}px`;
  };

  farChange.current = () => {
    fitNodeLabels(cards.values());
    renderEdges();
  };
  /* as fontes do Grimório chegam depois do primeiro desenho: mede os nomes de novo com a métrica certa (AD-128) */
  const onFontsDone = (): void => {
    if (fitNodeLabels(cards.values(), { force: true })) renderEdges();
  };
  document.fonts?.addEventListener?.('loadingdone', onFontsDone);

  /* ── notas do canvas (AD-126): fora do grafo, entram no desfazer junto com ele ── */
  let notesToSession = true;
  const noteMarkerListeners = new Set<(noteId: string) => void>();
  const persistNotes = (notes: readonly CanvasNote[]): void => {
    if (notesToSession && getSession()) setSessionNotes(notes);
    getGameState().notes = notes.map((n) => ({ ...n, anchor: { ...n.anchor } }));
  };
  const nodeBoxes = (): Map<string, Box> => new Map([...cards.entries()].map(([id, c]) => [id, cardBox(c.root)]));
  const edgeMids = (): Map<string, Point> => {
    const out = new Map<string, Point>();
    for (const edge of graph.edges) {
      const a = cards.get(edge.from)?.root;
      const b = cards.get(edge.to)?.root;
      if (!a || !b) continue;
      const ba = cardBox(a);
      const bb = cardBox(b);
      out.set(edge.id, { x: (ba.x + ba.w / 2 + bb.x + bb.w / 2) / 2, y: (ba.y + ba.h / 2 + bb.y + bb.h / 2) / 2 });
    }
    return out;
  };
  let revealWorldBox: (box: { x: number; y: number; w: number; h: number }) => void = () => undefined;
  const notesLayer = createNotesLayer({
    world,
    reveal: (box) => revealWorldBox(box),
    nodeBoxes,
    edgeMids,
    toView,
    toModel: (p) => toModel(p),
    getScale: () => scale,
    isLocked: () => locked,
    onChange: (notes, { recordHistory }) => {
      persistNotes(notes);
      if (recordHistory) {
        history.push(snapshot());
        historyVersion += 1;
        syncHistoryButtons();
      }
    },
    onSelect: (id) => {
      if (!id) return;
      if (selectedNodeId || selectedEdgeId) {
        selectedNodeId = null;
        selectedEdgeId = null;
        popover.close();
        intentPopover.close();
        for (const c of cards.values()) c.setSelected(false);
        renderEdges();
        publishInteraction();
      }
    },
    onMarker: (id) => {
      for (const listener of noteMarkerListeners) listener(id);
    },
  });
  let lastNoteScale = scale;
  noteZoomChange.current = (next) => {
    if (!locked || Math.abs(next - lastNoteScale) < 0.001) return;
    lastNoteScale = next;
    notesLayer.layout();
  };
  /** Nota solta: espera um clique (ou toque) no canvas vazio. */
  let notePlacing = false;
  /** Peça clicada com a ferramenta Nota: o mesmo toque não vira arrasto. */
  let noteClickNodeId: string | null = null;
  const noteHint = document.createElement('div');
  noteHint.className = 'sdq-blueprint-link-hint';
  noteHint.setAttribute('data-testid', 'note-place-hint');
  noteHint.setAttribute('role', 'status');
  noteHint.hidden = true;
  const noteHintText = document.createElement('span');
  const noteHintCancel = document.createElement('button');
  noteHintCancel.type = 'button';
  noteHintCancel.className = 'sdq-btn sdq-btn--primary sdq-blueprint-link-hint__cancel';
  noteHintCancel.setAttribute('data-testid', 'note-place-cancel');
  noteHint.append(noteHintText, noteHintCancel);
  document.body.append(noteHint);
  const setNotePlacing = (on: boolean): void => {
    notePlacing = on && !locked;
    noteHint.hidden = !notePlacing;
    root.classList.toggle('sdq-blueprint--placing-note', notePlacing);
    if (notePlacing) {
      noteHintText.textContent = t(coarsePointer() ? 'notes.placeHintTouch' : 'notes.placeHint');
      noteHintCancel.textContent = t('canvas.linkCancel');
    }
    const state = getGameState();
    state.canvasView = { ...state.canvasView, notePlacing } as typeof state.canvasView;
  };
  noteHintCancel.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  noteHintCancel.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setNotePlacing(false);
  });
  const addNote = (anchor: CanvasNoteAnchor): string | null => {
    if (locked) return null;
    setNotePlacing(false);
    return notesLayer.add(anchor);
  };
  /** Nota já presa à peça ou conexão (a primeira, se um desenho antigo tiver mais de uma). */
  const noteOn = (kind: 'node' | 'edge', id: string): CanvasNote | undefined =>
    notesLayer.getNotes().find((n) => n.anchor.kind === kind && n.anchor.id === id);
  const notesFull = (): boolean => {
    if (notesLayer.getNotes().length < 40) return false;
    showAppNotice(document.body, t('notes.full'), { testId: 'notes-full', closeLabel: t('config.close'), timeoutMs: 6000 });
    return true;
  };
  /** AD-168: uma nota por peça ou conexão; se ela já tem, abre a edição dessa em vez de criar outra. */
  const openOrAddNote = (kind: 'node' | 'edge', id: string): void => {
    if (locked) return;
    const existing = noteOn(kind, id);
    if (existing) {
      setNotePlacing(false);
      notesLayer.edit(existing.id);
      return;
    }
    if (notesFull()) return;
    addNote({ kind, id });
  };
  const startNote = (): void => {
    if (locked) return;
    if (selectedNodeId) {
      openOrAddNote('node', selectedNodeId);
      return;
    }
    if (selectedEdgeId) {
      const edgeId = selectedEdgeId;
      intentPopover.close();
      openOrAddNote('edge', edgeId);
      return;
    }
    if (notesFull()) return;
    setNotePlacing(!notePlacing);
  };
  /** Ao apagar uma conexão, a nota dela fica solta onde estava. */
  const detachEdgeNotes = (edgeId: string): void => {
    const edge = graph.edges.find((e) => e.id === edgeId);
    const a = graph.nodes.find((n) => n.id === edge?.from)?.position;
    const b = graph.nodes.find((n) => n.id === edge?.to)?.position;
    const current = notesLayer.getNotes();
    if (!a || !b || !current.some((n) => n.anchor.kind === 'edge' && n.anchor.id === edgeId)) return;
    const next = detachNotesFromNode(current, '', [edgeId], { x: (a.x + b.x) / 2 + 100, y: (a.y + b.y) / 2 + 140 });
    notesLayer.setNotes(next);
    persistNotes(next);
  };

  const remountCards = (): void => {
    for (const card of cards.values()) {
      card.destroy();
    }
    cards.clear();
    for (const node of graph.nodes) {
      addCard(node, false);
    }
    fitNodeLabels(cards.values());
    applyPressures();
    renderEdges();
  };

  let configHandler: ((id: string) => void) | null = null;
  const openNodeDetails = (id: string): void => {
    if (configHandler) {
      selectNode(id);
      configHandler(id);
      return;
    }
    selectedNodeId = id;
    selectedEdgeId = null;
    intentPopover.close();
    for (const [cid, c] of cards) {
      c.setSelected(cid === id);
    }
    const n = graph.nodes.find((x) => x.id === id);
    const card = cards.get(id);
    if (n && card) {
      popover.open(n, card.root.getBoundingClientRect());
    }
    renderEdges();
    publishInteraction();
  };

  let deleteNotice: HTMLElement | null = null;
  let deleteGuard: ((node: ComponentNode, after: ArchitectureGraph) => string | null) | null = null;
  const selectNode = (id: string | null): void => {
    selectedNodeId = id && graph.nodes.some((n) => n.id === id) ? id : null;
    selectedEdgeId = null;
    intentPopover.close();
    popover.close();
    for (const [cid, c] of cards) c.setSelected(cid === selectedNodeId);
    renderEdges();
    publishInteraction();
  };

  const deleteNodeById = (id: string): void => {
    const removed = graph.nodes.find((n) => n.id === id);
    if (!removed) return;
    const after: ArchitectureGraph = {
      ...graph,
      nodes: graph.nodes.filter((n) => n.id !== id),
      edges: graph.edges.filter((e) => e.from !== id && e.to !== id),
    };
    const refusal = deleteGuard?.(removed, after) ?? null;
    if (refusal) {
      deleteNotice?.remove();
      deleteNotice = showAppNotice(document.body, refusal, {
        testId: 'node-delete-blocked',
        closeLabel: t('config.close'),
        timeoutMs: 8000,
      });
      return;
    }
    const notesBefore = notesLayer.getNotes();
    const removedEdges = graph.edges.filter((e) => e.from === id || e.to === id).map((e) => e.id);
    if (notesBefore.some((n) => (n.anchor.kind === 'node' && n.anchor.id === id) || (n.anchor.kind === 'edge' && removedEdges.includes(n.anchor.id)))) {
      const next = detachNotesFromNode(notesBefore, id, removedEdges, removed.position);
      notesLayer.setNotes(next);
      persistNotes(next);
    }
    graph = after;
    cards.get(id)?.destroy();
    cards.delete(id);
    if (selectedNodeId === id) {
      selectedNodeId = null;
      popover.close();
    }
    if (linkingFrom === id) {
      setLinking(null);
    }
    persist({ recordHistory: true });
    const versionAtDelete = historyVersion;
    deleteNotice?.remove();
    const undo = document.createElement('button');
    undo.type = 'button';
    undo.className = 'sdq-btn sdq-node-deleted__undo';
    undo.setAttribute('data-testid', 'node-deleted-undo');
    undo.textContent = t('undo.label');
    deleteNotice = showAppNotice(document.body, tReplace('node.deleted', { name: removed.label }), {
      testId: 'node-deleted-notice',
      closeLabel: t('config.close'),
      timeoutMs: 8000,
      body: undo,
    });
    const notice = deleteNotice;
    undo.addEventListener('click', () => {
      if (historyVersion === versionAtDelete) performUndo();
      notice.remove();
    });
  };

  const addCard = (node: ComponentNode, fit = true): void => {
    const card = createNodeCard(node, {
      onSelect: (id) => {
        if (linkingFrom && linkingFrom !== id) {
          completeLinkTo(id);
          return;
        }
        /* AD-168: no link só-leitura, a peça com nota abre o leitor nela */
        const pinned = locked ? noteOn('node', id) : undefined;
        if (pinned) for (const listener of noteMarkerListeners) listener(pinned.id);
        const noting = notePlacing && !locked;
        notesLayer.select(null);
        selectedNodeId = id;
        selectedEdgeId = null;
        intentPopover.close();
        popover.close();
        for (const [cid, c] of cards) {
          c.setSelected(cid === id);
        }
        renderEdges();
        publishInteraction();
        /* ferramenta Nota ativa: clicar na peça prende a nota nela (como na conexão), sem arrastar */
        if (noting) {
          noteClickNodeId = id;
          openOrAddNote('node', id);
        }
      },
      onOpenDetails: (id) => {
        openNodeDetails(id);
      },
      onReplicasChange: (id, replicas) => {
        if (locked) return;
        updateNode(id, (n) => ({ ...n, replicas }));
      },
      onDragStart: (id, ev) => {
        if (noteClickNodeId === id) {
          noteClickNodeId = null;
          return;
        }
        if (linkingFrom || locked || pinch) {
          return;
        }
        dragNodeId = id;
        const n = graph.nodes.find((x) => x.id === id);
        if (!n) {
          return;
        }
        const rect = root.getBoundingClientRect();
        const worldX = (ev.clientX - rect.left - panX) / scale;
        const worldY = (ev.clientY - rect.top - panY) / scale;
        const at = toView(n.position);
        dragOffset = { x: worldX - at.x, y: worldY - at.y };
        try {
          card.root.setPointerCapture(ev.pointerId);
        } catch {
          // Some test environments lack pointer capture
        }
      },
      onOutHandleDown: (id, ev) => {
        ev.stopPropagation();
        if (locked) return;
        setLinking(id, ev.pointerType === 'touch' || ev.pointerType === 'pen');
        linkGesture = {
          pointerId: ev.pointerId,
          x: ev.clientX,
          y: ev.clientY,
          moved: false,
        };
        updateLinkPreview(ev.clientX, ev.clientY);
      },
    });
    world.append(card.root);
    cards.set(node.id, card);
    placeCard(node.id, node);
    if (fit) fitNodeLabels([card]);
  };

  const canConnect = (from: string, to: string): boolean => {
    if (from === to) {
      return false;
    }
    if (graph.edges.some((e) => e.from === from && e.to === to)) {
      return false;
    }
    const fromNode = graph.nodes.find((n) => n.id === from);
    const toNode = graph.nodes.find((n) => n.id === to);
    if (!fromNode || !toNode) {
      return false;
    }
    return assessConnectionPair(fromNode.type, toNode.type).status !== 'invalid';
  };

  const clientToWorld = (clientX: number, clientY: number): { x: number; y: number } => {
    const rect = root.getBoundingClientRect();
    return {
      x: (clientX - rect.left - panX) / scale,
      y: (clientY - rect.top - panY) / scale,
    };
  };

  const updateLinkPreview = (clientX: number, clientY: number): void => {
    if (!linkingFrom) {
      edgeLayer.setPreview(null);
      return;
    }
    const fromCard = cards.get(linkingFrom)?.root;
    if (!fromCard) {
      edgeLayer.setPreview(null);
      return;
    }
    const from = cardAnchor(fromCard, vertical).out;
    const el =
      typeof document.elementFromPoint === 'function'
        ? (document.elementFromPoint(clientX, clientY) as HTMLElement | null)
        : null;
    const targetNode = el?.closest('.sdq-node') as HTMLElement | null;
    const toId = targetNode?.dataset.nodeId;
    if (toId && toId !== linkingFrom) {
      const toCard = cards.get(toId)?.root;
      const fromNode = graph.nodes.find((n) => n.id === linkingFrom);
      const toNode = graph.nodes.find((n) => n.id === toId);
      if (toCard && fromNode && toNode) {
        let status = assessConnectionPair(fromNode.type, toNode.type).status;
        if (graph.edges.some((e) => e.from === linkingFrom && e.to === toId)) {
          status = 'invalid';
        }
        edgeLayer.setPreview(from, cardAnchor(toCard, vertical).in, status);
        return;
      }
    }
    edgeLayer.setPreview(from, clientToWorld(clientX, clientY), 'ok');
  };

  const completeLinkTo = (toId: string): boolean => {
    if (!linkingFrom || !canConnect(linkingFrom, toId)) {
      return false;
    }
    const toNode = graph.nodes.find((n) => n.id === toId);
    const edge: ConnectionEdge = {
      id: nextId('edge'),
      from: linkingFrom,
      to: toId,
      direction: 'forward',
      label: toNode ? defaultLabelForDestination(toNode.type) : 'REQ',
    };
    graph = { ...graph, edges: [...graph.edges, edge] };
    persist({ recordHistory: true });
    publishFx({ kind: 'edge.created', edgeId: edge.id, from: edge.from, to: edge.to });
    setLinking(null);
    return true;
  };

  const onPointerMove = (ev: PointerEvent): void => {
    if (touches.has(ev.pointerId)) {
      touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pinch && touches.size >= 2) {
        const [a, b] = [...touches.values()];
        const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        const rect = root.getBoundingClientRect();
        const midX = (a!.x + b!.x) / 2 - rect.left;
        const midY = (a!.y + b!.y) / 2 - rect.top;
        scale = clampZoom(pinch.scale * (dist / Math.max(1, pinch.dist)));
        panX = midX - pinch.worldX * scale;
        panY = midY - pinch.worldY * scale;
        applyTransform();
        return;
      }
    }
    if (linkGesture && ev.pointerId === linkGesture.pointerId) {
      const dx = ev.clientX - linkGesture.x;
      const dy = ev.clientY - linkGesture.y;
      if (dx * dx + dy * dy > 100) {
        linkGesture.moved = true;
      }
    }
    if (linkingFrom) {
      updateLinkPreview(ev.clientX, ev.clientY);
    }
    if (dragNodeId) {
      wasDragging = true;
      const rect = root.getBoundingClientRect();
      const worldX = (ev.clientX - rect.left - panX) / scale - dragOffset.x;
      const worldY = (ev.clientY - rect.top - panY) / scale - dragOffset.y;
      updateNode(
        dragNodeId,
        (n) => ({
          ...n,
          position: toModel({ x: worldX, y: worldY }),
        }),
        { recordHistory: false },
      );
      return;
    }
    if (panning) {
      panX = panStart.panX + (ev.clientX - panStart.x);
      panY = panStart.panY + (ev.clientY - panStart.y);
      applyTransform();
    }
  };

  const tryCompleteLink = (clientX: number, clientY: number): boolean => {
    if (!linkingFrom) {
      return false;
    }
    const el =
      typeof document.elementFromPoint === 'function'
        ? (document.elementFromPoint(clientX, clientY) as HTMLElement | null)
        : null;
    const targetNode = el?.closest('.sdq-node') as HTMLElement | null;
    const toId = targetNode?.dataset.nodeId;
    if (toId) {
      return completeLinkTo(toId);
    }
    return false;
  };

  const onPointerUp = (ev: PointerEvent): void => {
    const tap = bgTap;
    bgTap = null;
    if (touches.delete(ev.pointerId) && touches.size < 2 && pinch) {
      pinch = null;
      panning = false;
      root.classList.remove('sdq-blueprint--panning');
      return;
    }
    root.classList.remove('sdq-blueprint--panning');
    if (linkingFrom && linkGesture && ev.pointerId === linkGesture.pointerId) {
      if (linkGesture.moved) {
        tryCompleteLink(ev.clientX, ev.clientY);
        // Keep linking armed on failed drop so the player can retry or cancel.
        linkGesture = null;
        if (linkingFrom) {
          updateLinkPreview(ev.clientX, ev.clientY);
        }
      } else {
        // Tap on out-handle: keep armed for a second tap on the target node.
        linkGesture = null;
        updateLinkPreview(ev.clientX, ev.clientY);
      }
      if (wasDragging) {
        history.push(snapshot());
        syncHistoryButtons();
        wasDragging = false;
      }
      dragNodeId = null;
      panning = false;
      return;
    }

    if (linkingFrom) {
      // Second-tap completion is handled in onSelect via completeLinkTo.
      const linked = tryCompleteLink(ev.clientX, ev.clientY);
      // A tap on empty canvas cancels; a pan (finger moved) keeps the connection armed.
      if (!linked && tap && tap.pointerId === ev.pointerId && Math.hypot(ev.clientX - tap.x, ev.clientY - tap.y) < 10) {
        setLinking(null);
      }
    }
    if (wasDragging) {
      history.push(snapshot());
      syncHistoryButtons();
      wasDragging = false;
    }
    dragNodeId = null;
    panning = false;
  };

  const onPaletteDrop = (ev: Event): void => {
    const detail = (ev as CustomEvent<PaletteDropDetail>).detail;
    if (!detail || locked) {
      return;
    }
    const rect = root.getBoundingClientRect();
    const anchor = detail.source === 'tap' && addHerePoint ? addHerePoint : { x: detail.clientX, y: detail.clientY };
    if (detail.source === 'tap') addHerePoint = null;
    let x = (anchor.x - rect.left - panX) / scale - NODE_BOX.w / 2;
    let y = (anchor.y - rect.top - panY) / scale - NODE_BOX.h / 2;
    if (detail.source === 'tap') {
      const occupied = [...cards.values()].map((c) => cardBox(c.root));
      const free = findFreePosition(occupied, { x: Math.max(0, x), y: Math.max(0, y) });
      x = free.x;
      y = free.y;
    }
    const node = buildNewNode(detail.type, toModel({ x, y }), nextId('node'));
    graph = { ...graph, nodes: [...graph.nodes, node] };
    addCard(node);
    persist({ recordHistory: true });
    publishFx({ kind: 'node.summoned', nodeId: node.id });
  };

  const startPan = (ev: PointerEvent): void => {
    panning = true;
    panStart = { x: ev.clientX, y: ev.clientY, panX, panY };
    root.classList.add('sdq-blueprint--panning');
  };
  root.addEventListener(
    'pointerdown',
    (ev) => {
      if (ev.pointerType === 'touch') {
        touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (touches.size === 2) {
          ev.preventDefault();
          ev.stopPropagation();
          dragNodeId = null;
          wasDragging = false;
          panning = false;
          if (linkGesture) setLinking(null);
          bgTap = null;
          const [a, b] = [...touches.values()];
          const rect = root.getBoundingClientRect();
          const midX = (a!.x + b!.x) / 2 - rect.left;
          const midY = (a!.y + b!.y) / 2 - rect.top;
          pinch = {
            dist: Math.hypot(a!.x - b!.x, a!.y - b!.y),
            worldX: (midX - panX) / scale,
            worldY: (midY - panY) / scale,
            scale,
          };
        }
        return;
      }
      if (ev.button === 1 || (spaceHeld && ev.button === 0)) {
        ev.preventDefault();
        ev.stopPropagation();
        startPan(ev);
      }
    },
    { capture: true },
  );
  root.addEventListener('pointerdown', (ev) => {
    if ((ev.target as HTMLElement).closest('.sdq-node') || (ev.target as HTMLElement).closest('.sdq-blueprint-zoom')) {
      return;
    }
    if ((ev.target as HTMLElement).closest('[data-edge-id]')) {
      return;
    }
    if (notePlacing && (ev.button === 0 || ev.pointerType === 'touch') && !locked) {
      ev.preventDefault();
      const p = clientToWorld(ev.clientX, ev.clientY);
      const at = toModel({ x: p.x - 20, y: p.y - 20 });
      addNote({ kind: 'free', x: Math.round(at.x), y: Math.round(at.y) });
      return;
    }
    if (ev.button === 0 || ev.button === 1 || ev.pointerType === 'touch') {
      notesLayer.select(null);
      ev.preventDefault();
      startPan(ev);
      popover.close();
      intentPopover.close();
      selectedNodeId = null;
      selectedEdgeId = null;
      bgTap = linkingFrom ? { pointerId: ev.pointerId, x: ev.clientX, y: ev.clientY } : null;
      for (const c of cards.values()) {
        c.setSelected(false);
      }
      renderEdges();
      publishInteraction();
    }
  });

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  root.addEventListener(PALETTE_DROP_EVENT, onPaletteDrop as EventListener);

  /* ── touch gestures (MOBILE.md §3): double tap frames, long press opens a menu ── */
  const reducedMotion = (): boolean =>
    motionChoice() ??
    (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const ctxMenu = document.createElement('div');
  ctxMenu.className = 'sdq-ctx-menu';
  ctxMenu.setAttribute('role', 'menu');
  ctxMenu.setAttribute('data-testid', 'canvas-context-menu');
  ctxMenu.hidden = true;
  document.body.append(ctxMenu);
  const closeCtx = (): void => {
    ctxMenu.hidden = true;
    ctxMenu.replaceChildren();
  };
  const openCtx = (clientX: number, clientY: number, items: Array<{ id: string; label: string; danger?: boolean; run: () => void }>): void => {
    ctxMenu.replaceChildren(
      ...items.map((item) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.setAttribute('data-testid', `canvas-ctx-${item.id}`);
        if (item.danger) b.dataset.danger = 'true';
        b.textContent = item.label;
        b.addEventListener('click', () => {
          closeCtx();
          item.run();
        });
        return b;
      }),
    );
    ctxMenu.setAttribute('aria-label', t(items.some((i) => i.id === 'duplicate') ? 'canvas.ctx.nodeLabel' : 'canvas.ctx.canvasLabel'));
    ctxMenu.hidden = false;
    const w = ctxMenu.offsetWidth || 200;
    const h = ctxMenu.offsetHeight || items.length * 46 + 12;
    ctxMenu.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, clientX - w / 2))}px`;
    ctxMenu.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, clientY + 12))}px`;
    ctxMenu.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  };
  const duplicateNode = (id: string): void => {
    const n = graph.nodes.find((x) => x.id === id);
    const card = cards.get(id);
    if (!n || !card || locked) return;
    const box = cardBox(card.root);
    const occupied = [...cards.values()].map((c) => cardBox(c.root));
    const free = findFreePosition(occupied, { x: box.x + 24, y: box.y + box.h + 64 }, { w: box.w, h: box.h });
    const copy: ComponentNode = { ...n, id: nextId('node'), label: n.label, position: toModel(free) };
    graph = { ...graph, nodes: [...graph.nodes, copy] };
    addCard(copy);
    persist({ recordHistory: true });
    publishFx({ kind: 'node.summoned', nodeId: copy.id });
    selectNode(copy.id);
  };
  const nodeMenu = (id: string, x: number, y: number): void => {
    selectNode(id);
    openCtx(x, y, [
      { id: 'configure', label: t('canvas.ctx.configure'), run: () => openNodeDetails(id) },
      ...(locked
        ? []
        : [
            { id: 'duplicate', label: t('canvas.ctx.duplicate'), run: () => duplicateNode(id) },
            { id: 'link', label: t('canvas.ctx.link'), run: () => setLinking(id, true) },
            { id: 'delete', label: t('canvas.ctx.delete'), danger: true, run: () => deleteNodeById(id) },
          ]),
    ]);
  };
  const canvasMenu = (x: number, y: number): void => {
    openCtx(x, y, [
      ...(locked
        ? []
        : [
            {
              id: 'add-here',
              label: t('canvas.ctx.addHere'),
              run: () => {
                addHerePoint = { x, y };
                root.dispatchEvent(new CustomEvent(CANVAS_ADD_HERE_EVENT, { detail: { clientX: x, clientY: y } }));
              },
            },
          ]),
      { id: 'fit', label: t('canvas.fit'), run: () => fitToView() },
    ]);
  };
  let press: { id: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
  let lastTap: { t: number; x: number; y: number } | null = null;
  const cancelPress = (): void => {
    if (press) clearTimeout(press.timer);
    press = null;
  };
  root.addEventListener(
    'pointerdown',
    (ev) => {
      if (!ctxMenu.hidden) closeCtx();
      if (ev.pointerType !== 'touch') return;
      cancelPress();
      if (touches.size > 1) return;
      const target = ev.target as HTMLElement;
      if (target.closest('button, [data-handle], .sdq-blueprint-zoom, [data-edge-id], .sdq-note, .sdq-note-marker')) return;
      const nodeId = (target.closest('.sdq-node') as HTMLElement | null)?.dataset.nodeId ?? null;
      const { clientX: x, clientY: y } = ev;
      if (!nodeId) {
        const now = ev.timeStamp;
        if (lastTap && now - lastTap.t < 320 && Math.hypot(x - lastTap.x, y - lastTap.y) < 24) {
          lastTap = null;
          fitToView();
          return;
        }
        lastTap = { t: now, x, y };
      }
      press = {
        id: ev.pointerId,
        x,
        y,
        timer: setTimeout(() => {
          press = null;
          if (touches.size > 1) return;
          dragNodeId = null;
          wasDragging = false;
          panning = false;
          root.classList.remove('sdq-blueprint--panning');
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(10);
          if (nodeId) nodeMenu(nodeId, x, y);
          else canvasMenu(x, y);
        }, 500),
      };
    },
    { capture: true },
  );
  const onPressMove = (ev: PointerEvent): void => {
    if (press && ev.pointerId === press.id && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 8) cancelPress();
  };
  const onPressEnd = (ev: PointerEvent): void => {
    if (press && ev.pointerId === press.id) cancelPress();
  };
  window.addEventListener('pointermove', onPressMove, { capture: true });
  window.addEventListener('pointerup', onPressEnd, { capture: true });
  window.addEventListener('pointercancel', onPressEnd, { capture: true });
  const onDocDown = (ev: PointerEvent): void => {
    if (!ctxMenu.hidden && !ctxMenu.contains(ev.target as Node) && !root.contains(ev.target as Node)) closeCtx();
  };
  document.addEventListener('pointerdown', onDocDown);

  /* ── orientation and resize: keep the world point at the centre and the zoom (MOBILE.md §4.2) ── */
  let lastSize = { w: root.clientWidth, h: root.clientHeight };
  const viewCenterModel = (w: number, h: number): Point => toModel({ x: (w / 2 - panX) / scale, y: (h / 2 - panY) / scale });
  const selectedOutOfView = (): boolean => {
    const card = selectedNodeId ? cards.get(selectedNodeId) : undefined;
    if (!card) return false;
    const b = cardBox(card.root);
    const x = b.x * scale + panX;
    const y = b.y * scale + panY;
    return x + b.w * scale < 0 || y + b.h * scale < 0 || x > root.clientWidth || y > root.clientHeight;
  };
  const wantVertical = (): boolean =>
    typeof window !== 'undefined' && window.innerWidth > 0 && bandFor(window.innerWidth, window.innerHeight) === 'portrait';
  const syncOrientation = (): void => {
    const next = wantVertical();
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (next === vertical) {
      if (w === lastSize.w && h === lastSize.h) return;
      /* o canvas encolheu logo depois de enquadrar (no celular o dock cresce quando o desenho chega): enquadra de
         novo, senão a última fileira e as alças dela ficavam embaixo do dock */
      const now = typeof performance === 'undefined' ? Date.now() : performance.now();
      if (lastFitAt > 0 && now - lastFitAt < REFIT_AFTER_RESIZE_MS && w > 0 && h > 0) {
        lastSize = { w, h };
        fitToView();
        return;
      }
      if (w > 0 && h > 0 && lastSize.w > 0 && lastSize.h > 0) {
        panX += (w - lastSize.w) / 2;
        panY += (h - lastSize.h) / 2;
      }
    } else {
      const center = lastSize.w > 0 && lastSize.h > 0 ? viewCenterModel(lastSize.w, lastSize.h) : null;
      vertical = next;
      root.classList.toggle('sdq-blueprint--v', vertical);
      root.dataset.flow = vertical ? 'vertical' : 'horizontal';
      for (const n of graph.nodes) placeCard(n.id, n);
      renderEdges();
      if (center && w > 0 && h > 0) {
        const c = toView(center);
        panX = w / 2 - c.x * scale;
        panY = h / 2 - c.y * scale;
      }
    }
    lastSize = { w, h };
    applyTransform();
    if (fitNodeLabels(cards.values())) renderEdges();
    if (selectedOutOfView() && selectedNodeId) revealNode(selectedNodeId);
  };
  vertical = wantVertical();
  root.classList.toggle('sdq-blueprint--v', vertical);
  root.dataset.flow = vertical ? 'vertical' : 'horizontal';
  window.addEventListener('resize', syncOrientation);
  const sizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => syncOrientation()) : null;
  sizeObserver?.observe(root);

  let slideTimer: ReturnType<typeof setTimeout> | null = null;
  /** Centraliza o ponto (mundo do canvas) na área livre do canvas. */
  const revealWorldPoint = (point: { x: number; y: number }): void => {
    const rect = root.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const insets = fitInsets(rect);
    const cx = (insets.left + rect.width - insets.right) / 2;
    const cy = (insets.top + rect.height - insets.bottom) / 2;
    panX = Math.round(cx - point.x * scale);
    panY = Math.round(cy - point.y * scale);
    if (!reducedMotion()) {
      world.classList.add('sdq-blueprint-world--slide');
      if (slideTimer) clearTimeout(slideTimer);
      slideTimer = setTimeout(() => world.classList.remove('sdq-blueprint-world--slide'), 260);
    }
    applyTransform();
  };
  /** Só move a câmera se a caixa (mundo) não cabe inteira na área livre do canvas. */
  revealWorldBox = (box: { x: number; y: number; w: number; h: number }): void => {
    const rect = root.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const insets = fitInsets(rect);
    const left = panX + box.x * scale;
    const top = panY + box.y * scale;
    const right = left + box.w * scale;
    const bottom = top + box.h * scale;
    if (left >= insets.left && top >= insets.top && right <= rect.width - insets.right && bottom <= rect.height - insets.bottom) return;
    revealWorldPoint({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
  };
  const revealNode = (id: string, insets: Partial<Record<'top' | 'right' | 'bottom' | 'left', number>> = {}): void => {
    const card = cards.get(id);
    if (!card) return;
    const b = cardBox(card.root);
    const w = root.clientWidth;
    const h = root.clientHeight;
    const left = insets.left ?? 0;
    const top = insets.top ?? 0;
    const right = Math.max(left + 40, w - (insets.right ?? 0));
    const bottom = Math.max(top + 40, h - (insets.bottom ?? 0));
    panX = Math.round((left + right) / 2 - (b.x + b.w / 2) * scale);
    panY = Math.round((top + bottom) / 2 - (b.y + b.h / 2) * scale);
    if (!reducedMotion()) {
      world.classList.add('sdq-blueprint-world--slide');
      if (slideTimer) clearTimeout(slideTimer);
      slideTimer = setTimeout(() => world.classList.remove('sdq-blueprint-world--slide'), 260);
    }
    applyTransform();
  };

  let shortcutsEnabled = true;

  const setSpaceHeld = (held: boolean): void => {
    spaceHeld = held;
    root.classList.toggle('sdq-blueprint--grab', held);
  };
  const onKeyUp = (ev: KeyboardEvent): void => {
    if (ev.code === 'Space' || ev.key === ' ') setSpaceHeld(false);
  };
  const onBlur = (): void => setSpaceHeld(false);
  const onKeyDown = (ev: KeyboardEvent): void => {
    if (!shortcutsEnabled) {
      return;
    }
    const target = ev.target as HTMLElement;
    const typing = isTypingTarget(ev.target);

    if ((ev.code === 'Space' || ev.key === ' ') && !typing && root.isConnected && !root.closest('[inert]')) {
      const onControl = target instanceof HTMLButtonElement || target.getAttribute?.('role') === 'button';
      if (!onControl) {
        ev.preventDefault();
        if (!ev.repeat) setSpaceHeld(true);
        return;
      }
    }

    if (!typing && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !ev.shiftKey) {
      ev.preventDefault();
      performUndo();
      return;
    }
    if (
      !typing &&
      (ev.ctrlKey || ev.metaKey) &&
      (ev.key.toLowerCase() === 'y' || (ev.key.toLowerCase() === 'z' && ev.shiftKey))
    ) {
      ev.preventDefault();
      performRedo();
      return;
    }

    if (
      (ev.key === 'n' || ev.key === 'N') &&
      canRunKeyShortcut(ev) &&
      !locked &&
      root.isConnected &&
      !root.closest('[inert]') &&
      getSession()?.phase === 'canvas'
    ) {
      ev.preventDefault();
      startNote();
      return;
    }
    /* Ctrl/Cmd+D duplica a peça selecionada (o mesmo do menu de contexto), sem o "favoritos" do navegador */
    if (
      (ev.ctrlKey || ev.metaKey) &&
      !ev.altKey &&
      !ev.shiftKey &&
      ev.key.toLowerCase() === 'd' &&
      selectedNodeId &&
      !typing &&
      !isModalOpen() &&
      !locked &&
      root.isConnected &&
      !root.closest('[inert]')
    ) {
      ev.preventDefault();
      duplicateNode(selectedNodeId);
      return;
    }
    if (ev.key === 'Escape') {
      setNotePlacing(false);
      notesLayer.select(null);
      closeCtx();
      intentPopover.close();
      popover.close();
      setLinking(null);
      selectedEdgeId = null;
      selectedNodeId = null;
      for (const c of cards.values()) {
        c.setSelected(false);
      }
      renderEdges();
      publishInteraction();
      return;
    }
    if (
      ev.key === 'Enter' &&
      !ev.shiftKey &&
      !ev.ctrlKey &&
      !ev.metaKey &&
      selectedNodeId &&
      !typing &&
      !(target instanceof HTMLButtonElement) &&
      !target.closest?.('a, [role="button"], [role="tab"], [role="menu"], [role="dialog"]')
    ) {
      ev.preventDefault();
      openNodeDetails(selectedNodeId);
      return;
    }
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && (selectedNodeId || selectedEdgeId)) {
      if (typing || target.tagName === 'INPUT' || locked) {
        return;
      }
      if (selectedEdgeId) {
        const removedId = selectedEdgeId;
        clearDbIntentRole(removedId);
        detachEdgeNotes(removedId);
        graph = {
          ...graph,
          edges: graph.edges.filter((e) => e.id !== removedId),
        };
        selectedEdgeId = null;
        intentPopover.close();
        persist({ recordHistory: true });
        return;
      }
      if (selectedNodeId) {
        ev.preventDefault();
        deleteNodeById(selectedNodeId);
      }
    }
  };

  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  persist();
  history.push(snapshot());
  syncHistoryButtons();

  const api: BlueprintCanvas = {
    root,
    getGraph: () => graph,
    setGraph(next) {
      graph = normalizeGraph(next);
      remountCards();
      persist({ recordHistory: true });
      if (graph.nodes.length > 0) {
        fitToView();
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => {
            fitToView();
            renderEdges();
          });
        }
      }
    },
    setPressureSource(source) {
      pressureSource = source;
    },
    setUltimatumOptionsInert(inert) {
      ultimatumOptionsInert = inert;
    },
    updateSimulation(partial) {
      graph = {
        ...graph,
        simulation: applySimulationChange(graph.simulation ?? DEFAULT_SIMULATION, partial),
      };
      persist({ recordHistory: false });
    },
    resetHistory() {
      history.clear();
      history.push(snapshot());
      syncHistoryButtons();
    },
    setShortcutsEnabled(enabled) {
      shortcutsEnabled = enabled;
    },
    refreshPressures() {
      applyPressures();
      renderEdges();
    },
    undo: () => performUndo(),
    redo: () => performRedo(),
    onSelectionChange(listener) {
      selectionListeners.add(listener);
      return () => selectionListeners.delete(listener);
    },
    getSelectedNodeId: () => selectedNodeId,
    setNodeReplicas(id, replicas) {
      updateNode(id, (n) => ({ ...n, replicas: Math.max(1, Math.min(MAX_REPLICAS, Math.round(replicas))) }));
    },
    setDeleteGuard: (guard) => {
      deleteGuard = guard;
    },
    deleteNode: (id) => {
      if (!locked) deleteNodeById(id);
    },
    openNodeConfig: (id) => openNodeDetails(id),
    setNodeConfig(id, config) {
      if (!locked) updateNode(id, (n) => ({ ...n, config }));
    },
    setNodeLabel(id, label) {
      const next = label.trim();
      if (!locked && next) updateNode(id, (n) => ({ ...n, label: next }));
    },
    setNodeNotes(id, notes) {
      updateNode(id, (n) => ({ ...n, implementationNotes: notes }));
    },
    setConfigHandler(handler) {
      configHandler = handler;
      if (handler) popover.close();
    },
    revealNode,
    isVertical: () => vertical,
    selectNode(id, opts) {
      selectNode(id);
      const card = id ? cards.get(id) : undefined;
      if (opts?.center && card) {
        const box = cardBox(card.root);
        const rect = root.getBoundingClientRect();
        panX = rect.width / 2 - (box.x + box.w / 2) * scale;
        panY = rect.height / 2 - (box.y + box.h / 2) * scale;
        applyTransform();
      }
    },
    zoomBy,
    zoomAt,
    getZoom: () => scale,
    getView: () => {
      const rect = root.getBoundingClientRect();
      return { scale, panX, panY, width: rect.width, height: rect.height };
    },
    centerOn(x, y) {
      const rect = root.getBoundingClientRect();
      panX = rect.width / 2 - x * scale;
      panY = rect.height / 2 - y * scale;
      applyTransform();
    },
    setLocked(next) {
      locked = next;
      root.classList.toggle('sdq-blueprint--locked', next);
      root.dataset.locked = String(next);
      if (next) {
        setLinking(null);
        setNotePlacing(false);
        dragNodeId = null;
      }
      notesLayer.layout();
      noteBtn.hidden = next;
      applyTransform();
    },
    isLocked: () => locked,
    setNotes(next, opts) {
      notesToSession = opts?.persist !== false;
      notesLayer.setNotes(next);
      persistNotes(notesLayer.getNotes());
    },
    getNotes: () => notesLayer.getNotes(),
    startNote,
    addNote,
    onNoteMarker(listener) {
      noteMarkerListeners.add(listener);
      return () => noteMarkerListeners.delete(listener);
    },
    setActiveNote: (id) => notesLayer.setActive(id),
    setFlaggedNodes(ids) {
      const wanted = new Set(ids);
      const boxes: Box[] = [];
      for (const [cid, c] of cards) {
        const on = wanted.has(cid);
        c.root.classList.toggle('sdq-node--flagged', on);
        if (on) {
          c.root.dataset.flagged = 'true';
          boxes.push(cardBox(c.root));
        } else delete c.root.dataset.flagged;
      }
      if (boxes.length === 0) return null;
      const left = Math.min(...boxes.map((b) => b.x));
      const top = Math.min(...boxes.map((b) => b.y));
      const right = Math.max(...boxes.map((b) => b.x + b.w));
      const bottom = Math.max(...boxes.map((b) => b.y + b.h));
      return { x: (left + right) / 2, y: (top + bottom) / 2 };
    },
    getNoteFocusPoint: (id) => (notesLayer.isAutoPlaced(id) ? null : notesLayer.focusPoint(id)),
    revealPoint: revealWorldPoint,
    fitToView,
    onViewChange(listener) {
      viewListeners.add(listener);
      return () => viewListeners.delete(listener);
    },
    destroy() {
      viewListeners.clear();
      selectionListeners.clear();
      window.removeEventListener(LOCALE_CHANGE_EVENT, labelZoomBar);
      window.removeEventListener(LOCALE_CHANGE_EVENT, relabelPressures);
      document.fonts?.removeEventListener?.('loadingdone', onFontsDone);
      window.removeEventListener(LOCALE_CHANGE_EVENT, labelLinkHint);
      window.removeEventListener('popstate', onLinkPop);
      if (linkHistoryEntry && (window.history.state as { sdqLinking?: boolean } | null)?.sdqLinking) window.history.back();
      linkHistoryEntry = false;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointermove', onPressMove, { capture: true });
      window.removeEventListener('pointerup', onPressEnd, { capture: true });
      window.removeEventListener('pointercancel', onPressEnd, { capture: true });
      window.removeEventListener('resize', syncOrientation);
      document.removeEventListener('pointerdown', onDocDown);
      sizeObserver?.disconnect();
      cancelPress();
      ctxMenu.remove();
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      root.removeEventListener('wheel', onWheel);
      root.removeEventListener(PALETTE_DROP_EVENT, onPaletteDrop as EventListener);
      popover.destroy();
      intentPopover.destroy();
      edgeLayer.destroy();
      for (const card of cards.values()) {
        card.destroy();
      }
      notesLayer.destroy();
      noteMarkerListeners.clear();
      noteHint.remove();
      zoomBar.remove();
      historyBar.remove();
      linkHint.remove();
      world.remove();
    },
  };
  activeCanvas = api;
  return api;
}

/** O que o desfazer guarda: o desenho e as notas juntos (AD-126). */
interface CanvasSnapshot {
  graph: ArchitectureGraph;
  notes: CanvasNote[];
}

interface GameStateWithPressure {
  pressures?: Record<string, PressureLevel> | null;
  latencyMs?: Record<string, number> | null;
  pressureReasons?: Record<string, string> | null;
  backingUp?: string[] | null;
  /** Consumers a queue holds at their full pace (AD-147). */
  atPace?: string[] | null;
  hotReadPath?: boolean;
}

/** Programmatic helpers for tests */
export function placeComponentForTest(
  canvas: BlueprintCanvas,
  type: ComponentType,
  position: { x: number; y: number },
): string {
  const node = buildNewNode(type, position, nextId('node'));
  const graph = canvas.getGraph();
  canvas.setGraph({ ...graph, nodes: [...graph.nodes, node] });
  return node.id;
}

export function connectForTest(
  canvas: BlueprintCanvas,
  from: string,
  to: string,
  label?: string,
): void {
  const graph = canvas.getGraph();
  const toNode = graph.nodes.find((n) => n.id === to);
  const resolved =
    label ?? (toNode ? defaultLabelForDestination(toNode.type) : 'REQ');
  canvas.setGraph({
    ...graph,
    edges: [
      ...graph.edges,
      { id: nextId('edge'), from, to, direction: 'forward', label: resolved },
    ],
  });
}

export function setReplicasForTest(canvas: BlueprintCanvas, id: string, replicas: number): void {
  const graph = canvas.getGraph();
  canvas.setGraph({
    ...graph,
    nodes: graph.nodes.map((n) => (n.id === id ? { ...n, replicas } : n)),
  });
}

export function setNodeConfigForTest(
  canvas: BlueprintCanvas,
  id: string,
  config: ComponentConfig,
  notes?: string,
): void {
  const graph = canvas.getGraph();
  canvas.setGraph({
    ...graph,
    nodes: graph.nodes.map((n) =>
      n.id === id
        ? { ...n, config, ...(notes !== undefined ? { implementationNotes: notes } : {}) }
        : n,
    ),
  });
}
