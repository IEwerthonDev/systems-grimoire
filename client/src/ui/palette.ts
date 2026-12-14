import {
  getComponentsByCategory,
  type CatalogTier,
  type ComponentCategory,
  type ComponentType,
} from '@sdq/shared';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { CATEGORY_RARITY, categoryColor } from '../theme/tokens';
import { runeIcon, schoolIcon, uiIcon } from '../theme/runes';
import { chromeIcon } from '../theme/ui-glyphs';
import { bindComponentTooltip } from './glossary';
import { componentUse, searchComponents } from './component-search';
import { openRune } from '../runes/open';
import {
  applyPaletteCollapsed,
  isCoarsePointer,
  isPhoneSize,
} from './responsive';

export const PALETTE_DROP_EVENT = 'palette:drop';
export const PALETTE_MIME_TYPE = 'application/x-sdq-component';

export const PALETTE_CATEGORY_ORDER: readonly ComponentCategory[] = [
  'client',
  'edge',
  'traffic',
  'compute',
  'data',
  'messaging',
  'observability',
  'security',
];

export const PALETTE_CATEGORY_LABELS: Record<ComponentCategory, string> = {
  client: 'Client',
  edge: 'Edge',
  traffic: 'Traffic',
  compute: 'Compute',
  data: 'Data',
  messaging: 'Messaging',
  observability: 'Observability',
  security: 'Security',
};


export interface PaletteDropDetail {
  type: ComponentType;
  clientX: number;
  clientY: number;
  /** Tap/click place (mobile) vs HTML5 drag drop */
  source?: 'drag' | 'tap';
}

export interface MountPaletteOptions {
  tier?: CatalogTier;
  dropTarget?: HTMLElement;
  /** Called after a tap-to-add so chrome can collapse the phone drawer. */
  onTapPlace?: (type: ComponentType) => void;
  /** "Sugeridos pra esta missão" (from the mission rubric); empty hides the section. */
  suggested?: readonly ComponentType[];
  /**
   * Which schools start open: all (sandbox, tutorial) or only those in use on the canvas
   * (CANVAS-V2 §1.1). Defaults to all.
   */
  openSchools?: 'all' | ((category: ComponentCategory) => boolean);
  /** Types this Grimório leaves out altogether (Laboratório-only runes in missions and the Ultimato, AD-165). */
  hidden?: (type: ComponentType) => boolean;
  /** Where Enter places a component: next to the selected node when there is one. */
  placeNear?: () => { clientX: number; clientY: number } | null;
  /**
   * Ultimato's restricted Grimório (RG-02): locked types show a padlock and the text, and drag, tap and
   * keyboard all refuse them (`onRefused` says why). `isNew` marks types won during the run.
   */
  lock?: {
    isLocked(type: ComponentType): boolean;
    isNew?(type: ComponentType): boolean;
    onRefused?(type: ComponentType): void;
    footerKey?: string;
    /** Words under a locked tile; defaults to the Ultimato's "won during the run". */
    lockedText?(type: ComponentType): string;
  };
}

export interface PaletteHandle {
  root: HTMLElement;
  fab: HTMLButtonElement;
  backdrop: HTMLElement;
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  setVisible(visible: boolean): void;
  /** `/` from anywhere on the canvas: opens the Grimório and focuses its search. */
  focusSearch(): void;
  setQuery(query: string): void;
  getResults(): ComponentType[];
  /** Re-reads `lock` (a type was won as a reward). */
  refreshLocks(): void;
  destroy(): void;
}

const SVG_NS_PALETTE = 'http://www.w3.org/2000/svg';

function padlockIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS_PALETTE, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'sdq-palette__lock');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const body = document.createElementNS(SVG_NS_PALETTE, 'rect');
  body.setAttribute('x', '5');
  body.setAttribute('y', '11');
  body.setAttribute('width', '14');
  body.setAttribute('height', '10');
  body.setAttribute('rx', '1.5');
  const shackle = document.createElementNS(SVG_NS_PALETTE, 'path');
  shackle.setAttribute('d', 'M8 11V8a4 4 0 0 1 8 0v3');
  svg.append(body, shackle);
  return svg;
}

export function resolvePaletteDropTarget(explicit?: HTMLElement): HTMLElement | null {
  if (explicit) {
    return explicit;
  }
  return document.querySelector<HTMLElement>('[data-testid="blueprint-canvas"]');
}

export function dispatchPalettePlace(
  dropTarget: HTMLElement,
  type: ComponentType,
  clientX: number,
  clientY: number,
  source: 'drag' | 'tap' = 'tap',
): void {
  dropTarget.dispatchEvent(
    new CustomEvent<PaletteDropDetail>(PALETTE_DROP_EVENT, {
      detail: { type, clientX, clientY, source },
      bubbles: true,
    }),
  );
}

/** Center of the part of the canvas the player can see, excluding an open palette over its left edge. */
export function visibleCenterOf(
  target: HTMLElement,
  palette?: HTMLElement | null,
): { clientX: number; clientY: number } {
  const rect = target.getBoundingClientRect();
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : rect.right;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : rect.bottom;
  let left = Math.max(rect.left, 0);
  const right = Math.min(rect.right, viewportWidth || rect.right);
  const top = Math.max(rect.top, 0);
  const bottom = Math.min(rect.bottom, viewportHeight || rect.bottom);
  if (palette && !palette.hidden && !palette.classList.contains('sdq-palette--collapsed')) {
    const paletteRect = palette.getBoundingClientRect();
    if (paletteRect.right > left && paletteRect.right < right) {
      left = paletteRect.right;
    }
  }
  return { clientX: left + (right - left) / 2, clientY: top + (bottom - top) / 2 };
}

function centerOf(el: HTMLElement): { clientX: number; clientY: number } {
  const rect = el.getBoundingClientRect();
  return {
    clientX: rect.left + rect.width / 2,
    clientY: rect.top + rect.height / 2,
  };
}

function injectPaletteStyles(root: HTMLElement): void {
  if (document.getElementById('sdq-palette-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'sdq-palette-styles';
  style.textContent = `
    .sdq-palette {
      position: fixed;
      top: 0;
      left: 0;
      width: 220px;
      height: 100%;
      overflow-y: auto;
      overscroll-behavior: contain;
      background: var(--sdq-bg-elevated);
      border-right: 1px solid var(--sdq-border);
      color: var(--sdq-text);
      font-family: var(--sdq-font, system-ui, sans-serif);
      font-size: 13px;
      z-index: 10;
      padding: 12px 10px 24px calc(10px + var(--sdq-problem-tab-width, 32px));
      transition: width 0.18s ease;
    }
    .sdq-palette__header {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 12px;
    }
    .sdq-palette__title {
      font: 700 17px/1.2 var(--g-font-body);
      color: var(--g-bone);
      letter-spacing: 0;
      margin-bottom: 0;
      flex: 1;
      min-width: 0;
    }
    .sdq-palette__collapse {
      flex-shrink: 0;
      border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-surface);
      color: var(--sdq-text);
      border-radius: var(--sdq-radius-sm);
      min-width: 36px;
      min-height: 36px;
      display: inline-grid;
      place-items: center;
      padding: 0;
      cursor: pointer;
      font: 700 14px var(--g-font-body);
    }
    .sdq-palette__collapse:hover {
      background: var(--sdq-hover-bg);
    }
    .sdq-palette__section {
      margin-bottom: 14px;
    }
    .sdq-palette__category {
      display: flex;
      align-items: center;
      gap: 6px;
      font: 700 14px/1.2 var(--g-font-body);
      margin-bottom: 6px;
    }
    .sdq-palette__school { width: 18px; height: 18px; flex: none; }
    .sdq-palette__rarity {
      margin-left: auto;
      font: 500 12px var(--g-font-body);
      color: var(--g-dust);
    }
    .sdq-palette__list {
      list-style: none;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
      margin: 0;
      padding: 0;
    }
    .sdq-palette__list[hidden], .sdq-palette__results[hidden], .sdq-palette__browse[hidden] { display: none; }
    .sdq-palette__item {
      --rc: var(--g-normal);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-height: 92px;
      padding: 10px 6px;
      border-radius: var(--g-r-ctl);
      border: 1px solid var(--g-line-iron);
      background: var(--g-stone);
      font: 700 13px/1.2 var(--g-font-body);
      text-align: center;
      cursor: grab;
      user-select: none;
      -webkit-user-select: none;
      touch-action: manipulation;
    }
    .sdq-palette__item[data-active="true"] { border-color: var(--g-arcane); background: var(--g-arcane-night); }
    .sdq-palette__sub { display: block; font: 500 12px/1.2 var(--g-font-body); color: var(--g-dust); }
    .sdq-palette__item[aria-disabled="true"] { cursor: not-allowed; border-style: dashed; background: none; }
    .sdq-palette__item[aria-disabled="true"]:hover { border-color: var(--g-line-iron); background: none; }
    .sdq-palette__item[aria-disabled="true"]:active { transform: none; }
    .sdq-palette__item[aria-disabled="true"] .sdq-palette__glyph { opacity: 0.45; }
    .sdq-palette__item[aria-disabled="true"] .sdq-palette__name { color: var(--g-ash); }
    .sdq-palette__lock { width: 16px; height: 16px; color: var(--g-dust); flex: none; }
    .sdq-palette__locked { display: flex; align-items: center; gap: 4px; font: 500 12px/1.2 var(--g-font-body); color: var(--g-dust); }
    .sdq-palette__locked[hidden], .sdq-palette__new[hidden] { display: none; }
    .sdq-palette__new { font: 600 12px var(--g-font-mono); color: var(--g-arcane-hi); }
    .sdq-palette__search {
      position: relative;
      display: flex;
      align-items: center;
      gap: 8px;
      height: 40px;
      margin-bottom: 12px;
      padding: 0 6px 0 10px;
      background: var(--g-abyss);
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-ctl);
      color: var(--g-dust);
    }
    .sdq-palette__search:focus-within { box-shadow: var(--g-focus); border-color: var(--g-arcane-hi); }
    .sdq-palette__search svg { width: 18px; height: 18px; flex: none; }
    .sdq-palette__search input {
      flex: 1;
      min-width: 0;
      height: 100%;
      padding: 0;
      background: none;
      border: 0 !important;
      border-radius: 0;
      outline: none;
      box-shadow: none !important;
      background: transparent !important;
      appearance: none;
      color: var(--g-bone);
      font: 500 15px var(--g-font-body);
    }
    .sdq-palette__search input::placeholder { color: var(--g-dust); }
    .sdq-palette__clear {
      width: 28px; height: 28px; display: inline-grid; place-items: center; flex: none;
      background: none; border: 0; border-radius: var(--g-r-ctl); color: var(--g-ash); cursor: pointer;
    }
    .sdq-palette__clear:hover { color: var(--g-bone); background: var(--g-stone-hi); }
    .sdq-palette__clear[hidden] { display: none; }
    .sdq-palette kbd, .sdq-kbd {
      display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 5px;
      border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); background: var(--g-stone);
      color: var(--g-ash); font: 600 12px var(--g-font-mono);
    }
    .sdq-palette__status { margin: -4px 0 8px; font: 500 13px/1.35 var(--g-font-body); color: var(--g-ash); }
    .sdq-palette__tip { margin: 10px 0 0; font: 500 13px/1.4 var(--g-font-body); color: var(--g-dust); }
    .sdq-palette__title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sdq-palette__count { margin-left: 8px; font: 500 13px var(--g-font-body); color: var(--g-dust); }
    .sdq-palette__school-toggle {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 36px;
      padding: 0 2px;
      background: none;
      border: 0;
      color: inherit;
      font: inherit;
      cursor: pointer;
      text-align: left;
    }
    .sdq-palette__school-toggle .sdq-palette__category { flex: 1; min-width: 0; margin: 0; }
    .sdq-palette__school-toggle .sdq-palette__chev { width: 14px; height: 14px; flex: none; color: var(--g-dust); transition: transform 0.15s var(--g-ease); }
    .sdq-palette__school-toggle[aria-expanded="true"] .sdq-palette__chev { transform: rotate(90deg); }
    .sdq-palette__school-toggle:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
    .sdq-palette__item { position: relative; }
    .sdq-palette__learn {
      position: absolute; top: 3px; right: 3px; width: 22px; height: 22px; display: none; place-items: center;
      border: 1px solid var(--g-line-rune); border-radius: 50%; background: var(--g-abyss); color: var(--g-arcane);
      font: 700 12px/1 var(--g-font-body); cursor: help;
    }
    .sdq-palette__item:hover .sdq-palette__learn, .sdq-palette__item:focus-visible .sdq-palette__learn { display: grid; }
    .sdq-palette__learn::before { content: '?'; }
    .sdq-palette__learn:hover { color: var(--g-bone); border-color: var(--g-arcane); }
    .sdq-palette__learn-all { margin: 8px 0 0; }
    .sdq-palette__learn-all button {
      min-height: 36px; padding: 0; background: none; border: 0; cursor: pointer; color: var(--g-arcane);
      font: 600 13px var(--g-font-body); text-decoration: underline; text-underline-offset: 3px;
    }
    .sdq-palette__learn-all button:hover { color: var(--g-arcane-hi); }
    @media (pointer: coarse) { .sdq-palette__learn-all button { min-height: var(--g-touch); } }
    .sdq-palette.sdq-palette--collapsed .sdq-palette__learn-all { display: none; }
    .sdq-palette__footer { margin: 12px 0 0; padding-top: 10px; border-top: 1px solid var(--g-line-iron); font: 500 13px/1.4 var(--g-font-body); color: var(--g-dust); }
    .sdq-palette__item[data-rarity="magic"] { --rc: var(--g-magic); }
    .sdq-palette__item[data-rarity="rare"] { --rc: var(--g-rare); }
    .sdq-palette__item[data-rarity="unique"] { --rc: var(--g-unique); }
    .sdq-palette__item:hover { border-color: var(--g-arcane-hi); background: var(--g-stone-hi); }
    .sdq-palette__glyph {
      width: 44px; height: 44px; flex: none; display: grid; place-items: center;
      border-radius: 50%; background: var(--g-abyss); color: var(--rc);
      border: 1px solid color-mix(in srgb, var(--rc) 55%, transparent);
    }
    .sdq-palette__glyph svg { width: 28px; height: 28px; }
    .sdq-palette__name { color: var(--g-bone); }
    .sdq-palette__item:focus-visible {
      outline: 2px solid transparent;
      box-shadow: var(--g-focus);
    }
    .sdq-palette__item:active {
      cursor: grabbing;
      transform: scale(0.97);
      transition: transform 0.12s ease;
    }
    .sdq-palette__hint {
      display: none;
      font-size: 13px;
      color: var(--sdq-text-subtle);
      margin: -4px 0 10px;
      line-height: 1.35;
    }
    /* Desktop minimize: slim rail with toggle only */
    .sdq-palette.sdq-palette--collapsed {
      width: 52px;
      padding: 12px 6px;
      overflow: hidden;
    }
    .sdq-palette.sdq-palette--collapsed .sdq-palette__section,
    .sdq-palette.sdq-palette--collapsed .sdq-palette__search,
    .sdq-palette.sdq-palette--collapsed .sdq-palette__results,
    .sdq-palette.sdq-palette--collapsed .sdq-palette__footer,
    .sdq-palette.sdq-palette--collapsed .sdq-palette__count {
      display: none;
    }
    .sdq-palette.sdq-palette--collapsed .sdq-palette__title {
      display: none;
    }
    .sdq-palette.sdq-palette--collapsed .sdq-palette__header {
      margin-bottom: 0;
      justify-content: center;
    }
    .sdq-palette.sdq-palette--collapsed .sdq-palette__collapse {
      padding: 6px 8px;
      width: 100%;
    }
    /* AD-145: while a rune hovers the canvas, the whole canvas is the drop zone */
    [data-drop-active="true"] {
      outline: 2px dashed var(--g-arcane-hi, var(--g-arcane));
      outline-offset: -6px;
    }
  `;
  root.append(style);
}

function readComponentType(dataTransfer: DataTransfer): ComponentType | null {
  const raw =
    dataTransfer.getData(PALETTE_MIME_TYPE) || dataTransfer.getData('text/plain');
  return raw ? (raw as ComponentType) : null;
}

/**
 * Drop zone = the canvas rectangle, resolved by position (AD-145). Overlays fixed above the canvas
 * (combat card, notices, celebration) do not swallow the drop: the listeners live on the document,
 * cancel dragenter and dragover anywhere inside the rectangle, and mark the canvas while a rune hovers it.
 * Over the Grimório itself or a modal dialog it is not a drop.
 */
function attachDropTarget(dropTarget: HTMLElement): () => void {
  const doc = dropTarget.ownerDocument;
  const carriesRune = (event: DragEvent): boolean => {
    const types = event.dataTransfer?.types;
    return !!types && Array.from(types).includes(PALETTE_MIME_TYPE);
  };
  const insideZone = (event: DragEvent): boolean => {
    if (!dropTarget.isConnected) return false;
    if (event.target instanceof Node && dropTarget.contains(event.target)) return true;
    const r = dropTarget.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) return false;
    const over = event.target instanceof Element ? event.target : null;
    return !over?.closest('[data-testid="component-palette"], [aria-modal="true"]');
  };
  const setActive = (on: boolean): void => {
    if (on) dropTarget.setAttribute('data-drop-active', 'true');
    else dropTarget.removeAttribute('data-drop-active');
  };

  const onDragOver = (event: DragEvent) => {
    if (!carriesRune(event)) return;
    const inside = insideZone(event);
    setActive(inside);
    if (!inside) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
  };

  const onDrop = (event: DragEvent) => {
    setActive(false);
    if (!event.dataTransfer || !insideZone(event)) {
      return;
    }
    const type = readComponentType(event.dataTransfer);
    if (!type) {
      return;
    }
    event.preventDefault();

    dispatchPalettePlace(dropTarget, type, event.clientX, event.clientY, 'drag');
  };
  const onDragEnd = () => setActive(false);

  doc.addEventListener('dragenter', onDragOver);
  doc.addEventListener('dragover', onDragOver);
  doc.addEventListener('drop', onDrop);
  doc.addEventListener('dragend', onDragEnd);

  return () => {
    setActive(false);
    doc.removeEventListener('dragenter', onDragOver);
    doc.removeEventListener('dragover', onDragOver);
    doc.removeEventListener('drop', onDrop);
    doc.removeEventListener('dragend', onDragEnd);
  };
}

function isPhoneLayout(): boolean {
  return typeof window !== 'undefined' && isPhoneSize(window.innerWidth);
}

export function mountPalette(
  container: HTMLElement,
  options: MountPaletteOptions = {},
): PaletteHandle {
  const tier = options.tier ?? 1;
  const hidden = options.hidden;
  const grouped = hidden
    ? new Map([...getComponentsByCategory(tier)].map(([category, metas]) => [category, metas.filter((m) => !hidden(m.type))] as const))
    : getComponentsByCategory(tier);

  injectPaletteStyles(document.head);

  const backdrop = document.createElement('div');
  backdrop.className = 'sdq-palette-backdrop';
  backdrop.setAttribute('data-testid', 'palette-backdrop');

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'sdq-palette-fab';
  fab.setAttribute('data-testid', 'palette-fab');

  const palette = document.createElement('aside');
  palette.className = 'sdq-palette';
  palette.setAttribute('data-testid', 'component-palette');

  let userCollapsed = false;
  const closeDrawer = (): void => {
    applyPaletteCollapsed(true, isPhoneLayout());
  };

  const openDrawer = (): void => {
    applyPaletteCollapsed(false, isPhoneLayout());
  };

  const toggleDrawer = (): void => {
    if (palette.classList.contains('sdq-palette--collapsed')) {
      openDrawer();
    } else {
      closeDrawer();
    }
  };

  backdrop.addEventListener('click', closeDrawer);
  fab.addEventListener('click', openDrawer);

  const header = document.createElement('div');
  header.className = 'sdq-palette__header';

  const title = document.createElement('div');
  title.className = 'sdq-palette__title';

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'sdq-palette__collapse';
  collapseBtn.setAttribute('data-testid', 'palette-collapse');
  collapseBtn.setAttribute('aria-expanded', 'true');
  collapseBtn.append(uiIcon('chevron-left'));
  collapseBtn.dataset.glyph = 'chevron-left';
  collapseBtn.addEventListener('click', () => {
    if (isPhoneLayout()) {
      closeDrawer();
      return;
    }
    const collapsed = !palette.classList.contains('sdq-palette--collapsed');
    userCollapsed = collapsed;
    applyPaletteCollapsed(collapsed, false);
    refreshChrome();
  });

  const count = document.createElement('span');
  count.className = 'sdq-palette__count';
  count.setAttribute('data-testid', 'palette-count');
  const titleText = document.createElement('span');
  title.append(titleText, count);
  header.append(title, collapseBtn);
  palette.append(header);

  const search = document.createElement('div');
  search.className = 'sdq-palette__search';
  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.setAttribute('role', 'searchbox');
  searchInput.autocomplete = 'off';
  searchInput.spellcheck = false;
  searchInput.setAttribute('data-testid', 'palette-search');
  searchInput.setAttribute('aria-keyshortcuts', '/');
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'sdq-palette__clear';
  clearBtn.setAttribute('data-testid', 'palette-search-clear');
  clearBtn.append(chromeIcon('close'));
  clearBtn.hidden = true;
  const slashKbd = document.createElement('kbd');
  slashKbd.textContent = '/';
  slashKbd.setAttribute('aria-hidden', 'true');
  search.append(chromeIcon('search'), searchInput, clearBtn, slashKbd);
  palette.append(search);

  const hint = document.createElement('p');
  hint.className = 'sdq-palette__hint';
  hint.setAttribute('data-testid', 'palette-tap-hint');
  palette.append(hint);

  const results = document.createElement('section');
  results.className = 'sdq-palette__results';
  results.setAttribute('data-testid', 'palette-results');
  results.hidden = true;
  const resultsStatus = document.createElement('p');
  resultsStatus.className = 'sdq-palette__status';
  resultsStatus.setAttribute('role', 'status');
  resultsStatus.setAttribute('data-testid', 'palette-results-status');
  const resultsList = document.createElement('ul');
  resultsList.className = 'sdq-palette__list';
  resultsList.id = `sdq-palette-results-${Math.random().toString(36).slice(2, 8)}`;
  const resultsTip = document.createElement('p');
  resultsTip.className = 'sdq-palette__tip';
  results.append(resultsStatus, resultsList, resultsTip);
  palette.append(results);
  searchInput.setAttribute('aria-controls', resultsList.id);

  const browse = document.createElement('div');
  browse.className = 'sdq-palette__browse';
  palette.append(browse);

  const footer = document.createElement('p');
  footer.className = 'sdq-palette__footer';
  footer.setAttribute('data-testid', 'palette-footer');

  let learnAllBtn: HTMLButtonElement | null = null;
  const refreshChrome = (): void => {
    if (learnAllBtn) learnAllBtn.textContent = t('runes.palette');
    fab.textContent = t('palette.fab');
    fab.setAttribute('aria-label', t('palette.fab'));
    titleText.textContent = t('palette.title');
    count.textContent = tReplace('palette.count', { n: allMetas.length });
    hint.textContent = t('palette.hint');
    searchInput.placeholder = t('palette.search');
    searchInput.setAttribute('aria-label', t('palette.search'));
    clearBtn.setAttribute('aria-label', t('palette.searchClear'));
    clearBtn.title = t('palette.searchClear');
    resultsTip.textContent = t('palette.searchTip');
    footer.textContent = t(query ? 'palette.footerSearch' : (options.lock?.footerKey ?? 'palette.footer'));
    const collapsed = palette.classList.contains('sdq-palette--collapsed');
    collapseBtn.setAttribute('aria-label', t('palette.collapse'));
    collapseBtn.title = `${t('palette.collapse')} (Ctrl+B)`;
    // Preserve collapse glyph after applyPaletteCollapsed may have set it.
    if (!collapsed && !isPhoneLayout()) {
      collapseBtn.replaceChildren(uiIcon('chevron-left'));
      collapseBtn.dataset.glyph = 'chevron-left';
    }
  };

  const onLocaleChange = (): void => {
    refreshChrome();
    for (const apply of lockAppliers) apply();
    for (const apply of rarityWords) apply();
    if (query) renderResults();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
  }
  if (isPhoneLayout()) {
    hint.style.display = 'block';
  }

  const rarityWords: Array<() => void> = [];
  const lockAppliers: Array<() => void> = [];
  let suppressClickUntil = 0;
  const items: HTMLLIElement[] = [];
  const allMetas = PALETTE_CATEGORY_ORDER.flatMap((c) => grouped.get(c) ?? []);
  const metaByType = new Map(allMetas.map((m) => [m.type, m]));
  let query = '';
  let resultTypes: ComponentType[] = [];
  let activeResult = 0;

  const lock = options.lock;
  const refuse = (type: ComponentType): boolean => {
    if (!lock?.isLocked(type)) return false;
    lock.onRefused?.(type);
    return true;
  };
  const placeFromKeyboard = (type: ComponentType): void => {
    if (refuse(type)) return;
    const target = resolvePaletteDropTarget(options.dropTarget);
    if (!target) {
      return;
    }
    const point = options.placeNear?.() ?? visibleCenterOf(target, palette);
    dispatchPalettePlace(target, type, point.clientX, point.clientY, 'tap');
  };

  const visibleItems = (): HTMLLIElement[] => items.filter((el) => !el.closest('[hidden]'));

  const focusItem = (from: HTMLLIElement, offset: number): void => {
    const list = visibleItems();
    if (list.length === 0) return;
    const index = list.indexOf(from);
    const next = list[(index + offset + list.length) % list.length]!;
    for (const el of items) el.tabIndex = el === next ? 0 : -1;
    next.focus();
  };

  const buildTile = (meta: (typeof allMetas)[number], rarity: string, sub?: string): HTMLLIElement => {
    const item = document.createElement('li');
    item.className = 'sdq-palette__item';
    item.draggable = true;
    item.setAttribute('data-component-type', meta.type);
    item.setAttribute('role', 'button');
    item.setAttribute('aria-label', tReplace('palette.addAria', { name: meta.label }));
    item.title = meta.label;
    item.tabIndex = -1;
    item.dataset.rarity = rarity;
    const glyph = document.createElement('span');
    glyph.className = 'sdq-palette__glyph';
    glyph.append(runeIcon(meta.type));
    const name = document.createElement('span');
    name.className = 'sdq-palette__name';
    name.textContent = meta.label;
    item.append(glyph, name);
    if (sub) {
      const subEl = document.createElement('span');
      subEl.className = 'sdq-palette__sub';
      subEl.textContent = sub;
      item.append(subEl);
    }
    if (lock) {
      const locked = document.createElement('span');
      locked.className = 'sdq-palette__locked';
      locked.setAttribute('data-testid', `palette-locked-${meta.type}`);
      const lockText = document.createElement('span');
      locked.append(padlockIcon(), lockText);
      const fresh = document.createElement('span');
      fresh.className = 'sdq-palette__new';
      item.append(locked, fresh);
      const apply = (): void => {
        const isLocked = lock.isLocked(meta.type);
        item.draggable = !isLocked;
        if (isLocked) item.setAttribute('aria-disabled', 'true');
        else item.removeAttribute('aria-disabled');
        locked.hidden = !isLocked;
        const why = lock.lockedText?.(meta.type) ?? t('rogue.locked.text');
        lockText.textContent = why;
        const isNew = !isLocked && (lock.isNew?.(meta.type) ?? false);
        fresh.hidden = !isNew;
        fresh.textContent = t('rogue.palette.new');
        const lockedAria = lock.lockedText ? `${meta.label}: ${why}` : tReplace('rogue.locked.aria', { name: meta.label });
        item.setAttribute('aria-label', isLocked ? lockedAria : tReplace('palette.addAria', { name: meta.label }));
        item.title = isLocked ? `${meta.label}: ${why}` : meta.label;
      };
      apply();
      lockAppliers.push(apply);
    }

    item.addEventListener('keydown', (event: KeyboardEvent) => {
      switch (event.key) {
        case 'i':
        case 'I':
          if (event.ctrlKey || event.metaKey || event.altKey) break;
          event.preventDefault();
          void openRune(meta.type, item);
          break;
        case 'Enter':
        case ' ':
          event.preventDefault();
          placeFromKeyboard(meta.type);
          break;
        case 'ArrowDown':
        case 'ArrowRight':
          event.preventDefault();
          focusItem(item, 1);
          break;
        case 'ArrowUp':
        case 'ArrowLeft':
          event.preventDefault();
          focusItem(item, -1);
          break;
        case 'Home':
          event.preventDefault();
          visibleItems()[0]?.focus();
          break;
        case 'End':
          event.preventDefault();
          visibleItems().at(-1)?.focus();
          break;
        default:
          break;
      }
    });

    item.addEventListener('dragstart', (event: DragEvent) => {
      if (refuse(meta.type)) {
        event.preventDefault();
        return;
      }
      if (!event.dataTransfer) {
        return;
      }
      suppressClickUntil = Date.now() + 500;
      event.dataTransfer.setData(PALETTE_MIME_TYPE, meta.type);
      // Some browsers only expose text/* during drop — keep a plain fallback.
      event.dataTransfer.setData('text/plain', meta.type);
      event.dataTransfer.effectAllowed = 'copy';
    });

    item.addEventListener('click', () => {
      if (Date.now() < suppressClickUntil) {
        return;
      }
      if (refuse(meta.type)) return;
      const coarse = isCoarsePointer();
      const phone = isPhoneLayout();
      // HTML5 DnD is unreliable on touch — tap-to-add is the mobile path.
      if (!coarse && !phone) {
        return;
      }
      const target = resolvePaletteDropTarget(options.dropTarget);
      if (!target) {
        return;
      }
      const point = centerOf(target);
      dispatchPalettePlace(target, meta.type, point.clientX, point.clientY, 'tap');
      options.onTapPlace?.(meta.type);
      closeDrawer();
    });

    // Desktop keeps hover glossary; touch devices skip sticky tooltips on tap-add.
    if (!isCoarsePointer()) {
      bindComponentTooltip(item, meta.type);
      const learn = document.createElement('span');
      learn.className = 'sdq-palette__learn';
      learn.setAttribute('aria-hidden', 'true');
      learn.setAttribute('data-testid', `palette-learn-${meta.type}`);
      learn.title = tReplace('runes.learnAria', { name: meta.label });
      learn.addEventListener('mousedown', (event) => event.stopPropagation());
      learn.addEventListener('click', (event) => {
        event.stopPropagation();
        event.preventDefault();
        void openRune(meta.type, item);
      });
      item.append(learn);
      item.setAttribute('aria-keyshortcuts', 'I');
    }
    items.push(item);
    return item;
  };

  const buildSchool = (
    key: string,
    heading: HTMLElement,
    open: boolean,
    metas: readonly (typeof allMetas)[number][],
    rarityOf: (m: (typeof allMetas)[number]) => string,
  ): HTMLElement => {
    const section = document.createElement('section');
    section.className = 'sdq-palette__section';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'sdq-palette__school-toggle';
    toggle.setAttribute('data-testid', `palette-school-${key}`);
    const list = document.createElement('ul');
    list.className = 'sdq-palette__list';
    list.id = `sdq-palette-${key}-${Math.random().toString(36).slice(2, 8)}`;
    toggle.setAttribute('aria-controls', list.id);
    toggle.append(chromeIcon('chevron', 'sdq-palette__chev'), heading);
    const setOpen = (next: boolean): void => {
      toggle.setAttribute('aria-expanded', String(next));
      list.hidden = !next;
    };
    setOpen(open);
    toggle.addEventListener('click', () => setOpen(list.hidden));
    for (const meta of metas) list.append(buildTile(meta, rarityOf(meta)));
    section.append(toggle, list);
    return section;
  };

  const rarityOfMeta = (m: (typeof allMetas)[number]): string => CATEGORY_RARITY[m.category];
  const suggested = (options.suggested ?? []).filter((type) => metaByType.has(type) && !lock?.isLocked(type)).slice(0, 4);
  if (suggested.length > 0) {
    const heading = document.createElement('h3');
    heading.className = 'sdq-palette__category';
    const name = document.createElement('span');
    heading.append(name);
    rarityWords.push(() => {
      name.textContent = t('palette.suggested');
    });
    const section = buildSchool('suggested', heading, true, suggested.map((type) => metaByType.get(type)!), rarityOfMeta);
    section.setAttribute('data-testid', 'palette-suggested');
    browse.append(section);
  }

  const openSchool = options.openSchools ?? 'all';
  for (const category of PALETTE_CATEGORY_ORDER) {
    const components = grouped.get(category);
    if (!components?.length) {
      continue;
    }
    const rarity = CATEGORY_RARITY[category];
    const heading = document.createElement('h3');
    heading.className = 'sdq-palette__category';
    heading.style.color = categoryColor(category);
    const headingName = document.createElement('span');
    headingName.setAttribute('data-palette-category', category);
    headingName.textContent = PALETTE_CATEGORY_LABELS[category];
    const headingRarity = document.createElement('span');
    headingRarity.className = 'sdq-palette__rarity';
    headingRarity.setAttribute('data-rarity-word', rarity);
    heading.append(schoolIcon(category, 'sdq-palette__school'), headingName, headingRarity);
    rarityWords.push(() => {
      headingName.textContent = t(`category.${category}`);
      headingRarity.textContent = `${t(`rarity.${rarity}`)} · ${components.length}`;
      headingRarity.title = `${t('rarity.hint.title')} ${t(`rarity.hint.${rarity}`)}`;
    });
    const open = openSchool === 'all' ? true : openSchool(category);
    const section = buildSchool(category, heading, open, components, () => rarity);
    section.setAttribute('data-category', category);
    section.dataset.rarity = rarity;
    browse.append(section);
  }
  const firstTile = items[0];
  if (firstTile) firstTile.tabIndex = 0;

  /* ── search ─────────────────────────────────────── */
  const resultTiles: HTMLLIElement[] = [];
  const markActive = (): void => {
    resultTiles.forEach((el, i) => {
      el.dataset.active = String(i === activeResult);
      if (i === activeResult) searchInput.setAttribute('aria-activedescendant', el.id);
    });
  };
  const renderResults = (): void => {
    for (const el of resultTiles) {
      const at = items.indexOf(el);
      if (at >= 0) items.splice(at, 1);
      el.remove();
    }
    resultTiles.length = 0;
    const locale = getLocale();
    resultTypes = query ? searchComponents(query, allMetas) : [];
    activeResult = 0;
    results.hidden = !query;
    browse.hidden = Boolean(query);
    clearBtn.hidden = !query;
    slashKbd.hidden = Boolean(query);
    searchInput.removeAttribute('aria-activedescendant');
    if (!query) {
      refreshChrome();
      return;
    }
    resultsStatus.textContent =
      resultTypes.length === 0
        ? tReplace('palette.noResults', { q: query })
        : resultTypes.length === 1
          ? tReplace('palette.result1', { q: query })
          : tReplace('palette.results', { n: resultTypes.length, q: query });
    for (const [i, type] of resultTypes.entries()) {
      const meta = metaByType.get(type)!;
      const sub = [t(`category.${meta.category}`), componentUse(type, locale)].filter(Boolean).join(' · ');
      const tile = buildTile(meta, rarityOfMeta(meta), sub);
      tile.id = `${resultsList.id}-${i}`;
      tile.dataset.paletteOrigin = 'search';
      resultTiles.push(tile);
      resultsList.append(tile);
    }
    markActive();
    refreshChrome();
  };
  const setQuery = (next: string): void => {
    query = next.trim();
    if (searchInput.value.trim() !== query) searchInput.value = next;
    renderResults();
  };
  searchInput.addEventListener('input', () => setQuery(searchInput.value));
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (resultTiles.length === 0) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      activeResult = (activeResult + step + resultTiles.length) % resultTiles.length;
      markActive();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const type = resultTypes[activeResult];
      if (type) placeFromKeyboard(type);
      return;
    }
    if (event.key === 'Escape') {
      if (query) {
        event.preventDefault();
        event.stopPropagation();
        setQuery('');
      } else {
        searchInput.blur();
      }
    }
  });
  clearBtn.addEventListener('click', () => {
    setQuery('');
    searchInput.focus();
  });

  palette.append(footer);
  const learnAll = document.createElement('p');
  learnAll.className = 'sdq-palette__learn-all';
  learnAllBtn = document.createElement('button');
  learnAllBtn.type = 'button';
  learnAllBtn.setAttribute('data-testid', 'palette-runes');
  learnAllBtn.setAttribute('aria-haspopup', 'dialog');
  learnAllBtn.textContent = t('runes.palette');
  const learnAllEl = learnAllBtn;
  learnAllBtn.addEventListener('click', () => void openRune(null, learnAllEl));
  learnAll.append(learnAllBtn);
  palette.append(learnAll);
  refreshChrome();

  container.append(backdrop, fab, palette);
  const applyRarityWords = (): void => {
    for (const apply of rarityWords) apply();
  };
  applyRarityWords();

  const detachDropTarget = options.dropTarget
    ? attachDropTarget(options.dropTarget)
    : () => undefined;

  if (isPhoneLayout()) {
    closeDrawer();
  }

  return {
    root: palette,
    fab,
    backdrop,
    open: openDrawer,
    close: closeDrawer,
    toggle: toggleDrawer,
    isOpen: () => !palette.classList.contains('sdq-palette--collapsed'),
    focusSearch() {
      if (palette.classList.contains('sdq-palette--collapsed')) {
        userCollapsed = false;
        openDrawer();
        refreshChrome();
      }
      searchInput.focus();
      searchInput.select();
    },
    setQuery,
    getResults: () => [...resultTypes],
    refreshLocks() {
      for (const apply of lockAppliers) apply();
    },
    setVisible(visible: boolean) {
      palette.hidden = !visible;
      fab.hidden = !visible;
      backdrop.hidden = !visible;
      if (!visible) {
        closeDrawer();
      } else if (!isPhoneLayout() && !userCollapsed) {
        openDrawer();
      }
    },
    destroy() {
      detachDropTarget();
      if (typeof window !== 'undefined') {
        window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      }
      backdrop.remove();
      fab.remove();
      palette.remove();
    },
  };
}
