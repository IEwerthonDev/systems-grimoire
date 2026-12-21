import type { WaitingRoomPass } from '@sdq/shared';
import { playSfx } from '../audio/sfx';
import type { SessionHeader } from './session-header';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { chromeIcon, type ChromeGlyph } from '../theme/ui-glyphs';
import type { CanvasMode } from './canvas-shortcuts';
import { MQ, layoutBand, type LayoutBand } from './breakpoints';

/**
 * Canvas v2 (CANVAS-V2 §0–2): "mundo em cima, mão embaixo".
 * Desktop: session bar with mode tabs · left rail (Missão · Grimório · Versões) + one open panel ·
 * HUD of the simulated world above the canvas · hand strip (edit/navigation) under it ·
 * right column reserved for the panels. ≤900px keeps the phone dock, tab bar and sheets.
 */
/** `rogue` = aba Ultimato; `codex` = Catálogo (Códex de maldições), também do Ultimato. */
export type CanvasTabId = 'incident' | 'rogue' | 'codex' | 'inspector' | 'findings' | 'metrics' | 'mentor' | 'interviewer' | 'workload' | 'chaos';

export interface CanvasPanelTab {
  id: CanvasTabId;
  labelKey: string;
  root: HTMLElement;
  open?: () => void;
  close?: () => void;
}

export interface CanvasMenuItem {
  element: HTMLElement;
  /** Only shown on phone layouts (e.g. Problema, which lives in the header on desktop). */
  phoneOnly?: boolean;
}

export type LeftPanelId = 'mission' | 'grimoire' | 'versions';

/** A panel of the left rail; only one is open at a time (CANVAS-V2 §1.1). */
export interface CanvasLeftPanel {
  id: LeftPanelId;
  labelKey: string;
  icon: ChromeGlyph | 'grimoire';
  open(): void;
  close(): void;
  isOpen(): boolean;
}

export interface MountCanvasLayoutOptions {
  header: SessionHeader;
  tabs: CanvasPanelTab[];
  simControls: HTMLElement;
  /** "Carga 90/10 ▾" popover, next to the RPS field in the HUD. */
  loadControl?: HTMLElement | null;
  zoomBar?: HTMLElement | null;
  historyBar?: HTMLElement | null;
  submit?: HTMLElement | null;
  problemButton?: HTMLElement | null;
  menuItems: CanvasMenuItem[];
  leftPanels?: CanvasLeftPanel[];
  /** Modes offered in the bar; Desastre needs the failure catalog, so the Ultimato leaves it out. */
  modes?: CanvasMode[];
  onMode?(mode: CanvasMode): void;
  onToggleMap?(): void;
  onToggleLock?(): void;
  onOpenShortcuts?(): void;
  /** The Systems Grimoire seal left of the mode tabs: back to the mission board. */
  onHome?(): void;
  onOpenPalette(): void;
  onClosePalette?(): void;
  isPhone?: () => boolean;
}

export interface CapacityReadout {
  /** null → empty drawing */
  maxRps: number | null;
  currentRps: number;
  bottleneck: string | null;
  ceiling?: boolean;
  /** Mission load (the cost cap's reference RPS): the status line says if it holds and the headroom. */
  missionRps?: number | null;
  /** The cost check's own verdict at the mission load, when there is one (wins over maxRps). */
  missionOk?: boolean | null;
  /** AD-161: a waiting room accepts up to maxRps but lets only `passRps` through; the rest waits in line. */
  waitingRoom?: WaitingRoomPass | null;
  /** The horde is on: the bottleneck card already says "Gargalo" with its why, so the line does not name it again. */
  running?: boolean;
}

export interface CanvasLayout {
  panel: HTMLElement;
  dock: HTMLElement;
  /** Desktop: HUD of the simulated world, on top of the canvas. */
  hud: HTMLElement;
  /** Desktop: hand strip (undo/redo, hint, Mapa, zoom, fit, lock), under the canvas. */
  hand: HTMLElement;
  tabbar: HTMLElement;
  setMode(mode: CanvasMode): void;
  getMode(): CanvasMode;
  setLocked(locked: boolean): void;
  setMapOpen(open: boolean): void;
  /** Opens one left panel (closing the others) or, with null, collapses the left column. */
  setLeftPanel(id: LeftPanelId | null): void;
  getLeftPanel(): LeftPanelId | null;
  /** Ctrl+B: collapse the open left panel, or reopen the last one. */
  toggleLeft(): void;
  /** Re-reads which left panel is open (a panel closed itself, e.g. the Grimório's ‹). */
  syncLeft(): void;
  setRailBadge(id: LeftPanelId, count: number): void;
  setActive(active: boolean): void;
  selectTab(id: CanvasTabId): void;
  /** Opens the side panel (the sheet on the phone) on this tab, without moving focus (AD-191). */
  revealTab(id: CanvasTabId): void;
  getSelectedTab(): CanvasTabId | null;
  setPanelOpen(open: boolean): void;
  isPanelOpen(): boolean;
  isSheetOpen(): boolean;
  closeSheet(): void;
  /** Touch: opens the Painéis sheet (portrait) or right drawer (landscape), optionally on a tab. */
  openSheet(tab?: CanvasTabId): void;
  getBand(): LayoutBand;
  closeMenu(): boolean;
  setBadge(id: CanvasTabId, count: number): void;
  /** Hides a tab (and its rail button); a hidden selected tab falls back to the first visible one. */
  setTabHidden(id: CanvasTabId, hidden: boolean): void;
  /** Phone: a one-time badge on Painéis without opening the sheet (incident start). */
  flagPanels(on: boolean): void;
  setCapacity(readout: CapacityReadout): void;
  /** v2 mission: the current goal at the end of the HUD status line (MISSOES-V2 §5.4); null hides it. */
  setMissionGoal(text: string | null): void;
  /** v2 mission: "3/5" on the Missão button of the phone bars (MISSOES-V2 §5.4); null hides it. */
  setMissionProgress(progress: { done: number; total: number } | null): void;
  setCost(monthlyUsd: number | null): void;
  /** Submeter: header corner on desktop, last tab-bar slot on phones. */
  attachSubmit(el: HTMLElement): void;
  /** Carga popover: HUD on desktop, phone dock otherwise. */
  attachLoad(el: HTMLElement): void;
  destroy(): void;
}

export const CANVAS_LAYOUT_CLASS = 'sdq-cv-on';
export const CANVAS_PANEL_CLOSED_CLASS = 'sdq-cv-panel-closed';
export const CANVAS_NO_PANEL_CLASS = 'sdq-cv-no-panel';
export const CANVAS_LEFT_OPEN_CLASS = 'sdq-cv-left-open';

export function formatRpsNumber(rps: number, locale: string): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', {
    maximumFractionDigits: 0,
  }).format(Math.round(rps));
}

/** Text of the capacity readout next to the traffic slider ("Aguenta até N RPS; gargalo: X"). */
export function capacityText(readout: CapacityReadout, locale: string): { text: string; over: boolean } {
  if (readout.maxRps == null) {
    return { text: t('canvas.capacity.empty'), over: false };
  }
  if (readout.maxRps < 1 && readout.bottleneck) {
    return {
      text: `${t('canvas.capacity.over')} ${t('canvas.capacity.bottleneckOnly').replace('{node}', readout.bottleneck)}`,
      over: true,
    };
  }
  const rps = formatRpsNumber(readout.maxRps, locale);
  const room = readout.waitingRoom;
  if (room) {
    const key = readout.ceiling || !readout.bottleneck
      ? 'canvas.capacity.waitingRoomCeiling'
      : room.isBottleneck
        ? 'canvas.capacity.waitingRoomSelf'
        : 'canvas.capacity.waitingRoom';
    const base = t(key)
      .replace('{rps}', rps)
      .replace('{pass}', formatRpsNumber(room.passRps, locale))
      .replace('{room}', room.label)
      .replace('{node}', readout.bottleneck ?? '');
    const over = !readout.ceiling && readout.currentRps > readout.maxRps;
    return { text: over ? `${t('canvas.capacity.over')} ${base}` : base, over };
  }
  if (readout.ceiling || !readout.bottleneck) {
    return { text: t('canvas.capacity.ceiling').replace('{rps}', rps), over: false };
  }
  const over = readout.currentRps > readout.maxRps;
  if (over && readout.running) return { text: `${t('canvas.capacity.over')} ${t('canvas.capacity.holds').replace('{rps}', rps)}`, over };
  const base = t('canvas.capacity.ok').replace('{rps}', rps).replace('{node}', readout.bottleneck);
  return { text: over ? `${t('canvas.capacity.over')} ${base}` : base, over };
}

/** "na carga da missão (1.000 RPS) sobra 4×" / "não aguenta a carga da missão (1.000 RPS)". */
export function missionLoadText(readout: CapacityReadout, locale: string): { text: string; short: boolean } | null {
  if (readout.maxRps == null || !readout.missionRps || readout.missionRps <= 0) return null;
  const rps = formatRpsNumber(readout.missionRps, locale);
  if (readout.missionOk === false || (readout.missionOk == null && readout.maxRps < readout.missionRps)) {
    return { text: t('canvas.status.missionShort').replace('{rps}', rps), short: true };
  }
  const ratio = Math.max(1, readout.maxRps / readout.missionRps);
  const n = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: ratio < 10 ? 1 : 0 }).format(
    Math.floor(ratio * 10) / 10,
  );
  return { text: t('canvas.status.missionSpare').replace('{rps}', rps).replace('{n}', n), short: false };
}

function injectStyles(): void {
  if (document.getElementById('sdq-canvas-layout-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-canvas-layout-styles';
  style.textContent = `
    :root {
      --cv-top: calc(56px + env(safe-area-inset-top, 0px));
      --cv-rail: 64px;
      --cv-leftw: 256px;
      --cv-left: var(--cv-rail);
      --cv-right: 352px;
      --cv-hud: 0px;
      --cv-dock: 0px;
      --cv-tabbar: 0px;
    }
    html.${CANVAS_LAYOUT_CLASS} { --cv-hud: 84px; --cv-dock: 48px; }
    html.${CANVAS_LAYOUT_CLASS}.${CANVAS_LEFT_OPEN_CLASS} { --cv-left: calc(var(--cv-rail) + var(--cv-leftw)); }
    html.${CANVAS_PANEL_CLOSED_CLASS} { --cv-right: 76px; }
    html.${CANVAS_NO_PANEL_CLASS} { --cv-right: 0px; }
    html.${CANVAS_LAYOUT_CLASS} #blueprint-root {
      top: calc(var(--cv-top) + var(--cv-hud));
      left: var(--cv-left);
      right: var(--cv-right);
      bottom: calc(var(--cv-dock) + var(--cv-tabbar));
    }
    html.${CANVAS_LAYOUT_CLASS} .sdq-problem-tab { display: none !important; }
    .sdq-mentor-fab,
    .sdq-workload-fab,
    .sdq-live-metrics-fab,
    .sdq-chaos-lab-fab,
    html.${CANVAS_LAYOUT_CLASS} .sdq-mentor-backdrop,
    html.${CANVAS_LAYOUT_CLASS} .sdq-workload-backdrop,
    html.${CANVAS_LAYOUT_CLASS} .sdq-live-metrics-backdrop,
    html.${CANVAS_LAYOUT_CLASS} .sdq-chaos-lab-backdrop,
    html.${CANVAS_LAYOUT_CLASS} .sdq-palette-fab { display: none !important; }
    .sdq-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

    /* ── right column (reserved for the panels) ── */
    .sdq-cv-panel {
      position: fixed;
      top: var(--cv-top);
      right: 0;
      bottom: 0;
      width: var(--cv-right);
      z-index: 12;
      display: flex;
      flex-direction: column;
      background: var(--g-crypt);
      border-left: 1px solid var(--g-line-iron);
      font-family: var(--g-font-body);
      color: var(--g-bone);
    }
    .sdq-cv-panel[hidden], .sdq-cv-dock[hidden], .sdq-cv-tabbar[hidden], .sdq-cv-hud[hidden], .sdq-cv-hand[hidden], .sdq-cv-lrail[hidden], .sdq-cv-modes[hidden] { display: none !important; }
    .sdq-cv-panel__head {
      display: flex;
      align-items: flex-end;
      gap: 4px;
      padding: 0 4px 0 8px;
      border-bottom: 1px solid var(--g-line-iron);
    }
    .sdq-cv-panel__tabs {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
    }
    .sdq-cv-panel__tabrow {
      display: flex;
      flex-wrap: wrap;
      gap: 2px;
      min-width: 0;
    }
    .sdq-cv-panel__tabrow[hidden] { display: none; }
    .sdq-cv-tab[data-tab="incident"] { order: -2; }
    @media ${MQ.desktop} {
      .sdq-cv-panel__tabrow[data-incident="true"], .sdq-cv-panel__tabrow[data-dense="true"] { gap: 0; flex-wrap: nowrap; }
      .sdq-cv-panel__tabrow[data-incident="true"] .sdq-cv-tab, .sdq-cv-panel__tabrow[data-dense="true"] .sdq-cv-tab { flex: 0 1 auto; min-width: 0; padding: 0 4px; gap: 3px; font-size: 13px; }
      .sdq-cv-panel__tabrow[data-incident="true"] .sdq-cv-tab > span:first-child, .sdq-cv-panel__tabrow[data-dense="true"] .sdq-cv-tab > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    }
    .sdq-cv-tab {
      flex: none;
      min-height: var(--g-touch);
      padding: 0 7px;
      background: none;
      border: 0;
      border-bottom: 2px solid transparent;
      color: var(--g-ash);
      font: 700 14px var(--g-font-body);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .sdq-cv-tab:hover { color: var(--g-bone); }
    .sdq-cv-tab[aria-selected="true"] { color: var(--g-bone); border-bottom-color: var(--g-arcane); }
    .sdq-cv-tab[hidden], .sdq-cv-rail button[hidden] { display: none !important; }
    @media ${MQ.desktop} { .sdq-cv-tab[data-tab="chaos"] { order: -1; } }
    .sdq-cv-tab[data-tab="incident"] { color: var(--g-hot); }
    .sdq-cv-tab[data-tab="incident"][aria-selected="true"] { color: var(--g-bone); border-bottom-color: var(--g-hot); }
    .sdq-cv-badge {
      min-width: 20px;
      height: 20px;
      padding: 0 5px;
      display: inline-grid;
      place-items: center;
      font: 700 12px var(--g-font-mono);
      color: var(--g-ink);
      background: var(--g-warn);
      border-radius: var(--g-r-badge);
    }
    .sdq-cv-badge[hidden] { display: none; }
    .sdq-cv-iconbtn {
      flex: none;
      width: var(--g-touch);
      height: var(--g-touch);
      display: inline-grid;
      place-items: center;
      background: none;
      border: 1px solid transparent;
      border-radius: var(--g-r-ctl);
      color: var(--g-ash);
      cursor: pointer;
      font: 700 18px/1 var(--g-font-body);
    }
    .sdq-cv-iconbtn:hover { color: var(--g-bone); background: var(--g-stone); border-color: var(--g-line-iron); }
    .sdq-cv-iconbtn svg { width: 20px; height: 20px; }
    .sdq-cv-panel__body {
      flex: 1;
      min-height: 0;
      overflow: auto;
      overscroll-behavior: contain;
      padding: 12px;
    }
    .sdq-cv-panel__body > [data-cv-tab] {
      position: static !important;
      inset: auto !important;
      width: auto !important;
      max-width: none !important;
      max-height: none !important;
      transform: none !important;
      visibility: visible !important;
      pointer-events: auto !important;
      box-shadow: none !important;
      border: 0 !important;
      border-radius: 0 !important;
      padding: 0 !important;
      margin: 0 !important;
      background: transparent !important;
      overflow: visible !important;
      font-size: 14px;
    }
    .sdq-cv-panel__body > [data-cv-tab]:not([data-cv-active]) { display: none !important; }
    .sdq-cv-panel__body > [data-cv-tab],
    .sdq-cv-panel__body > [data-cv-tab] :is(p, li, h3, h4, label, button, summary, span, div):not([class*="value"]):not([class*="num"]):not([class*="metric"]):not([class*="stat"]):not(code) {
      font-family: var(--g-font-body);
      letter-spacing: 0;
    }
    .sdq-cv-panel__body [class$="__collapse"] { display: none !important; }
    .sdq-cv-panel__body [class$="__title"]:first-child { display: none; }
    .sdq-cv-rail {
      display: none;
      flex-direction: column;
      gap: 4px;
      padding: 8px 6px;
      overflow-y: auto;
    }
    html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel { width: 76px; }
    html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel__head,
    html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel__body { display: none; }
    html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-rail { display: flex; }
    .sdq-cv-rail button, .sdq-cv-lrail__btn {
      min-height: 56px;
      padding: 4px 2px;
      display: grid;
      place-items: center;
      gap: 2px;
      background: none;
      border: 1px solid transparent;
      border-radius: var(--g-r-ctl);
      color: var(--g-ash);
      font: 700 12px/1.1 var(--g-font-body);
      cursor: pointer;
      text-align: center;
    }
    .sdq-cv-rail button:hover, .sdq-cv-lrail__btn:hover { color: var(--g-bone); background: var(--g-stone); border-color: var(--g-line-iron); }
    .sdq-cv-lrail__btn svg { width: 20px; height: 20px; }

    /* ── left rail: Missão · Grimório · Versões, one panel open at a time ── */
    .sdq-cv-lrail {
      position: fixed;
      top: var(--cv-top);
      left: 0;
      bottom: 0;
      width: var(--cv-rail);
      z-index: 13;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 6px;
      background: var(--g-crypt);
      border-right: 1px solid var(--g-line-iron);
      font-family: var(--g-font-body);
    }
    .sdq-cv-lrail__btn { position: relative; width: 100%; }
    .sdq-cv-lrail__btn[aria-pressed="true"] { color: var(--g-bone); background: var(--g-arcane-night); border-color: var(--g-arcane); }
    .sdq-cv-lrail__btn .sdq-cv-badge { position: absolute; top: 2px; right: 4px; background: var(--g-arcane); }
    .sdq-cv-lrail__spacer { flex: 1; }
    .sdq-cv-lrail__keys kbd {
      display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 5px;
      border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); background: var(--g-stone);
      color: var(--g-ash); font: 600 12px var(--g-font-mono);
    }

    /* ── mode tabs in the session bar, the seal on their left ── */
    .sdq-cv-center { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .sdq-cv-seal {
      flex: none;
      width: 36px;
      height: 36px;
      display: inline-grid;
      place-items: center;
      padding: 0;
      background: none;
      border: 1px solid transparent;
      border-radius: var(--g-r-ctl);
      cursor: pointer;
    }
    .sdq-cv-seal:hover { background: var(--g-stone); border-color: var(--g-line-iron); }
    .sdq-cv-seal img { width: 26px; height: 26px; display: block; }
    .sdq-cv-seal[hidden] { display: none; }
    .sdq-cv-modes {
      display: inline-flex;
      align-items: stretch;
      gap: 2px;
      padding: 3px;
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-ctl);
      background: var(--g-abyss);
    }
    .sdq-cv-modes button {
      min-height: 36px;
      padding: 0 12px;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: none;
      border: 1px solid transparent;
      border-radius: var(--g-r-ctl);
      color: var(--g-ash);
      font: 700 14px var(--g-font-body);
      cursor: pointer;
      white-space: nowrap;
    }
    .sdq-cv-modes button:hover { color: var(--g-bone); background: var(--g-stone); }
    .sdq-cv-modes button[aria-pressed="true"] { color: var(--g-bone); background: var(--g-arcane-night); border-color: var(--g-arcane); }
    .sdq-cv-modes svg { width: 16px; height: 16px; flex: none; }
    .sdq-cv-modes kbd {
      display: inline-grid; place-items: center; min-width: 20px; height: 20px; padding: 0 4px;
      border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl);
      color: var(--g-dust); font: 600 11px var(--g-font-mono);
    }
    html.${CANVAS_LAYOUT_CLASS} .sdq-session-header { grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 1fr) auto; }
    html.${CANVAS_LAYOUT_CLASS} .sdq-session-header__status { justify-content: flex-end; }
    @media ${MQ.desktop} { html.${CANVAS_LAYOUT_CLASS} .sdq-session-header__tools { display: none; } }

    /* ── HUD: the simulated world, on top of the canvas ── */
    .sdq-cv-hud {
      position: fixed;
      top: var(--cv-top);
      left: var(--cv-left);
      right: var(--cv-right);
      z-index: 12;
      display: flex;
      flex-direction: column;
      background: var(--g-crypt);
      border-bottom: 1px solid var(--g-line-iron);
      font-family: var(--g-font-body);
      container-type: inline-size;
      container-name: cvhud;
    }
    .sdq-cv-hud__row {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 52px;
      padding: 6px 12px;
    }
    .sdq-cv-hud .sdq-sim-controls { display: contents; }
    .sdq-cv-hud .sdq-sim-controls__start { order: 1; min-height: 40px; }
    .sdq-cv-hud .sdq-sim-controls__rps { order: 2; }
    .sdq-cv-hud .sdq-sim-controls__field--traffic { order: 3; flex: 0 1 140px; min-width: 96px; max-width: 160px; align-self: flex-end; padding-bottom: 6px; }
    .sdq-cv-hud .sdq-sim-controls__field--traffic label { display: none; }
    .sdq-cv-hud .sdq-sim-controls__field--rw { display: none; }
    .sdq-cv-hud .sdq-load { order: 4; }
    .sdq-cv-hud .sdq-load__btn { min-height: 40px; align-items: center; }
    .sdq-cv-hud .sdq-load__pop { bottom: auto; top: calc(100% + 10px); }
    .sdq-cv-hud .sdq-sim-controls__clock { order: 6; margin-left: auto; }
    .sdq-cv-hud .sdq-sim-controls__speed { order: 7; }
    .sdq-cv-hud .sdq-cv-capacity {
      margin: 0;
      padding: 6px 12px;
      border-top: 1px solid var(--g-line-iron);
      font: 500 14px/1.35 var(--g-font-body);
      color: var(--g-ash);
    }
    @container cvhud (max-width: 760px) {
      .sdq-cv-hud .sdq-sim-controls__field--traffic { display: none; }
      .sdq-cv-hud .sdq-sim-controls__clock span:first-child { display: none; }
      .sdq-cv-hud .sdq-cv-capacity { font-size: 13px; }
    }
    @container cvhud (max-width: 600px) {
      .sdq-cv-hud__row { gap: 8px; }
      .sdq-cv-hud .sdq-load__btn b { display: none; }
    }

    /* ── hand strip: editing and navigation, under the canvas ── */
    .sdq-cv-hand {
      position: fixed;
      left: var(--cv-left);
      right: var(--cv-right);
      bottom: var(--cv-tabbar);
      height: var(--cv-dock);
      z-index: 12;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 0 8px;
      background: var(--g-crypt);
      border-top: 1px solid var(--g-line-iron);
      font-family: var(--g-font-body);
      container-type: inline-size;
      container-name: cvhand;
    }
    .sdq-cv-hand .sdq-blueprint-history { position: static; display: flex; flex-direction: row; gap: 2px; }
    .sdq-cv-hand .sdq-blueprint-history button,
    .sdq-cv-hand__btn,
    .sdq-cv-hand .sdq-blueprint-zoom button {
      position: relative;
      flex: none;
      min-width: 36px;
      height: 36px;
      padding: 0 8px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      background: none;
      border: 1px solid transparent;
      border-radius: var(--g-r-ctl);
      color: var(--g-ash);
      font: 700 14px var(--g-font-body);
      cursor: pointer;
      white-space: nowrap;
    }
    .sdq-cv-hand .sdq-blueprint-history button { padding: 0; width: 36px; min-width: 36px; min-height: 36px; }
    .sdq-cv-hand svg { width: 18px; height: 18px; flex: none; }
    .sdq-cv-hand .sdq-blueprint-history button:hover:not(:disabled),
    .sdq-cv-hand__btn:hover,
    .sdq-cv-hand .sdq-blueprint-zoom button:hover { color: var(--g-bone); background: var(--g-stone); border-color: var(--g-line-iron); }
    .sdq-cv-hand .sdq-blueprint-history button:disabled { opacity: 0.45; cursor: default; }
    .sdq-cv-hand__btn[aria-pressed="true"] { color: var(--g-bone); background: var(--g-arcane-night); border-color: var(--g-arcane); }
    .sdq-cv-hand__hint {
      flex: 1 1 0;
      min-width: 0;
      margin: 0 6px;
      font: 500 13px/1.25 var(--g-font-body);
      color: var(--g-dust);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .sdq-cv-hand__sep { width: 1px; height: 24px; flex: none; background: var(--g-line-iron); }
    .sdq-cv-hand .sdq-blueprint-zoom { position: static; display: flex; flex-direction: row; align-items: center; gap: 2px; }
    .sdq-cv-hand .sdq-blueprint-zoom [data-testid="canvas-fit"] .sdq-blueprint-fit__label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    .sdq-cv-zoom-value { min-width: 44px; text-align: center; font: 600 12px var(--g-font-mono); color: var(--g-ash); }
    @container cvhand (max-width: 640px) {
      .sdq-cv-hand__btn--map span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
      .sdq-cv-hand__hint { font-size: 12px; }
    }
    @container cvhand (max-width: 520px) {
      .sdq-cv-hand [data-testid="canvas-zoom-in"],
      .sdq-cv-hand [data-testid="canvas-zoom-out"] { display: none; }
    }
    html[data-cv-mode="diagram"] .sdq-cv-hud,
    html[data-cv-mode="diagram"] .sdq-cv-hand { display: none !important; }
    html[data-cv-mode="diagram"] { --cv-hud: 0px; --cv-dock: 0px; }

    /* ── phone dock (≤900px): simulation at the thumb ── */
    .sdq-cv-dock {
      position: fixed;
      left: var(--cv-left);
      right: var(--cv-right);
      bottom: var(--cv-tabbar);
      height: var(--cv-dock);
      z-index: 12;
      display: none;
      align-items: center;
      gap: 16px;
      padding: 0 12px;
      background: var(--g-crypt);
      border-top: 1px solid var(--g-line-iron);
      font-family: var(--g-font-body);
      container-type: inline-size;
      container-name: cvdock;
    }
    .sdq-cv-dock > .sdq-sim-controls { flex: 0 0 auto; }
    .sdq-cv-dock .sdq-sim-controls__field--rw label span:first-child { display: none; }
    @container cvdock (max-width: 820px) {
      .sdq-cv-dock .sdq-sim-controls__field { min-width: 104px; flex-basis: 110px; }
    }
    .sdq-cv-capacity {
      flex: 1 1 0;
      min-width: 0;
      margin: 0;
      font: 500 14px/1.25 var(--g-font-body);
      color: var(--g-ash);
    }
    .sdq-cv-capacity[data-over="true"], .sdq-cv-capacity [data-short="true"] { color: var(--g-hot); }
    .sdq-cv-capacity b { font: 600 13px var(--g-font-mono); color: inherit; }
    .sdq-cv-capacity__mission { color: var(--g-dust); }
    .sdq-cv-capacity__goal { color: var(--g-bone); }
    .sdq-cv-capacity__goal[hidden] { display: none; }
    .sdq-cv-count {
      min-width: 28px;
      height: 18px;
      padding: 0 4px;
      display: inline-grid;
      place-items: center;
      box-sizing: border-box;
      font: 700 11px var(--g-font-mono);
      font-variant-numeric: tabular-nums;
      color: var(--g-bone);
      background: var(--g-stone-hi);
      border: 1px solid var(--g-line-iron);
      border-radius: var(--g-r-badge);
    }
    .sdq-cv-count[data-done="true"] { color: var(--g-ok); border-color: color-mix(in srgb, var(--g-ok) 55%, transparent); }
    .sdq-cv-count[hidden] { display: none; }
    .sdq-cv-dock .sdq-blueprint-zoom {
      position: static;
      flex: none;
      display: flex;
      flex-direction: row;
      align-items: center;
      gap: 4px;
    }
    .sdq-cv-dock .sdq-blueprint-zoom button {
      width: auto;
      white-space: nowrap;
      min-width: 36px;
      height: 36px;
      padding: 0 8px;
      border-radius: var(--g-r-ctl);
      border: 1px solid var(--g-line-rune);
      background: var(--g-stone);
      color: var(--g-bone);
      font: 700 15px var(--g-font-body);
      cursor: pointer;
    }
    .sdq-cv-dock .sdq-blueprint-zoom svg { display: none; }
    .sdq-cv-dock .sdq-blueprint-zoom button:hover { border-color: var(--g-arcane-hi); background: var(--g-stone-hi); }

    .sdq-session-header .sdq-blueprint-history {
      position: static;
      display: flex;
      flex-direction: row;
      gap: 4px;
    }
    .sdq-session-header .sdq-submit-bar {
      position: static;
      transform: none;
      flex-direction: row;
      z-index: auto;
    }
    .sdq-submit-bar .sdq-submit-bar__button {
      min-height: var(--g-touch);
      padding: 0 18px;
      background: var(--g-parchment);
      border: 1px solid var(--g-parchment);
      color: var(--g-ink);
      border-radius: var(--g-r-ctl);
      font: 700 15px/1 var(--g-font-body);
      cursor: pointer;
    }
    .sdq-submit-bar .sdq-submit-bar__button:hover:not(:disabled) { background: var(--g-parchment-hi); border-color: var(--g-parchment-hi); }
    .sdq-session-header .sdq-submit-bar__error,
    .sdq-cv-tabbar .sdq-submit-bar__error {
      position: fixed;
      right: 12px;
      top: calc(var(--cv-top) + 8px);
      z-index: 40;
      max-width: 340px;
      background: var(--g-hot-night);
      border: 1px solid var(--g-hot);
      color: var(--g-bone);
      box-shadow: var(--g-float);
    }
    .sdq-cv-tabbar .sdq-submit-bar__error { top: auto; bottom: calc(var(--cv-tabbar) + var(--cv-dock) + 8px); left: 12px; }
    .sdq-cv-status-cost {
      display: inline-flex;
      align-items: baseline;
      gap: 6px;
      white-space: nowrap;
    }
    .sdq-cv-status-cost b { font: 600 14px var(--g-font-mono); color: var(--g-unique); }
    .sdq-cv-status-cost svg { width: 16px; height: 16px; color: var(--g-unique); align-self: center; }
    .sdq-session-header .sdq-timer { border-color: var(--g-line-rune); color: var(--g-bone); }
    .sdq-header-btn {
      min-height: 36px;
      padding: 0 12px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: var(--g-stone);
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-ctl);
      color: var(--g-bone);
      font: 700 14px var(--g-font-body);
      cursor: pointer;
      white-space: nowrap;
    }
    .sdq-header-btn:hover { border-color: var(--g-arcane-hi); background: var(--g-stone-hi); }
    .sdq-versions-btn__count { font: 600 13px var(--g-font-mono); color: var(--g-ash); }
    .sdq-versions-btn__count:empty { display: none; }
    .sdq-session-header .sdq-phase-back--in-header {
      min-height: 36px;
      padding: 0 10px;
    }

    .sdq-cv-more { position: relative; }
    .sdq-cv-menu {
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      z-index: 40;
      min-width: 240px;
      display: grid;
      gap: 2px;
      padding: 6px;
      background: var(--g-crypt);
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-panel);
      box-shadow: var(--g-float);
      /* com as Configurações abertas dentro, o menu cresce: rola por dentro e nunca passa do fim da tela */
      max-height: calc(100dvh - var(--cv-top, 56px) - 12px);
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .sdq-cv-menu[hidden] { display: none; }
    .sdq-cv-menu > *,
    .sdq-cv-menu .sdq-settings-root > button {
      width: 100%;
      min-height: var(--g-touch);
      display: flex;
      align-items: center;
      padding: 0 12px;
      background: none;
      border: 0;
      border-radius: var(--g-r-ctl);
      color: var(--g-bone);
      font: 500 15px var(--g-font-body);
      text-align: left;
      text-decoration: none;
      cursor: pointer;
    }
    .sdq-cv-menu > *:hover,
    .sdq-cv-menu .sdq-settings-root > button:hover { background: var(--g-stone-hi); }
    .sdq-cv-menu .sdq-settings-root { display: block; padding: 0; min-height: 0; }
    .sdq-cv-menu .sdq-settings-panel {
      position: static;
      width: auto;
      margin: 4px 0;
      box-shadow: none;
      background: var(--g-stone);
      border-color: var(--g-line-iron);
      font: 15px var(--g-font-body);
    }
    .sdq-cv-menu [data-phone-only] { display: none; }

    .sdq-cv-scrim { display: none; }
    .sdq-cv-tabbar { display: none; }

    /* ── desktop placement of the left panels next to the rail ── */
    @media ${MQ.desktop} {
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette {
        top: var(--cv-top);
        left: var(--cv-rail);
        bottom: 0;
        height: auto;
        max-height: none;
        width: var(--cv-leftw);
        padding: 14px 12px 16px;
        border-bottom: 0;
        border-right: 1px solid var(--g-line-iron);
        background: var(--g-crypt);
        z-index: 11;
      }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette.sdq-palette--collapsed { display: none; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-problem-drawer {
        top: var(--cv-top);
        left: var(--cv-rail);
        bottom: 0;
        height: auto;
        width: var(--cv-leftw);
        padding: 4px 0 0;
        transform: none;
        transition: none;
        display: none;
        z-index: 11;
        background: var(--g-crypt);
        border-right: 1px solid var(--g-line-iron);
        font: 15px/1.45 var(--g-font-body);
      }
      html.${CANVAS_LAYOUT_CLASS} .sdq-problem-drawer--open { display: flex; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-versions {
        left: var(--cv-rail);
        right: auto;
        width: var(--cv-leftw);
        z-index: 11;
        box-shadow: none;
        border-left: 0;
        border-right: 1px solid var(--g-line-iron);
      }
      html.${CANVAS_LAYOUT_CLASS} .sdq-session-header .sdq-problem-btn,
      html.${CANVAS_LAYOUT_CLASS} .sdq-session-header .sdq-versions-btn { display: none; }
    }

    /* 1101–1279: narrower left panel and right column; the HUD slider goes (the field stays). */
    @media (min-width: 1101px) and (max-width: 1279px) and (min-height: 501px) {
      :root { --cv-leftw: 220px; --cv-right: 316px; }
      .sdq-cv-modes button { padding: 0 10px; }
      .sdq-cv-modes kbd { display: none; }
      .sdq-cv-tab { padding: 0 5px; font-size: 13px; gap: 4px; }
      .sdq-cv-panel__tabrow[data-incident="true"] .sdq-cv-tab, .sdq-cv-panel__tabrow[data-dense="true"] .sdq-cv-tab { padding: 0 2px; font-size: 12px; }
      .sdq-cv-panel__head:has(.sdq-cv-panel__tabrow[data-dense="true"]) { padding-left: 4px; gap: 0; }
      .sdq-cv-panel__tabrow[data-incident="true"] .sdq-cv-badge, .sdq-cv-panel__tabrow[data-dense="true"] .sdq-cv-badge { min-width: 16px; height: 16px; padding: 0 3px; font-size: 11px; }
      .sdq-cv-hud .sdq-sim-controls__field--traffic { display: none; }
      .sdq-cv-hud .sdq-sim-controls__clock span:first-child { display: none; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__search kbd { display: none; }
    }

    @media (max-width: 1100px) and (min-width: 901px) and (min-height: 501px) {
      :root { --cv-leftw: 220px; --cv-right: 76px; }
      .sdq-cv-modes kbd { display: none; }
      .sdq-cv-modes button { padding: 0 8px; }
      .sdq-cv-hud .sdq-sim-controls__field--traffic { display: none; }
      html:not(.${CANVAS_PANEL_CLOSED_CLASS}) .sdq-cv-panel { width: 352px; box-shadow: var(--g-float); z-index: 16; }
    }

    /* ── landscape tablet with a finger: desktop layout, 44px targets, no mouse hints (MOBILE.md §4.1) ── */
    @media ${MQ.coarseDesktop} {
      html.${CANVAS_LAYOUT_CLASS} { --cv-dock: 56px; }
      .sdq-cv-seal { width: var(--g-touch); height: var(--g-touch); }
      .sdq-cv-modes { padding: 2px; }
      .sdq-cv-modes button { min-height: var(--g-touch); }
      .sdq-cv-hud .sdq-sim-controls__start, .sdq-cv-hud .sdq-load__btn { min-height: var(--g-touch); }
      .sdq-cv-hud .sdq-sim-controls__rpsbox { height: auto; align-items: center; }
      .sdq-cv-hud .sdq-sim-controls__rpsbox input { height: var(--g-touch); font-size: 16px; }
      .sdq-cv-hud .sdq-sim-controls__speed button { min-width: var(--g-touch); min-height: var(--g-touch); }
      .sdq-cv-hand .sdq-blueprint-history button,
      .sdq-cv-hand__btn,
      .sdq-cv-hand .sdq-blueprint-zoom button { min-width: var(--g-touch); height: var(--g-touch); min-height: var(--g-touch); }
      .sdq-cv-hand .sdq-blueprint-history button { width: var(--g-touch); }
      .sdq-cv-hand__hint { visibility: hidden; }
      .sdq-cv-lrail__keys { display: none; }
      .sdq-cv-tab { min-height: var(--g-touch); }
      .sdq-cv-panel__body button { min-height: var(--g-touch); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-session-header .sdq-phase-back--in-header { min-height: var(--g-touch); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__collapse { min-width: var(--g-touch); min-height: var(--g-touch); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__search { height: auto; min-height: var(--g-touch); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__search input { min-height: var(--g-touch); font-size: 16px; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__school-toggle { min-height: var(--g-touch); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__search kbd { display: none; }
    }

    /* ── touch (portrait and landscape): sheets instead of columns ── */
    @media ${MQ.touch} {
      :root { --cv-rail: 0px; --cv-left: 0px; --cv-right: 0px; }
      html.${CANVAS_LAYOUT_CLASS}.${CANVAS_LEFT_OPEN_CLASS}, html.${CANVAS_PANEL_CLOSED_CLASS} { --cv-left: 0px; --cv-right: 0px; }
      .sdq-cv-hud, .sdq-cv-hand, .sdq-cv-lrail, .sdq-cv-modes, .sdq-cv-center { display: none !important; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-session-header { grid-template-columns: auto minmax(0, 1fr) auto auto; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-session-header .sdq-phase-back--in-header { min-height: var(--g-touch); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__search kbd, html.${CANVAS_LAYOUT_CLASS} .sdq-palette__footer { display: none; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__search { height: auto; min-height: var(--g-touch); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__search input { min-height: var(--g-touch); font-size: 16px; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__school-toggle { min-height: var(--g-touch); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__collapse { min-width: var(--g-touch); min-height: var(--g-touch); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__list { grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); }
      .sdq-cv-panel,
      html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel {
        z-index: 30;
        border-left: 0;
        box-shadow: var(--g-float);
        visibility: hidden;
        transition: transform 0.22s var(--g-ease), visibility 0.22s;
      }
      html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel__head { display: flex; }
      html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel__body { display: block; }
      html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-rail { display: none; }
      .sdq-cv-panel[data-sheet-open="true"] { transform: none; visibility: visible; }
      .sdq-cv-panel__tabrow { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
      .sdq-cv-tab { min-height: var(--g-touch); padding: 0 10px; }
      .sdq-cv-badge { font-size: 12px; }
      .sdq-session-header .sdq-problem-btn,
      .sdq-session-header .sdq-versions-btn { display: none; }
      .sdq-cv-menu [data-phone-only] { display: flex; }
      .sdq-cv-status-cost span { display: none; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-blueprint-link-hint { top: calc(var(--cv-top) + var(--cv-hud) + 8px); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-minimap { display: none !important; }
      .sdq-cv-capacity__mission, .sdq-cv-capacity__goal { display: none; }
      .sdq-cv-tabbar > button[aria-expanded="true"], .sdq-cv-land__btn[aria-expanded="true"] {
        color: var(--g-bone); background: var(--g-arcane-night); border-color: var(--g-arcane);
      }
    }

    /* ── portrait: bar 52 · canvas · simulation strip · tab bar; bottom sheets (CANVAS-V2 §5) ── */
    @media ${MQ.portrait} {
      :root {
        --cv-top: calc(52px + env(safe-area-inset-top, 0px));
        --cv-tabbar: calc(64px + env(safe-area-inset-bottom, 0px));
      }
      html.${CANVAS_LAYOUT_CLASS} { --cv-hud: 0px; --cv-dock: 112px; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-session-header { padding-left: max(6px, env(safe-area-inset-left)); padding-right: max(6px, env(safe-area-inset-right)); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette {
        top: auto !important;
        bottom: var(--kb, 0px) !important;
        left: 0 !important;
        right: 0 !important;
        width: 100% !important;
        height: min(72dvh, 600px) !important;
        max-height: min(72dvh, 600px) !important;
        padding: 8px 16px calc(16px + env(safe-area-inset-bottom, 0px)) !important;
        border-top: 1px solid var(--g-line-rune);
        border-right: 0 !important;
        border-radius: 8px 8px 0 0;
        transform: translateY(105%) !important;
        transition: transform 0.22s var(--g-ease), visibility 0.22s;
        z-index: 30 !important;
        box-shadow: var(--g-float);
      }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette:not(.sdq-palette--collapsed) { transform: translateY(0) !important; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette-backdrop { z-index: 29 !important; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-problem-drawer {
        top: auto;
        bottom: var(--kb, 0px);
        left: 0;
        right: 0;
        width: 100%;
        height: auto;
        max-height: min(72dvh, 600px);
        padding: 0 0 env(safe-area-inset-bottom, 0px);
        border-right: 0;
        border-top: 1px solid var(--g-line-rune);
        border-radius: 8px 8px 0 0;
        box-shadow: var(--g-float);
        transform: translateY(105%);
        visibility: hidden;
        transition: transform 0.22s var(--g-ease), visibility 0.22s;
        z-index: 30;
      }
      html.${CANVAS_LAYOUT_CLASS} .sdq-problem-drawer--open { transform: none; visibility: visible; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-versions { z-index: 30; padding-bottom: env(safe-area-inset-bottom, 0px); }
      html.${CANVAS_LAYOUT_CLASS}:has(.sdq-problem-drawer--open) .sdq-cv-scrim { display: block; position: fixed; inset: 0; z-index: 29; background: color-mix(in srgb, var(--g-abyss) 60%, transparent); }
      .sdq-cv-panel,
      html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel {
        top: auto;
        left: 0;
        right: 0;
        bottom: var(--kb, 0px);
        width: 100%;
        height: min(72dvh, 600px);
        border-top: 1px solid var(--g-line-rune);
        border-radius: 8px 8px 0 0;
        transform: translateY(105%);
        padding-bottom: env(safe-area-inset-bottom, 0px);
      }
      .sdq-cv-panel[data-tab="inspector"] { height: min(56dvh, 520px); }
      .sdq-cv-panel__head::before {
        content: "";
        position: absolute;
        top: 6px;
        left: 50%;
        width: 40px;
        height: 4px;
        margin-left: -20px;
        border-radius: 2px;
        background: var(--g-line-rune);
      }
      .sdq-cv-panel__head { position: relative; padding-top: 14px; }
      .sdq-cv-scrim[data-open="true"] {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 29;
        background: color-mix(in srgb, var(--g-abyss) 60%, transparent);
      }
      .sdq-cv-dock {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto auto;
        grid-template-areas: 'sim sim sim' 'cap hist fit';
        align-items: center;
        gap: 4px 8px;
        height: auto;
        min-height: var(--cv-dock);
        padding: 6px max(10px, env(safe-area-inset-right)) 6px max(10px, env(safe-area-inset-left));
      }
      .sdq-cv-dock > .sdq-sim-controls { grid-area: sim; flex-wrap: nowrap; }
      .sdq-cv-dock .sdq-sim-controls__start { min-height: var(--g-touch); padding: 0 14px; }
      .sdq-cv-dock .sdq-sim-controls__field--rw { display: none; }
      .sdq-cv-dock .sdq-sim-controls__field { min-width: 0; flex: 1 1 auto; }
      .sdq-cv-dock .sdq-sim-controls input[type="range"] { min-height: var(--g-touch); }
      .sdq-cv-dock .sdq-blueprint-history { grid-area: hist; position: static; display: flex; flex-direction: row; gap: 4px; }
      .sdq-cv-dock .sdq-blueprint-history button {
        width: var(--g-touch); min-width: var(--g-touch); height: var(--g-touch); padding: 0;
        display: inline-grid; place-items: center;
        background: none; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl); color: var(--g-bone); cursor: pointer;
      }
      .sdq-cv-dock .sdq-blueprint-history button:disabled { opacity: 0.45; }
      .sdq-cv-dock .sdq-blueprint-history svg { width: 20px; height: 20px; }
      .sdq-cv-dock .sdq-cv-capacity { grid-area: cap; font-size: 13px; }
      .sdq-cv-dock .sdq-blueprint-zoom { grid-area: fit; justify-self: end; }
      .sdq-cv-dock .sdq-blueprint-zoom button { min-width: var(--g-touch); height: var(--g-touch); }
      .sdq-cv-dock .sdq-blueprint-zoom [data-testid="canvas-zoom-in"],
      .sdq-cv-dock .sdq-blueprint-zoom [data-testid="canvas-zoom-out"],
      .sdq-cv-dock .sdq-cv-zoom-value { display: none; }
      .sdq-cv-tabbar {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: 20;
        height: var(--cv-tabbar);
        padding: 0 max(4px, env(safe-area-inset-right)) env(safe-area-inset-bottom, 0px) max(4px, env(safe-area-inset-left));
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(0, 1fr);
        gap: 2px;
        align-items: center;
        background: var(--g-crypt);
        border-top: 1px solid var(--g-line-iron);
      }
      .sdq-cv-tabbar .sdq-submit-bar { display: contents; }
      .sdq-cv-tabbar > button,
      .sdq-cv-tabbar .sdq-submit-bar .sdq-submit-bar__button {
        position: relative;
        min-width: 0;
        min-height: 56px;
        height: 56px;
        padding: 4px 2px;
        display: grid;
        place-items: center;
        align-content: center;
        gap: 2px;
        background: none;
        border: 1px solid transparent;
        border-radius: var(--g-r-ctl);
        color: var(--g-ash);
        font: 700 12px/1.1 var(--g-font-body);
        text-align: center;
        cursor: pointer;
        touch-action: manipulation;
      }
      .sdq-cv-tabbar svg { width: 22px; height: 22px; }
      .sdq-cv-tabbar .sdq-submit-bar .sdq-submit-bar__button {
        background: var(--g-parchment);
        border-color: var(--g-parchment);
        color: var(--g-ink);
        margin: 0 2px;
      }
      .sdq-cv-tabbar .sdq-cv-badge { position: absolute; top: 2px; right: calc(50% - 26px); }
      .sdq-cv-tabbar .sdq-cv-count { position: absolute; top: 2px; left: calc(50% + 13px); }
    }

    /* Upright tablet: sheets centred so the canvas shows on the sides. */
    @media ${MQ.tabletPortrait} {
      .sdq-cv-panel,
      html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel,
      html.${CANVAS_LAYOUT_CLASS} .sdq-problem-drawer,
      html.${CANVAS_LAYOUT_CLASS} .sdq-versions { left: calc(50% - min(320px, 50vw - 16px)); right: auto; width: min(640px, 100vw - 32px); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette { left: calc(50% - min(320px, 50vw - 16px)) !important; right: auto !important; width: min(640px, 100vw - 32px) !important; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__list { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }

    /* ── landscape phone: hands on the sides (MOBILE.md §4.1) ── */
    @media ${MQ.landscape} {
      :root {
        --cv-top: 44px;
        --cv-lw: calc(72px + env(safe-area-inset-left, 0px));
        --cv-rw: calc(88px + env(safe-area-inset-right, 0px));
        --cv-tabbar: 0px;
        --cv-drawer: min(360px, 46vw);
      }
      html.${CANVAS_LAYOUT_CLASS} { --cv-hud: 32px; --cv-dock: 0px; }
      html.${CANVAS_LAYOUT_CLASS},
      html.${CANVAS_LAYOUT_CLASS}.${CANVAS_LEFT_OPEN_CLASS},
      html.${CANVAS_PANEL_CLOSED_CLASS} { --cv-left: var(--cv-lw); --cv-right: var(--cv-rw); }
      html.${CANVAS_LAYOUT_CLASS} .sdq-session-header {
        left: var(--cv-lw);
        right: var(--cv-rw);
        height: 44px;
        padding: 0 4px;
        gap: 4px;
      }
      html.${CANVAS_LAYOUT_CLASS} .sdq-session-header .sdq-cv-iconbtn { width: var(--g-touch); height: var(--g-touch); }
      .sdq-cv-dock, .sdq-cv-tabbar { display: none !important; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-cv-land, html.${CANVAS_LAYOUT_CLASS} .sdq-cv-rhand, html.${CANVAS_LAYOUT_CLASS} .sdq-cv-lstat { display: flex !important; }
      .sdq-cv-land {
        position: fixed;
        top: 0;
        left: 0;
        bottom: 0;
        width: var(--cv-lw);
        z-index: 19;
        flex-direction: column;
        gap: 2px;
        padding: max(6px, env(safe-area-inset-top, 0px)) 4px max(6px, env(safe-area-inset-bottom, 0px)) calc(4px + env(safe-area-inset-left, 0px));
        background: var(--g-crypt);
        border-right: 1px solid var(--g-line-iron);
        overflow-y: auto;
        box-sizing: border-box;
      }
      .sdq-cv-land__btn {
        position: relative;
        flex: none;
        min-height: 50px;
        display: grid;
        place-items: center;
        align-content: center;
        gap: 2px;
        padding: 4px 0;
        background: none;
        border: 1px solid transparent;
        border-radius: var(--g-r-ctl);
        color: var(--g-ash);
        font: 600 12px/1 var(--g-font-body);
        cursor: pointer;
        touch-action: manipulation;
      }
      .sdq-cv-land__btn svg { width: 22px; height: 22px; }
      .sdq-cv-land .sdq-cv-badge { position: absolute; top: 2px; right: 6px; }
      .sdq-cv-land .sdq-cv-count { height: 16px; min-width: 26px; font-size: 11px; }
      .sdq-cv-land__sep { flex: 1 0 6px; }
      .sdq-cv-land .sdq-blueprint-history { position: static; display: flex; flex-direction: column; gap: 2px; }
      .sdq-cv-land .sdq-blueprint-history button {
        width: 100%; min-height: var(--g-touch); padding: 0;
        display: inline-grid; place-items: center;
        background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl); color: var(--g-bone); cursor: pointer;
      }
      .sdq-cv-land .sdq-blueprint-history button:disabled { opacity: 0.45; }
      .sdq-cv-land .sdq-blueprint-history svg { width: 22px; height: 22px; }
      .sdq-cv-rhand {
        position: fixed;
        top: 0;
        right: 0;
        bottom: 0;
        width: var(--cv-rw);
        z-index: 19;
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
        padding: max(8px, env(safe-area-inset-top, 0px)) calc(6px + env(safe-area-inset-right, 0px)) max(8px, env(safe-area-inset-bottom, 0px)) 6px;
        background: var(--g-crypt);
        border-left: 1px solid var(--g-line-iron);
        box-sizing: border-box;
        overflow-y: auto;
      }
      .sdq-cv-rhand > .sdq-sim-controls { display: flex; flex-direction: column; align-items: stretch; gap: 8px; min-width: 0; }
      .sdq-cv-rhand .sdq-sim-controls__top, .sdq-cv-rhand .sdq-sim-controls__meters { display: contents; }
      .sdq-cv-rhand .sdq-sim-controls__field, .sdq-cv-rhand .sdq-sim-controls__clock, .sdq-cv-rhand .sdq-sim-controls__speed { display: none; }
      .sdq-cv-rhand .sdq-sim-controls__start {
        min-height: 52px; min-width: 0; padding: 4px 2px; display: grid; place-items: center; align-content: center; gap: 2px;
        font: 700 12px/1.15 var(--g-font-body); border-radius: var(--g-r-ctl); white-space: normal; text-align: center;
      }
      .sdq-cv-rhand .sdq-sim-controls__start svg { width: 22px; height: 22px; }
      .sdq-cv-rhand .sdq-sim-controls__rps {
        display: grid; grid-template-rows: auto 44px auto 44px; flex: none;
        border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); background: var(--g-stone);
      }
      .sdq-cv-rhand .sdq-sim-controls__step {
        display: block; min-height: var(--g-touch); background: none; border: 0; color: var(--g-bone);
        font: 500 24px/1 var(--g-font-body); cursor: pointer; touch-action: manipulation;
      }
      .sdq-cv-rhand .sdq-sim-controls__rps label { order: -1; padding: 4px 2px 2px; font: 500 11px/1.15 var(--g-font-body); text-align: center; white-space: normal; }
      .sdq-cv-rhand .sdq-sim-controls__hint {
        position: static; order: 1; width: auto; height: auto; overflow: visible; clip: auto; white-space: normal;
        font: 500 11px/1.25 var(--g-font-body); color: var(--g-dust); text-align: center;
      }
      .sdq-cv-rhand .sdq-sim-controls__hint:empty { display: none; }
      .sdq-cv-rhand .sdq-sim-controls__rpsbox {
        display: grid; justify-items: center; height: auto; min-width: 0; padding: 0 0 4px;
        background: none; border: 0; border-top: 1px solid var(--g-line-iron); border-bottom: 1px solid var(--g-line-iron); border-radius: 0;
      }
      .sdq-cv-rhand .sdq-sim-controls__rpsbox input {
        width: 100%; height: var(--g-touch); min-height: var(--g-touch); padding: 0; background: none; border: 0; color: var(--g-bone);
        font: 600 16px var(--g-font-mono); text-align: center;
      }
      .sdq-cv-rhand .sdq-sim-controls__rpsbox span { font: 500 12px var(--g-font-mono); color: var(--g-dust); }
      .sdq-cv-rhand .sdq-load { min-width: 0; }
      .sdq-cv-rhand .sdq-load__btn, .sdq-cv-rhand .sdq-load[data-mission="true"] .sdq-load__btn {
        width: 100%; min-width: 0; padding: 6px 4px; display: flex; flex-direction: column; align-items: stretch; gap: 4px;
        font: 700 12px/1.2 var(--g-font-body); text-align: center; white-space: normal; overflow-wrap: normal; hyphens: none;
      }
      .sdq-cv-rhand .sdq-load__btn b { font: 600 12px/1.2 var(--g-font-mono); white-space: normal; }
      .sdq-cv-rhand .sdq-load__life { flex-direction: column; align-items: stretch; gap: 4px; margin: 0; flex-basis: auto; font-size: 12px; }
      .sdq-cv-rhand .sdq-load__bar { min-width: 0; width: 100%; flex: none; }
      .sdq-cv-rhand .sdq-load__say { display: none; }
      .sdq-cv-rhand .sdq-load__pct { display: block; white-space: nowrap; }
      .sdq-cv-rhand .sdq-submit-bar { margin-top: auto; display: flex; position: static; transform: none; }
      .sdq-cv-rhand .sdq-submit-bar .sdq-submit-bar__button { width: 100%; min-height: 64px; padding: 0 4px; font-size: 13px; }
      .sdq-cv-rhand .sdq-submit-bar__error { position: fixed; right: calc(var(--cv-rw) + 8px); bottom: 8px; top: auto; left: auto; max-width: 320px; z-index: 40; background: var(--g-hot-night); border: 1px solid var(--g-hot); color: var(--g-bone); }
      .sdq-cv-lstat {
        position: fixed;
        top: var(--cv-top);
        left: var(--cv-lw);
        right: var(--cv-rw);
        height: var(--cv-hud);
        z-index: 12;
        align-items: center;
        gap: 8px;
        padding: 0 4px 0 12px;
        background: var(--g-crypt);
        border-bottom: 1px solid var(--g-line-iron);
        box-sizing: border-box;
      }
      .sdq-cv-lstat .sdq-cv-capacity { flex: 1; min-width: 0; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sdq-cv-land .sdq-blueprint-zoom { position: static; display: flex; flex-direction: column; flex: none; }
      .sdq-cv-land .sdq-blueprint-zoom [data-testid="canvas-zoom-in"],
      .sdq-cv-land .sdq-blueprint-zoom [data-testid="canvas-zoom-out"],
      .sdq-cv-land .sdq-cv-zoom-value { display: none; }
      .sdq-cv-land .sdq-blueprint-zoom button {
        width: 100%; min-height: 50px; padding: 4px 0; display: inline-grid; place-items: center; align-content: center; gap: 2px;
        background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl); color: var(--g-ash); cursor: pointer;
        font: 600 12px/1 var(--g-font-body);
      }
      .sdq-cv-land .sdq-blueprint-zoom svg { width: 22px; height: 22px; color: var(--g-bone); }
      .sdq-cv-land .sdq-blueprint-fit__label { white-space: nowrap; }
      /* side drawers under the bar, no scrim: Grimório/Missão/Versões from the left, Painéis/Desastre from the right */
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette,
      html.${CANVAS_LAYOUT_CLASS} .sdq-problem-drawer,
      html.${CANVAS_LAYOUT_CLASS} .sdq-versions {
        top: var(--cv-top) !important;
        bottom: 0 !important;
        left: var(--cv-lw) !important;
        right: auto !important;
        width: var(--cv-drawer) !important;
        height: auto !important;
        max-height: none !important;
        border-radius: 0;
        border-top: 1px solid var(--g-line-iron);
        border-left: 0;
        border-right: 1px solid var(--g-line-rune) !important;
        box-shadow: var(--g-float);
        z-index: 17 !important;
        transition: transform 0.22s var(--g-ease), visibility 0.22s;
      }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette { padding: 8px 12px calc(12px + env(safe-area-inset-bottom, 0px)) !important; transform: translateX(-110%) !important; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette:not(.sdq-palette--collapsed) { transform: none !important; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette-backdrop { display: none !important; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-problem-drawer { padding: 0 0 env(safe-area-inset-bottom, 0px); transform: translateX(-110%); visibility: hidden; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-problem-drawer--open { transform: none; visibility: visible; }
      html.${CANVAS_LAYOUT_CLASS} .sdq-palette__list { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .sdq-cv-panel,
      html.${CANVAS_PANEL_CLOSED_CLASS} .sdq-cv-panel {
        top: var(--cv-top);
        bottom: 0;
        right: var(--cv-rw);
        left: auto;
        width: var(--cv-drawer);
        height: auto;
        border-top: 1px solid var(--g-line-iron);
        border-left: 1px solid var(--g-line-rune);
        transform: translateX(calc(100% + var(--cv-rw)));
        padding-bottom: env(safe-area-inset-bottom, 0px);
        z-index: 17;
      }
      .sdq-cv-scrim, .sdq-cv-scrim[data-open="true"] { display: none !important; }
    }
    .sdq-cv-land, .sdq-cv-rhand, .sdq-cv-lstat { display: none; }
  `;
  document.head.append(style);
}

const TAB_ICON: Record<CanvasTabId, Parameters<typeof uiIcon>[0]> = {
  incident: 'flame',
  rogue: 'skull',
  codex: 'seal',
  inspector: 'grimoire',
  findings: 'eye',
  metrics: 'scales',
  mentor: 'sage',
  interviewer: 'scroll',
  workload: 'hourglass',
  chaos: 'flame',
};

/** Tabs that only exist while something is going on (a drill). */

export function mountCanvasLayout(shell: HTMLElement, options: MountCanvasLayoutOptions): CanvasLayout {
  injectStyles();
  const isPhone = options.isPhone ?? ((): boolean => layoutBand() !== 'desktop');
  const band = (): LayoutBand => (isPhone() ? (layoutBand() === 'landscape' ? 'landscape' : 'portrait') : 'desktop');
  const html = document.documentElement;

  /* ── right panel ─────────────────────────────────── */
  const panel = document.createElement('aside');
  panel.className = 'sdq-cv-panel';
  panel.setAttribute('data-testid', 'canvas-panel');
  panel.id = 'sdq-cv-panel';

  const head = document.createElement('div');
  head.className = 'sdq-cv-panel__head';
  const tablist = document.createElement('div');
  tablist.className = 'sdq-cv-panel__tabs';
  tablist.setAttribute('role', 'tablist');
  const mainRow = document.createElement('div');
  mainRow.className = 'sdq-cv-panel__tabrow';
  mainRow.setAttribute('role', 'presentation');
  mainRow.setAttribute('data-testid', 'canvas-tabs-main');
  tablist.append(mainRow);
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'sdq-cv-iconbtn';
  closeBtn.setAttribute('data-testid', 'canvas-panel-close');
  closeBtn.append(uiIcon('close'));
  head.append(tablist, closeBtn);

  const body = document.createElement('div');
  body.className = 'sdq-cv-panel__body';
  body.setAttribute('role', 'tabpanel');
  body.id = 'sdq-cv-panel-body';

  const rail = document.createElement('nav');
  rail.className = 'sdq-cv-rail';
  rail.setAttribute('data-testid', 'canvas-rail');

  panel.append(head, body, rail);

  const tabButtons = new Map<CanvasTabId, { tab: HTMLButtonElement; badge: HTMLElement; label: HTMLElement; railBtn: HTMLButtonElement; railLabel: HTMLElement }>();
  let selected: CanvasTabId | null = null;
  let panelOpen = true;
  let sheetOpen = false;
  let active = false;

  const scrim = document.createElement('div');
  scrim.className = 'sdq-cv-scrim';
  scrim.setAttribute('data-testid', 'canvas-sheet-scrim');

  const renderSelection = (): void => {
    if (selected) panel.dataset.tab = selected;
    for (const tab of options.tabs) {
      const isSel = tab.id === selected;
      const btns = tabButtons.get(tab.id);
      btns?.tab.setAttribute('aria-selected', String(isSel));
      btns?.tab.setAttribute('tabindex', isSel ? '0' : '-1');
      if (isSel) {
        tab.root.setAttribute('data-cv-active', '');
      } else {
        tab.root.removeAttribute('data-cv-active');
      }
    }
  };

  const selectTab = (id: CanvasTabId): void => {
    const tab = options.tabs.find((x) => x.id === id);
    if (!tab) return;
    selected = id;
    for (const other of options.tabs) {
      if (other.id !== id) other.close?.();
    }
    tab.open?.();
    renderSelection();
  };

  const setPanelOpen = (open: boolean): void => {
    panelOpen = open;
    html.classList.toggle(CANVAS_PANEL_CLOSED_CLASS, active && !open && !isPhone());
    closeBtn.setAttribute('aria-expanded', String(open));
    if (!open) {
      for (const tab of options.tabs) tab.close?.();
    } else if (selected) {
      selectTab(selected);
    }
  };

  let sheetOpenedAt = 0;
  const setSheet = (open: boolean, opts: { focus?: boolean } = {}): void => {
    if (open && !sheetOpen) sheetOpenedAt = performance.now();
    sheetOpen = open;
    panel.dataset.sheetOpen = String(open);
    scrim.dataset.open = String(open && band() === 'portrait');
    if (open) {
      options.onClosePalette?.();
      for (const p of leftPanels) if (p.isOpen()) p.close();
      if (selected) selectTab(selected);
      if (opts.focus !== false) panel.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
    }
    syncExpanded();
  };

  for (const tab of options.tabs) {
    tab.root.setAttribute('data-cv-tab', tab.id);
    body.append(tab.root);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sdq-cv-tab';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('data-testid', `canvas-tab-${tab.id}`);
    btn.dataset.tab = tab.id;
    btn.setAttribute('aria-controls', body.id);
    const label = document.createElement('span');
    const badge = document.createElement('span');
    badge.className = 'sdq-cv-badge';
    badge.hidden = true;
    btn.append(label, badge);
    btn.addEventListener('click', () => {
      if (!isPhone() && !panelOpen) setPanelOpen(true);
      selectTab(tab.id);
    });
    btn.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      ev.preventDefault();
      const ids = options.tabs.map((x) => x.id).filter((id) => !tabButtons.get(id)?.tab.hidden);
      const i = ids.indexOf(tab.id);
      const next = ids[(i + (ev.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length]!;
      selectTab(next);
      tabButtons.get(next)?.tab.focus();
    });
    mainRow.append(btn);

    const railBtn = document.createElement('button');
    railBtn.type = 'button';
    railBtn.setAttribute('data-testid', `canvas-rail-${tab.id}`);
    const railLabel = document.createElement('span');
    railBtn.append(uiIcon(TAB_ICON[tab.id]), railLabel);
    railBtn.addEventListener('click', () => {
      setPanelOpen(true);
      selectTab(tab.id);
    });
    rail.append(railBtn);
    tabButtons.set(tab.id, { tab: btn, badge, label, railBtn, railLabel });
  }

  /* An incident, or a fifth tab, tightens the one row so every tab still fits (no second row). */
  const syncIncidentRow = (): void => {
    const incident = tabButtons.get('incident');
    mainRow.dataset.incident = String(Boolean(incident && !incident.tab.hidden));
    const visible = [...tabButtons.values()].filter((b) => !b.tab.hidden).length;
    mainRow.dataset.dense = String(visible >= 5);
  };
  syncIncidentRow();

  closeBtn.addEventListener('click', () => {
    if (isPhone()) setSheet(false);
    else setPanelOpen(false);
  });
  /* the click that follows the tap which opened the sheet must not land on the fresh scrim and close it */
  scrim.addEventListener('click', () => {
    if (performance.now() - sheetOpenedAt > 350) setSheet(false);
  });

  /* ── phone simulation dock ───────────────────────── */
  const dock = document.createElement('div');
  dock.className = 'sdq-cv-dock';
  dock.setAttribute('data-testid', 'sim-dock');
  const capacity = document.createElement('p');
  capacity.className = 'sdq-cv-capacity';
  capacity.setAttribute('data-testid', 'canvas-capacity');
  capacity.setAttribute('aria-live', 'polite');
  const capacityMain = document.createElement('span');
  const capacityMission = document.createElement('span');
  capacityMission.className = 'sdq-cv-capacity__mission';
  capacityMission.setAttribute('data-testid', 'canvas-capacity-mission');
  const capacityGoal = document.createElement('span');
  capacityGoal.className = 'sdq-cv-capacity__goal';
  capacityGoal.setAttribute('data-testid', 'canvas-capacity-goal');
  capacityGoal.hidden = true;
  capacity.append(capacityMain, capacityMission, capacityGoal);
  const zoomValue = document.createElement('span');
  zoomValue.className = 'sdq-cv-zoom-value';
  zoomValue.setAttribute('data-testid', 'canvas-zoom-value');
  if (options.zoomBar) {
    const zoomIn = options.zoomBar.querySelector('[data-testid="canvas-zoom-in"]');
    if (zoomIn) zoomIn.before(zoomValue);
  }

  /* ── desktop HUD (world) and hand strip (edit/navigation) ── */
  const hud = document.createElement('section');
  hud.className = 'sdq-cv-hud';
  hud.setAttribute('data-testid', 'canvas-hud');
  const hudRow = document.createElement('div');
  hudRow.className = 'sdq-cv-hud__row';
  hud.append(hudRow);

  const hand = document.createElement('div');
  hand.className = 'sdq-cv-hand';
  hand.setAttribute('role', 'toolbar');
  hand.setAttribute('data-testid', 'canvas-hand');
  const hint = document.createElement('p');
  hint.className = 'sdq-cv-hand__hint';
  hint.setAttribute('data-testid', 'canvas-hand-hint');
  const handButton = (icon: ChromeGlyph, testId: string, extraClass = ''): { btn: HTMLButtonElement; label: HTMLSpanElement } => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `sdq-cv-hand__btn ${extraClass}`.trim();
    btn.setAttribute('data-testid', testId);
    const label = document.createElement('span');
    btn.append(chromeIcon(icon), label);
    return { btn, label };
  };
  const map = handButton('map', 'canvas-map', 'sdq-cv-hand__btn--map');
  map.btn.setAttribute('aria-pressed', 'false');
  map.btn.setAttribute('aria-keyshortcuts', 'M');
  map.btn.addEventListener('click', () => options.onToggleMap?.());
  const lock = handButton('unlock', 'canvas-lock');
  lock.btn.setAttribute('aria-pressed', 'false');
  lock.btn.setAttribute('aria-keyshortcuts', 'L');
  lock.label.className = 'sdq-sr';
  lock.btn.addEventListener('click', () => options.onToggleLock?.());
  const sep = document.createElement('span');
  sep.className = 'sdq-cv-hand__sep';
  sep.setAttribute('aria-hidden', 'true');
  let mode: CanvasMode = 'design';
  let locked = false;
  const renderHint = (): void => {
    hint.textContent = t(locked ? 'canvas.hand.hintLocked' : mode === 'disaster' ? 'canvas.hand.hintDisaster' : 'canvas.hand.hint');
  };

  /* ── mode tabs (session bar centre) ── */
  const MODE_META: Record<CanvasMode, { key: string; labelKey: string; icon: ChromeGlyph }> = {
    design: { key: '1', labelKey: 'canvas.mode.design', icon: 'draw' },
    disaster: { key: '2', labelKey: 'panel.chaos', icon: 'disaster' },
    diagram: { key: '3', labelKey: 'canvas.mode.diagram', icon: 'diagram' },
  };
  const modes = document.createElement('div');
  modes.className = 'sdq-cv-modes';
  modes.setAttribute('role', 'group');
  modes.setAttribute('data-testid', 'canvas-modes');
  const modeButtons = new Map<CanvasMode, { btn: HTMLButtonElement; label: HTMLSpanElement }>();
  for (const id of options.modes ?? ['design', 'disaster', 'diagram']) {
    const meta = MODE_META[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-testid', `canvas-mode-${id}`);
    btn.setAttribute('aria-keyshortcuts', meta.key);
    const label = document.createElement('span');
    const kbd = document.createElement('kbd');
    kbd.textContent = meta.key;
    kbd.setAttribute('aria-hidden', 'true');
    btn.append(chromeIcon(meta.icon), label, kbd);
    btn.addEventListener('click', () => {
      if (mode !== id) options.onMode?.(id);
    });
    modes.append(btn);
    modeButtons.set(id, { btn, label });
  }
  if (modeButtons.size < 2) modes.hidden = true;
  const renderMode = (): void => {
    for (const [id, { btn }] of modeButtons) btn.setAttribute('aria-pressed', String(id === mode));
    if (active) html.dataset.cvMode = mode;
    renderHint();
  };
  const center = document.createElement('div');
  center.className = 'sdq-cv-center';
  const seal = document.createElement('button');
  seal.type = 'button';
  seal.className = 'sdq-cv-seal';
  seal.setAttribute('data-testid', 'canvas-brand-home');
  const sealImg = document.createElement('img');
  sealImg.src = '/brand/selo.svg';
  sealImg.alt = '';
  sealImg.width = 26;
  sealImg.height = 26;
  sealImg.decoding = 'async';
  seal.append(sealImg);
  seal.addEventListener('click', () => options.onHome?.());
  seal.hidden = !options.onHome;
  center.append(seal, modes);
  options.header.statusSlot.before(center);

  /* ── left rail ── */
  const lrail = document.createElement('nav');
  lrail.className = 'sdq-cv-lrail';
  lrail.setAttribute('data-testid', 'canvas-left-rail');
  const leftPanels = options.leftPanels ?? [];
  const railButtons = new Map<LeftPanelId, { btn: HTMLButtonElement; label: HTMLSpanElement; badge: HTMLSpanElement }>();
  let lastLeft: LeftPanelId | null = leftPanels.find((p) => p.id === 'grimoire')?.id ?? leftPanels[0]?.id ?? null;
  const openLeft = (): LeftPanelId | null => leftPanels.find((p) => p.isOpen())?.id ?? null;
  const syncLeft = (): void => {
    const open = openLeft();
    if (open) lastLeft = open;
    for (const [id, { btn }] of railButtons) btn.setAttribute('aria-pressed', String(id === open));
    html.classList.toggle(CANVAS_LEFT_OPEN_CLASS, active && open != null);
    if (open && sheetOpen && isPhone()) setSheet(false);
    syncExpanded();
    const view = window.__GAME_STATE__;
    if (view) view.canvasView = { zoom: 1, panX: 0, panY: 0, locked: false, ...view.canvasView, leftPanel: open, mode };
  };
  const setLeftPanel = (id: LeftPanelId | null): void => {
    for (const panel of leftPanels) if (panel.id !== id && panel.isOpen()) panel.close();
    if (id) leftPanels.find((p) => p.id === id)?.open();
    syncLeft();
  };
  for (const panel of leftPanels) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sdq-cv-lrail__btn';
    btn.setAttribute('data-testid', `canvas-left-${panel.id}`);
    const label = document.createElement('span');
    const badge = document.createElement('span');
    badge.className = 'sdq-cv-badge';
    badge.hidden = true;
    btn.append(panel.icon === 'grimoire' ? uiIcon('grimoire') : chromeIcon(panel.icon), label, badge);
    btn.addEventListener('click', () => {
      const opening = openLeft() !== panel.id;
      setLeftPanel(opening ? panel.id : null);
      if (opening && panel.icon === 'grimoire') playSfx('grimoire-open');
    });
    lrail.append(btn);
    railButtons.set(panel.id, { btn, label, badge });
  }
  const railSpacer = document.createElement('span');
  railSpacer.className = 'sdq-cv-lrail__spacer';
  const keysBtn = document.createElement('button');
  keysBtn.type = 'button';
  keysBtn.className = 'sdq-cv-lrail__btn sdq-cv-lrail__keys';
  keysBtn.setAttribute('data-testid', 'canvas-shortcuts-open');
  keysBtn.setAttribute('aria-keyshortcuts', '?');
  const keysKbd = document.createElement('kbd');
  keysKbd.textContent = '?';
  keysKbd.setAttribute('aria-hidden', 'true');
  const keysLabel = document.createElement('span');
  keysBtn.append(keysKbd, keysLabel);
  keysBtn.addEventListener('click', () => options.onOpenShortcuts?.());
  lrail.append(railSpacer, keysBtn);
  if (leftPanels.length === 0) lrail.hidden = true;

  const resizeObserver =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          if (!active || isPhone() || mode === 'diagram') return;
          html.style.setProperty('--cv-hud', `${Math.ceil(hud.getBoundingClientRect().height)}px`);
        })
      : null;
  resizeObserver?.observe(hud);
  const dockObserver =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          if (!active || band() !== 'portrait') return;
          html.style.setProperty('--cv-dock', `${Math.ceil(dock.getBoundingClientRect().height)}px`);
        })
      : null;
  dockObserver?.observe(dock);

  /* ── header: status, Problema, history, ⋯, Submeter ─ */
  const cost = document.createElement('span');
  cost.className = 'sdq-cv-status-cost';
  cost.setAttribute('data-testid', 'canvas-cost');
  const costLabel = document.createElement('span');
  const costValue = document.createElement('b');
  cost.append(uiIcon('coin'), costLabel, costValue);
  cost.hidden = true;
  options.header.statusSlot.prepend(cost);
  if (options.problemButton) options.header.toolsSlot.append(options.problemButton);

  const more = document.createElement('div');
  more.className = 'sdq-cv-more';
  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'sdq-cv-iconbtn';
  moreBtn.setAttribute('data-testid', 'canvas-more');
  moreBtn.setAttribute('aria-haspopup', 'true');
  moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.append(uiIcon('more'));
  const menu = document.createElement('div');
  menu.className = 'sdq-cv-menu';
  menu.setAttribute('data-testid', 'canvas-menu');
  menu.hidden = true;
  for (const item of options.menuItems) {
    if (item.phoneOnly) item.element.setAttribute('data-phone-only', '');
    menu.append(item.element);
  }
  more.append(moreBtn, menu);
  const setMenu = (open: boolean): void => {
    menu.hidden = !open;
    moreBtn.setAttribute('aria-expanded', String(open));
  };
  moreBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setMenu(menu.hidden);
  });
  const onDocClick = (ev: MouseEvent): void => {
    if (!menu.hidden && !more.contains(ev.target as Node)) setMenu(false);
  };
  document.addEventListener('click', onDocClick);
  options.header.trailingSlot.append(more);

  /* ── touch hands: tab bar in portrait, side rails in landscape (MOBILE.md §4.1) ── */
  const tabbar = document.createElement('nav');
  tabbar.className = 'sdq-cv-tabbar';
  tabbar.setAttribute('data-testid', 'canvas-tabbar');
  const land = document.createElement('nav');
  land.className = 'sdq-cv-land';
  land.setAttribute('data-testid', 'canvas-land');
  const rhand = document.createElement('aside');
  rhand.className = 'sdq-cv-rhand';
  rhand.setAttribute('data-testid', 'canvas-rhand');
  const lstat = document.createElement('div');
  lstat.className = 'sdq-cv-lstat';
  lstat.setAttribute('data-testid', 'canvas-lstat');
  const hasMission = leftPanels.some((p) => p.id === 'mission');
  const hasDisaster = (options.modes ?? ['design', 'disaster', 'diagram']).includes('disaster');
  type HandId = 'components' | 'mission' | 'panels' | 'disaster';
  const handIcon: Record<HandId, () => SVGSVGElement> = {
    components: () => uiIcon('grimoire'),
    mission: () => chromeIcon('scroll'),
    panels: () => uiIcon('eye'),
    disaster: () => chromeIcon('disaster'),
  };
  const handLabelKey: Record<HandId, string> = {
    components: 'palette.fab',
    mission: 'canvas.rail.mission',
    panels: 'canvas.panels',
    disaster: 'panel.chaos',
  };
  const handButtons: Array<{ id: HandId; btn: HTMLButtonElement; label: HTMLSpanElement; badge?: HTMLSpanElement; count?: HTMLSpanElement }> = [];
  let missionProgress: { done: number; total: number } | null = null;
  const isHandOpen = (id: HandId): boolean => {
    if (id === 'components') return leftPanels.find((p) => p.id === 'grimoire')?.isOpen() ?? false;
    if (id === 'mission') return leftPanels.find((p) => p.id === 'mission')?.isOpen() ?? false;
    if (id === 'panels') return sheetOpen && mode !== 'disaster';
    return mode === 'disaster';
  };
  const toggleLeftOnTouch = (id: LeftPanelId): void => {
    const panelDef = leftPanels.find((p) => p.id === id);
    if (!panelDef) return;
    if (panelDef.isOpen()) {
      panelDef.close();
    } else {
      setSheet(false);
      for (const p of leftPanels) if (p.id !== id && p.isOpen()) p.close();
      panelDef.open();
    }
    syncLeft();
  };
  const onHand = (id: HandId): void => {
    if (id === 'components') {
      if (!(leftPanels.find((p) => p.id === 'grimoire'))) {
        setSheet(false);
        options.onOpenPalette();
        return;
      }
      toggleLeftOnTouch('grimoire');
    } else if (id === 'mission') {
      toggleLeftOnTouch('mission');
    } else if (id === 'panels') {
      if (mode === 'disaster') {
        options.onMode?.('design');
        setSheet(true);
      } else {
        setSheet(!sheetOpen);
      }
    } else {
      const entering = mode !== 'disaster';
      options.onMode?.(entering ? 'disaster' : 'design');
      setSheet(entering);
    }
    syncExpanded();
  };
  const makeHand = (id: HandId, host: HTMLElement, cls: string, testId: string): void => {
    const btn = document.createElement('button');
    btn.type = 'button';
    if (cls) btn.className = cls;
    btn.setAttribute('data-testid', testId);
    btn.setAttribute('aria-expanded', 'false');
    if (id === 'panels') btn.setAttribute('aria-controls', panel.id);
    const label = document.createElement('span');
    btn.append(handIcon[id](), label);
    let badge: HTMLSpanElement | undefined;
    if (id === 'panels') {
      badge = document.createElement('span');
      badge.className = 'sdq-cv-badge';
      badge.hidden = true;
      btn.append(badge);
    }
    let count: HTMLSpanElement | undefined;
    if (id === 'mission') {
      count = document.createElement('span');
      count.className = 'sdq-cv-count';
      count.setAttribute('data-testid', `${testId}-count`);
      count.setAttribute('aria-hidden', 'true');
      count.hidden = true;
      btn.append(count);
    }
    btn.addEventListener('click', () => onHand(id));
    host.append(btn);
    handButtons.push({ id, btn, label, badge, count });
  };
  const handIds: HandId[] = ['components', ...(hasMission ? (['mission'] as const) : []), 'panels', ...(hasDisaster ? (['disaster'] as const) : [])];
  for (const id of handIds) makeHand(id, tabbar, '', id === 'components' ? 'tabbar-components' : `tabbar-${id}`);
  for (const id of handIds) makeHand(id, land, 'sdq-cv-land__btn', `canvas-land-${id === 'components' ? 'grimoire' : id}`);
  for (const h of handButtons) if (h.id === 'components' && h.btn.parentElement === land) h.btn.dataset.labelKey = 'palette.title';
  const landSep = document.createElement('span');
  landSep.className = 'sdq-cv-land__sep';
  land.append(landSep);
  const panelsBtn = handButtons.find((h) => h.id === 'panels' && h.btn.parentElement === tabbar)!.btn;
  const panelsBadges = handButtons.filter((h) => h.badge).map((h) => h.badge!);
  if (options.tabs.length === 0) for (const h of handButtons) if (h.id === 'panels') h.btn.hidden = true;
  function renderMissionProgress(): void {
    for (const h of handButtons) {
      if (!h.count) continue;
      const p = missionProgress;
      h.count.hidden = !p;
      h.count.textContent = p ? `${p.done}/${p.total}` : '';
      h.count.dataset.done = String(Boolean(p && p.done >= p.total));
      const name = t(h.btn.dataset.labelKey ?? handLabelKey[h.id]);
      if (p) h.btn.setAttribute('aria-label', `${name}, ${tReplace('goals.progress', { n: p.done, m: p.total })}`);
      else h.btn.removeAttribute('aria-label');
    }
  }
  function syncExpanded(): void {
    for (const h of handButtons) h.btn.setAttribute('aria-expanded', String(isHandOpen(h.id)));
  }

  /* ── hosting history + submit by layout ──────────── */
  let lastBand: LayoutBand | null = null;
  const placeResponsive = (): void => {
    const b = band();
    const phone = b !== 'desktop';
    const move = (el: HTMLElement | null | undefined, host: HTMLElement, mode: 'append' | 'prepend' = 'append'): void => {
      if (!el || el.parentElement === host) return;
      if (mode === 'prepend') host.prepend(el);
      else host.append(el);
    };
    if (b === 'portrait') {
      move(options.simControls, dock, 'prepend');
      if (options.loadControl) move(options.loadControl, dock);
      move(options.historyBar, dock);
      move(capacity, dock);
      move(options.zoomBar, dock);
      html.style.removeProperty('--cv-hud');
    } else if (b === 'landscape') {
      move(options.simControls, rhand, 'prepend');
      if (options.loadControl) move(options.loadControl, rhand);
      if (options.zoomBar && options.zoomBar.parentElement !== land) land.append(options.zoomBar);
      if (options.historyBar && options.historyBar.parentElement !== land) land.append(options.historyBar);
      move(capacity, lstat);
      html.style.removeProperty('--cv-hud');
      html.style.removeProperty('--cv-dock');
    } else {
      if (options.simControls.parentElement !== hudRow) hudRow.prepend(options.simControls);
      if (options.loadControl && options.loadControl.parentElement !== hudRow) hudRow.append(options.loadControl);
      if (capacity.parentElement !== hud) hud.append(capacity);
      const handOrder = [options.historyBar, hint, map.btn, sep, options.zoomBar, lock.btn].filter(
        (el): el is HTMLElement => el != null,
      );
      if (handOrder.some((el, i) => hand.children[i] !== el)) hand.replaceChildren(...handOrder);
      html.style.removeProperty('--cv-dock');
    }
    if (options.historyBar) {
      for (const btn of options.historyBar.querySelectorAll('button')) {
        const isUndo = btn.getAttribute('data-testid') === 'canvas-undo';
        if (!btn.querySelector('svg')) btn.prepend(uiIcon(isUndo ? 'undo' : 'redo'));
        const text = [...btn.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
        if (text) {
          const sr = document.createElement('span');
          sr.className = 'sdq-sr';
          sr.textContent = text.textContent!.trim();
          text.replaceWith(sr);
        }
        btn.setAttribute('aria-label', btn.textContent?.trim() || t(isUndo ? 'undo.label' : 'redo.label'));
        btn.setAttribute('aria-keyshortcuts', isUndo ? 'Control+Z' : 'Control+Shift+Z');
      }
    }
    if (options.submit) {
      const host = b === 'portrait' ? tabbar : b === 'landscape' ? rhand : options.header.trailingSlot;
      if (options.submit.parentElement !== host) host.append(options.submit);
    }
    if (!phone) setSheet(false);
    else if (lastBand && lastBand !== b && sheetOpen) setSheet(true, { focus: false });
    lastBand = b;
    html.classList.toggle(CANVAS_PANEL_CLOSED_CLASS, active && !panelOpen && !phone);
  };

  const applyLabels = (): void => {
    for (const tab of options.tabs) {
      const btns = tabButtons.get(tab.id);
      if (!btns) continue;
      btns.label.textContent = t(tab.labelKey);
      btns.railLabel.textContent = t(tab.labelKey);
    }
    tablist.setAttribute('aria-label', t('canvas.panels'));
    closeBtn.setAttribute('aria-label', t('canvas.panelClose'));
    closeBtn.title = t('canvas.panelClose');
    moreBtn.setAttribute('aria-label', t('canvas.more'));
    moreBtn.title = t('canvas.more');
    for (const h of handButtons) h.label.textContent = t(h.btn.dataset.labelKey ?? handLabelKey[h.id]);
    renderMissionProgress();
    land.setAttribute('aria-label', t('canvas.land.label'));
    rhand.setAttribute('aria-label', t('canvas.rhand.label'));
    tabbar.setAttribute('aria-label', t('canvas.tabbar.label'));
    costLabel.textContent = t('canvas.costMonth');
    closeBtn.title = `${t('canvas.panelClose')} (])`;
    closeBtn.setAttribute('aria-keyshortcuts', ']');
    modes.setAttribute('aria-label', t('canvas.modes'));
    seal.setAttribute('aria-label', t('canvas.brandHome'));
    seal.title = t('canvas.brandHome');
    for (const [id, { btn, label }] of modeButtons) {
      label.textContent = t(MODE_META[id].labelKey);
      btn.title = `${t(MODE_META[id].labelKey)} (${MODE_META[id].key})`;
    }
    lrail.setAttribute('aria-label', t('canvas.rail.label'));
    for (const panel of leftPanels) {
      const b = railButtons.get(panel.id);
      if (b) b.label.textContent = t(panel.labelKey);
    }
    keysLabel.textContent = t('canvas.rail.shortcuts');
    keysBtn.title = `${t('canvas.rail.shortcuts')} (?)`;
    hud.setAttribute('aria-label', t('canvas.hud.label'));
    hand.setAttribute('aria-label', t('canvas.hand.label'));
    map.label.textContent = t('canvas.map');
    map.btn.title = t('canvas.mapHint');
    lock.label.textContent = t(locked ? 'canvas.unlock' : 'canvas.lock');
    lock.btn.title = lock.label.textContent;
    renderHint();
  };
  applyLabels();
  window.addEventListener(LOCALE_CHANGE_EVENT, applyLabels);
  window.addEventListener('resize', placeResponsive);

  shell.append(scrim, panel, lrail, hud, hand, dock, tabbar, land, rhand, lstat);
  if (options.tabs.length > 0) {
    selectTab(options.tabs[0]!.id);
  } else {
    panel.hidden = true;
  }

  const setActive = (next: boolean): void => {
    active = next;
    html.classList.toggle(CANVAS_LAYOUT_CLASS, next);
    html.classList.toggle(CANVAS_NO_PANEL_CLASS, next && options.tabs.length === 0);
    panel.hidden = !next || options.tabs.length === 0;
    dock.hidden = !next;
    tabbar.hidden = !next;
    land.hidden = !next;
    rhand.hidden = !next;
    lstat.hidden = !next;
    hud.hidden = !next;
    hand.hidden = !next;
    lrail.hidden = !next || leftPanels.length === 0;
    modes.hidden = !next || modeButtons.size < 2;
    if (!next) {
      setSheet(false);
      setMenu(false);
      html.classList.remove(CANVAS_PANEL_CLOSED_CLASS, CANVAS_LEFT_OPEN_CLASS);
      delete html.dataset.cvMode;
      html.style.removeProperty('--cv-hud');
    } else {
      placeResponsive();
      renderMode();
      syncLeft();
      if (!isPhone() && panelOpen && selected) selectTab(selected);
    }
  };

  return {
    panel,
    dock,
    hud,
    hand,
    tabbar,
    setActive,
    setMode(next) {
      mode = next;
      renderMode();
      syncLeft();
      syncExpanded();
    },
    getMode: () => mode,
    setLocked(next) {
      locked = next;
      lock.btn.setAttribute('aria-pressed', String(next));
      lock.btn.replaceChildren(chromeIcon(next ? 'lock' : 'unlock'), lock.label);
      applyLabels();
    },
    setMapOpen(open) {
      map.btn.setAttribute('aria-pressed', String(open));
    },
    setLeftPanel,
    getLeftPanel: openLeft,
    toggleLeft() {
      if (openLeft()) setLeftPanel(null);
      else setLeftPanel(lastLeft);
    },
    syncLeft,
    setRailBadge(id, count) {
      const b = railButtons.get(id);
      if (!b) return;
      b.badge.hidden = count <= 0;
      b.badge.textContent = String(count);
    },
    selectTab,
    getSelectedTab: () => selected,
    setPanelOpen,
    isPanelOpen: () => panelOpen,
    isSheetOpen: () => sheetOpen,
    closeSheet: () => setSheet(false),
    openSheet: (tab?: CanvasTabId) => {
      if (tab) selectTab(tab);
      setSheet(true, { focus: false });
    },
    getBand: band,
    closeMenu() {
      if (menu.hidden) return false;
      setMenu(false);
      moreBtn.focus();
      return true;
    },
    setBadge(id, count) {
      const btns = tabButtons.get(id);
      if (btns) {
        btns.badge.hidden = count <= 0;
        btns.badge.textContent = String(count);
      }
      if (id === 'findings') {
        for (const b of panelsBadges) {
          b.hidden = count <= 0;
          b.textContent = String(count);
        }
      }
    },
    setTabHidden(id, hidden) {
      const btns = tabButtons.get(id);
      if (!btns) return;
      btns.tab.hidden = hidden;
      btns.railBtn.hidden = hidden;
      syncIncidentRow();
      if (hidden && selected === id) {
        const fallback = options.tabs.find((x) => x.id !== id && !tabButtons.get(x.id)?.tab.hidden);
        if (fallback) selectTab(fallback.id);
      }
    },
    flagPanels(on) {
      panelsBtn.dataset.flag = String(on);
      for (const b of panelsBadges) {
        if (on && b.hidden) {
          b.hidden = false;
          b.textContent = '!';
        } else if (!on && b.textContent === '!') {
          b.hidden = true;
        }
      }
    },
    setCapacity(readout) {
      const locale = getLocale();
      const { text, over } = capacityText(readout, locale);
      if (capacityMain.textContent !== text) capacityMain.textContent = text;
      const mission = missionLoadText(readout, locale);
      capacityMission.textContent = mission ? ` · ${mission.text}` : '';
      capacityMission.dataset.short = String(Boolean(mission?.short));
      capacity.dataset.over = String(over);
    },
    revealTab(id) {
      if (isPhone()) setSheet(true, { focus: false });
      else if (!panelOpen) setPanelOpen(true);
      selectTab(id);
    },
    setMissionGoal(text) {
      capacityGoal.hidden = !text;
      const next = text ? ` · ${text}` : '';
      if (capacityGoal.textContent !== next) capacityGoal.textContent = next;
    },
    setMissionProgress(progress) {
      missionProgress = progress;
      renderMissionProgress();
    },
    setCost(monthlyUsd) {
      cost.hidden = monthlyUsd == null;
      if (monthlyUsd != null) {
        const locale = getLocale() === 'en' ? 'en-US' : 'pt-BR';
        costValue.textContent = `US$ ${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(monthlyUsd)}`;
      }
    },
    attachSubmit(el) {
      options.submit = el;
      placeResponsive();
    },
    attachLoad(el) {
      options.loadControl = el;
      placeResponsive();
    },
    destroy() {
      window.removeEventListener(LOCALE_CHANGE_EVENT, applyLabels);
      window.removeEventListener('resize', placeResponsive);
      document.removeEventListener('click', onDocClick);
      resizeObserver?.disconnect();
      html.classList.remove(CANVAS_LAYOUT_CLASS, CANVAS_PANEL_CLOSED_CLASS, CANVAS_NO_PANEL_CLASS, CANVAS_LEFT_OPEN_CLASS);
      delete html.dataset.cvMode;
      html.style.removeProperty('--cv-hud');
      scrim.remove();
      panel.remove();
      lrail.remove();
      hud.remove();
      hand.remove();
      center.remove();
      dock.remove();
      tabbar.remove();
      land.remove();
      rhand.remove();
      lstat.remove();
      dockObserver?.disconnect();
      more.remove();
      cost.remove();
    },
  };
}

export function setZoomReadout(layout: CanvasLayout, zoom: number): void {
  const el =
    layout.hand.querySelector<HTMLElement>('[data-testid="canvas-zoom-value"]') ??
    layout.dock.querySelector<HTMLElement>('[data-testid="canvas-zoom-value"]');
  if (!el) return;
  const pct = Math.round(zoom * 100);
  el.textContent = `${pct}%`;
  el.setAttribute('aria-label', tReplace('canvas.zoomLevel', { n: pct }));
}
