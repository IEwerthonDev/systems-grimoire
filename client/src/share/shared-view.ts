import { SANDBOX_PROBLEM_ID, formatCompactNumber, getProblem, localizeProblem, percentText, servesNothing, type CanvasNote } from '@sdq/shared';
import { NOTE_PROSE_CSS, renderNoteMarkdown } from '../blueprint/note-markdown';
import type { BlueprintCanvas } from '../blueprint/blueprint-canvas';
import { POSTIT_CSS, postitTilt } from '../blueprint/notes-layer';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { getGameState } from '../test-hook';
import { setCanvasInteractive } from '../ui/canvas-interactivity';
import { mountVfx, type Vfx } from '../vfx/mount-vfx';
import { SHARED_VERDICT_CSS, mountSharedVerdict } from './shared-verdict';
import type { SharedDesignView } from './short-link';

const STYLE_ID = 'sg-shared-view-styles';

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .sg-shared-view {
      position: fixed; z-index: 40; box-sizing: border-box;
      top: calc(12px + env(safe-area-inset-top, 0px)); left: 12px;
      width: min(380px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow-y: auto;
      display: flex; flex-direction: column; gap: var(--g-s3, 12px);
      padding: var(--g-s4, 16px); border-radius: var(--g-r-panel, 4px);
      background: var(--g-crypt); border: 1px solid var(--g-line-gold); color: var(--g-bone);
      font: 500 15px/1.4 var(--g-font-body);
    }
    .sg-shared-view__badge {
      align-self: flex-start; padding: 2px 8px; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl, 2px);
      color: var(--g-ash); font: 600 12px/1.4 var(--g-font-mono); text-transform: uppercase; letter-spacing: .04em;
    }
    .sg-shared-view__title { margin: 0; font: 400 28px/1.1 var(--g-font-display); overflow-wrap: anywhere; }
    .sg-shared-view__meta { margin: 0; color: var(--g-ash); overflow-wrap: anywhere; }
    .sg-shared-view__stats { margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--g-s2, 8px) var(--g-s4, 16px); }
    .sg-shared-view__stats div { min-width: 0; }
    .sg-shared-view__stats dt { color: var(--g-dust); font-size: 13px; }
    .sg-shared-view__stats dd { margin: 0; font: 600 18px/1.3 var(--g-font-mono); overflow-wrap: anywhere; }
    .sg-shared-view__actions { display: flex; flex-wrap: wrap; gap: var(--g-s2, 8px); }
    .sg-shared-view__actions .sdq-btn { flex: 1 1 auto; min-height: 44px; }
    .sg-shared-view[hidden], .sg-note-reader[hidden] { display: none; }
    .sg-note-reader {
      position: fixed; z-index: 41; box-sizing: border-box;
      top: calc(12px + env(safe-area-inset-top, 0px)); right: 12px;
      width: min(400px, calc(100vw - 24px)); max-height: calc(100dvh - 24px);
      display: flex; flex-direction: column; gap: var(--g-s3, 12px);
      padding: var(--g-s4, 16px); border-radius: var(--g-r-panel, 4px);
      background: var(--g-crypt); border: 1px solid var(--g-line-gold); border-left: 3px solid var(--g-parchment);
      color: var(--g-bone); font: 500 15px/1.45 var(--g-font-body); box-shadow: 0 10px 30px rgba(0, 0, 0, .5);
    }
    .sg-note-reader__head { display: flex; align-items: center; gap: var(--g-s2, 8px); }
    ${POSTIT_CSS}
    .sg-note-reader__num { min-width: 30px; height: 30px; padding: 0 7px 3px 6px; display: inline-grid; font-size: 14px; }
    .sg-note-reader__count { flex: 1; color: var(--g-ash); font: 600 14px/1 var(--g-font-mono); }
    .sg-note-reader__close {
      min-width: 44px; min-height: 44px; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl, 2px);
      background: transparent; color: var(--g-bone); font: 600 20px/1 var(--g-font-body); cursor: pointer;
    }
    .sg-note-reader__body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
    .sg-note-reader__nav { display: flex; gap: var(--g-s2, 8px); }
    .sg-note-reader__nav .sdq-btn { flex: 1 1 0; min-height: 44px; }
    @media (max-width: 899px), (max-height: 499px) {
      .sg-note-reader {
        top: auto; left: 0; right: 0; bottom: 0; width: auto; max-height: 44dvh;
        border-radius: var(--g-r-panel, 4px) var(--g-r-panel, 4px) 0 0; border-left-width: 1px; border-top: 3px solid var(--g-parchment);
        padding: var(--g-s3, 12px) var(--g-s4, 16px) calc(var(--g-s3, 12px) + env(safe-area-inset-bottom, 0px));
      }
    }
    @media (max-height: 499px) {
      .sg-note-reader { max-height: 52dvh; gap: var(--g-s2, 8px); }
    }
    ${NOTE_PROSE_CSS}
    ${SHARED_VERDICT_CSS}
    @media (max-width: 599px), (max-height: 499px) {
      .sg-shared-view {
        top: auto; left: 8px; right: 8px; width: auto;
        bottom: calc(8px + env(safe-area-inset-bottom, 0px)); max-height: 50dvh;
      }
      .sg-shared-view__title { font-size: 22px; }
      .sg-shared-view__stats { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    @media (max-height: 499px) {
      .sg-shared-view { left: auto; width: min(360px, calc(100vw - 16px)); top: calc(8px + env(safe-area-inset-top, 0px)); max-height: calc(100dvh - 16px); }
      .sg-shared-view__stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
  `;
  document.head.append(style);
}

export interface SharedViewOptions {
  canvas: BlueprintCanvas | null;
  canvasHost: HTMLElement | null;
  view: SharedDesignView;
  storage?: Storage;
  onFork: () => void;
  onExit: () => void;
}

export interface SharedView {
  root: HTMLElement;
  /** Abre a nota de número `index` (0 = primeira) no leitor e leva a câmera até ela. */
  openNote(index: number): void;
  closeNote(): void;
  destroy(): void;
}

/** As peças destacadas estão inteiras na tela e fora dos painéis (`data-canvas-occluder`)? */
function flaggedInView(): boolean {
  const flagged = [...document.querySelectorAll<HTMLElement>('.sdq-node--flagged')];
  if (flagged.length === 0) return false;
  const panels = [...document.querySelectorAll<HTMLElement>('[data-canvas-occluder]')]
    .filter((el) => !el.hidden && el.getClientRects().length > 0)
    .map((el) => el.getBoundingClientRect());
  return flagged.every((el) => {
    const r = el.getBoundingClientRect();
    if (r.left < 0 || r.top < 0 || r.right > window.innerWidth || r.bottom > window.innerHeight) return false;
    return !panels.some((p) => r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top);
  });
}

/** Celular (em pé ou deitado): o painel e o leitor são folhas e não cabem juntos. */
const PHONE_QUERY = '(max-width: 599px), (max-height: 499px)';
const isPhone = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia(PHONE_QUERY).matches;

function missionLabel(problemId: string): string {
  if (problemId === SANDBOX_PROBLEM_ID) return t('shareLink.lab');
  const problem = getProblem(problemId);
  return problem ? localizeProblem(problem, getLocale()).title : problemId;
}

/**
 * Página só-leitura de um desenho publicado (`/play?d=<slug>`): o canvas de sempre, travado (só pan e zoom),
 * com a simulação e os efeitos rodando, e um painel com título, números e "Abrir no meu canvas".
 */
export function mountSharedView(container: HTMLElement, options: SharedViewOptions): SharedView {
  ensureStyles();
  const { canvas, canvasHost, view } = options;
  const { design, stats } = view;
  const lang = getLocale() === 'en' ? 'en' : 'pt-BR';

  const notes: CanvasNote[] = design.notes ?? [];
  let vfx: Vfx | null = null;
  if (canvas) {
    canvas.setGraph(design.graph);
    canvas.setLocked?.(true);
    canvas.setNotes?.(notes, { persist: false });
    canvas.resetHistory();
    canvas.updateSimulation({ running: true });
    canvas.setShortcutsEnabled(false);
    try {
      vfx = mountVfx({ canvas, storage: options.storage });
    } catch {
      vfx = null;
    }
  }
  setCanvasInteractive(canvasHost, true);

  const root = document.createElement('section');
  root.className = 'sg-shared-view';
  root.setAttribute('data-testid', 'shared-view');
  root.setAttribute('aria-labelledby', 'sg-shared-view-title');
  /* o Enquadrar desconta o painel: no celular em pé ele é uma folha embaixo e não pode cobrir o desenho */
  root.dataset.canvasOccluder = '';

  const badge = document.createElement('span');
  badge.className = 'sg-shared-view__badge';
  badge.textContent = t('shareLink.badge');

  const title = document.createElement('h1');
  title.id = 'sg-shared-view-title';
  title.className = 'sg-shared-view__title';
  title.setAttribute('data-testid', 'shared-view-title');
  title.textContent = design.title ?? t('shareLink.fallbackTitle');

  const meta = document.createElement('p');
  meta.className = 'sg-shared-view__meta';
  meta.textContent = `${missionLabel(design.problemId)} · ${tReplace('shareLink.pieces', { nodes: stats.nodes, edges: stats.edges })}`;

  const list = document.createElement('dl');
  list.className = 'sg-shared-view__stats';
  list.setAttribute('data-testid', 'shared-view-stats');
  const rows: Array<[string, string]> = [
    [t('shareLink.stat.load'), `${formatCompactNumber(stats.loadRps, lang)} req/s`],
    [t('shareLink.stat.served'), `${formatCompactNumber(stats.servedRps, lang)} req/s`],
    [t('shareLink.stat.latency'), servesNothing(stats) ? '—' : `${stats.p95LatencyMs} ms`],
    [t('shareLink.stat.availability'), percentText(stats.availabilityPct.toLocaleString(lang), lang)],
  ];
  for (const [label, value] of rows) {
    const row = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = value;
    row.append(dt, dd);
    list.append(row);
  }

  const actions = document.createElement('div');
  actions.className = 'sg-shared-view__actions';
  const fork = document.createElement('button');
  fork.type = 'button';
  fork.className = 'sdq-btn sdq-btn--primary';
  fork.setAttribute('data-testid', 'shared-fork');
  fork.textContent = t('shareLink.fork');
  fork.addEventListener('click', () => options.onFork());
  const exit = document.createElement('button');
  exit.type = 'button';
  exit.className = 'sdq-btn sdq-btn--ghost';
  exit.setAttribute('data-testid', 'shared-exit');
  exit.textContent = t('shareLink.exit');
  exit.addEventListener('click', () => options.onExit());
  actions.append(fork, exit);

  /* ── notas: marcadores numerados no canvas, leitor e tour (AD-126) ── */
  const reader = document.createElement('section');
  reader.className = 'sg-note-reader';
  reader.setAttribute('data-testid', 'note-reader');
  reader.setAttribute('role', 'dialog');
  reader.setAttribute('aria-modal', 'false');
  reader.dataset.canvasOccluder = '';
  reader.hidden = true;
  const readerHead = document.createElement('div');
  readerHead.className = 'sg-note-reader__head';
  const readerNum = document.createElement('span');
  readerNum.className = 'sdq-postit sg-note-reader__num';
  const readerCount = document.createElement('span');
  readerCount.className = 'sg-note-reader__count';
  readerCount.setAttribute('data-testid', 'note-reader-count');
  readerCount.setAttribute('aria-live', 'polite');
  const readerClose = document.createElement('button');
  readerClose.type = 'button';
  readerClose.className = 'sg-note-reader__close';
  readerClose.setAttribute('data-testid', 'note-reader-close');
  readerClose.setAttribute('aria-label', t('notes.tourClose'));
  readerClose.textContent = '×';
  readerHead.append(readerNum, readerCount, readerClose);
  const readerBody = document.createElement('div');
  readerBody.className = 'sg-note-reader__body sdq-note-prose';
  readerBody.setAttribute('data-testid', 'note-reader-body');
  readerBody.tabIndex = 0;
  const readerNav = document.createElement('div');
  readerNav.className = 'sg-note-reader__nav';
  const prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'sdq-btn sdq-btn--ghost';
  prev.setAttribute('data-testid', 'note-reader-prev');
  prev.textContent = `‹ ${t('notes.tourPrev')}`;
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'sdq-btn sdq-btn--ghost';
  next.setAttribute('data-testid', 'note-reader-next');
  next.textContent = `${t('notes.tourNext')} ›`;
  readerNav.append(prev, next);
  reader.append(readerHead, readerBody, readerNav);

  let current = -1;
  const state = getGameState();
  const publishTour = (): void => {
    getGameState().tour = notes.length
      ? { open: current >= 0, index: current + 1, total: notes.length, noteId: current >= 0 ? notes[current]!.id : null }
      : null;
  };

  /**
   * A câmera: no celular reenquadra o desenho inteiro acima da folha (marcadores inclusos); fora dele leva a
   * âncora da nota ao meio da área livre, sem mudar o zoom.
   */
  const frame = (): void => {
    if (!canvas) return;
    if (current < 0 || isPhone()) {
      canvas.fitToView();
      return;
    }
    /* nota solta sem posição (aviso, legenda): mostra o desenho inteiro; as outras vão ao meio da área livre */
    const point = canvas.getNoteFocusPoint?.(notes[current]!.id);
    if (point) canvas.revealPoint?.(point);
    else canvas.fitToView();
  };

  const openNote = (index: number): void => {
    if (notes.length === 0) return;
    current = Math.max(0, Math.min(notes.length - 1, index));
    const note = notes[current]!;
    readerNum.textContent = String(current + 1);
    readerNum.style.setProperty('--sdq-postit-tilt', `${postitTilt(note.id)}deg`);
    readerCount.textContent = tReplace('notes.tourCount', { n: current + 1, total: notes.length });
    reader.setAttribute('aria-label', tReplace('notes.readerLabel', { n: current + 1, total: notes.length }));
    readerBody.replaceChildren(renderNoteMarkdown(note.text));
    readerBody.scrollTop = 0;
    prev.disabled = current === 0;
    next.disabled = current === notes.length - 1;
    reader.hidden = false;
    root.hidden = isPhone();
    canvas?.setActiveNote?.(note.id);
    publishTour();
    frame();
  };
  const closeNote = (): void => {
    if (current < 0) return;
    current = -1;
    reader.hidden = true;
    root.hidden = false;
    canvas?.setActiveNote?.(null);
    publishTour();
    frame();
    tourBtn?.focus({ preventScroll: true });
  };
  prev.addEventListener('click', () => openNote(current - 1));
  next.addEventListener('click', () => openNote(current + 1));
  readerClose.addEventListener('click', closeNote);
  const onKey = (ev: KeyboardEvent): void => {
    if (current < 0) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeNote();
    } else if (ev.key === 'ArrowRight' && !(ev.target instanceof HTMLTextAreaElement)) {
      openNote(current + 1);
    } else if (ev.key === 'ArrowLeft' && !(ev.target instanceof HTMLTextAreaElement)) {
      openNote(current - 1);
    }
  };
  document.addEventListener('keydown', onKey);
  const offMarker = canvas?.onNoteMarker?.((id) => openNote(notes.findIndex((n) => n.id === id))) ?? null;

  let tourBtn: HTMLButtonElement | null = null;
  if (notes.length > 0) {
    tourBtn = document.createElement('button');
    tourBtn.type = 'button';
    tourBtn.className = 'sdq-btn sdq-btn--ghost';
    tourBtn.setAttribute('data-testid', 'shared-tour');
    tourBtn.textContent = tReplace('notes.tour', { count: notes.length });
    tourBtn.addEventListener('click', () => {
      openNote(0);
      next.focus({ preventScroll: true });
    });
    actions.prepend(tourBtn);
  }

  /* veredito do juiz (AD-135): abaixo dos números; no celular uma linha recolhida que abre ao tocar */
  let flaggedIds: readonly string[] = [];
  const verdictBlock = view.verdict
    ? mountSharedVerdict({
        design,
        verdict: view.verdict,
        collapsed: isPhone(),
        onFlag: (ids) => {
          flaggedIds = ids;
          const center = canvas?.setFlaggedNodes?.(ids) ?? null;
          /* fora do celular, só mexe na câmera se a peça estiver escondida (fora da tela ou sob um painel): com o
             desenho já enquadrado, centralizar empurrava o resto para baixo do painel; no celular o desenho inteiro
             já está acima da folha */
          if (center && !isPhone() && !flaggedInView()) canvas?.revealPoint?.(center);
        },
        onResize: () => {
          frame();
          if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => frame());
        },
      })
    : null;

  root.append(badge, title, meta, list, ...(verdictBlock ? [verdictBlock.root] : []), actions);
  container.append(root, reader);

  state.problemId = design.problemId;
  state.sharedView = { slug: view.slug, readOnly: true, nodes: stats.nodes, edges: stats.edges };
  publishTour();

  /* enquadra de novo com o painel já na tela (antes ele cobria o desenho no celular em pé) */
  frame();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => frame());

  return {
    root,
    openNote,
    closeNote,
    destroy() {
      vfx?.destroy();
      document.removeEventListener('keydown', onKey);
      offMarker?.();
      if (canvas) {
        if (flaggedIds.length > 0) canvas.setFlaggedNodes?.([]);
        canvas.updateSimulation({ running: false });
        canvas.setActiveNote?.(null);
        canvas.setNotes?.([], { persist: false });
        canvas.setLocked?.(false);
      }
      root.remove();
      reader.remove();
      const s = getGameState();
      delete s.sharedView;
      delete s.sharedVerdict;
      delete s.tour;
    },
  };
}
