import {
  defaultConfigForType,
  GAME_MATCH_MINUTES,
  getComponentMeta,
  healthTone,
  nodeHealth,
  type ComponentNode,
  type ComponentType,
  type PressureLevel,
} from '@sdq/shared';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { CATEGORY_RARITY } from '../theme/tokens';
import { runeIcon, uiIcon } from '../theme/runes';
import { cardTags, formatCount, nodeTypeLine } from './node-summary';
import { MQ } from '../ui/breakpoints';
import { nextLabelFit, splitLabel, textOverflows, type LabelFit } from './label-parts';
import { isReducedMotion } from '../vfx/motion';
import { GAME_MINUTE_MS, SCALE_OUT_HOLD_MS, SCALE_OUT_STATIC_MS, scaleOutBalanceMinute, scaleOutFrame } from './game-scale-out';

export interface NodeCardCallbacks {
  onSelect(id: string): void;
  onReplicasChange(id: string, replicas: number): void;
  onDragStart(id: string, ev: PointerEvent): void;
  onOutHandleDown(id: string, ev: PointerEvent): void;
  onOpenDetails?(id: string): void;
}

export interface NodeChaosState {
  eventLabel: string;
  severity: 'down' | 'degraded';
  target: boolean;
}

/** What the simulation says about one node right now (CANVAS-V2 §1.2: Entrada, Saída, Sucesso, latência). */
export interface NodeLiveStats {
  inRps: number;
  outRps: number;
  /** 0..1 */
  success: number;
  utilization: number;
  /** Traffic origin (client): only Saída makes sense. */
  source: boolean;
  /** Share refused or failing, 0..1. */
  refused: number;
  failing: number;
  /** Queue whose lag grows because what it feeds is the bottleneck: seconds of lag, shown instead of "Bottleneck". */
  backlogLagSeconds?: number | null;
  /** Consumer a queue holds at its full pace (AD-147): busy, refusing nothing; shown instead of "Near the limit". */
  busy?: boolean;
}

export interface NodeCardHandle {
  root: HTMLElement;
  setSelected(selected: boolean): void;
  setPressure(
    level: PressureLevel | null,
    latencyMs?: number | null,
    reason?: string | null,
    stats?: NodeLiveStats | null,
  ): void;
  setChaos(state: NodeChaosState | null): void;
  sync(node: ComponentNode): void;
  /** Medição do nome (AD-128); use `fitNodeLabels` para medir vários cartões de uma vez. */
  labelFit: LabelFitHooks;
  destroy(): void;
}

/** Ganchos de medição do nome: leituras e escritas separadas para medir N cartões com 3 layouts, não 3×N. */
export interface LabelFitHooks {
  /** Leitura: chave do que muda a medida (texto, camada de zoom, largura, idioma); null se o cartão não está na tela. */
  key(): string | null;
  /** Última chave medida. */
  measured: string | null;
  apply(fit: LabelFit): void;
  /** Leitura: o nome passa de 2 linhas ou da largura no degrau atual. */
  overflows(): boolean;
  /** Leitura: alguma palavra passa da largura (nem sozinha cabe na linha). */
  wordOverflows(): boolean;
  /** Escrita: no mínimo, palavra que não cabe vira uma linha com reticências (nunca quebra no meio). */
  setEllipsis(on: boolean): void;
  /** Leitura: o subtítulo ganhou reticências. */
  subCut(): boolean;
  /** Escrita: subtítulo um degrau menor (antes das reticências). */
  applySub(small: boolean): void;
  /** Escrita final: marca o cartão para a dica com o nome inteiro. */
  setCut(cut: boolean): void;
}

/**
 * Encolhe antes de cortar (AD-128): mede os nomes só quando texto, zoom (perto/longe), largura ou idioma mudam —
 * nunca a cada quadro de pan/zoom. Fases de leitura e escrita em lote; no máximo três degraus, sem laço.
 * Devolve true se algum cartão foi medido (a altura pode ter mudado: redesenhe as arestas).
 */
export function fitNodeLabels(cards: Iterable<NodeCardHandle>, options: { force?: boolean } = {}): boolean {
  const todo: Array<{ fit: LabelFitHooks; key: string; step: LabelFit; subCut: boolean; subSmall: boolean; cut: boolean; wide: boolean }> = [];
  for (const card of cards) {
    const key = card.labelFit.key();
    if (key === null || (!options.force && key === card.labelFit.measured)) continue;
    todo.push({ fit: card.labelFit, key, step: 'base', subCut: false, subSmall: false, cut: false, wide: false });
  }
  if (todo.length === 0) return false;
  for (const item of todo) {
    item.fit.setEllipsis(false);
    item.fit.apply('base');
    item.fit.applySub(false);
  }
  for (const item of todo) {
    item.step = nextLabelFit('base', item.fit.overflows());
    item.subCut = item.fit.subCut();
  }
  const smaller = todo.filter((item) => item.step !== 'base' || item.subCut);
  for (const item of smaller) {
    if (item.step !== 'base') item.fit.apply(item.step);
    item.subSmall = item.subCut;
    if (item.subSmall) item.fit.applySub(true);
  }
  for (const item of smaller) {
    if (item.step !== 'base') item.step = nextLabelFit(item.step, item.fit.overflows());
    if (item.subSmall) item.subCut = item.fit.subCut();
  }
  /* o mínimo tem fonte própria: mede de novo e só marca o corte (dica) se nem nele o nome coube */
  const clipped = todo.filter((item) => item.step === 'clip');
  for (const item of clipped) item.fit.apply('clip');
  for (const item of clipped) {
    item.cut = item.fit.overflows();
    item.wide = item.cut && item.fit.wordOverflows();
  }
  for (const item of todo) {
    if (item.wide) item.fit.setEllipsis(true);
    item.fit.setCut(item.cut || item.subCut);
    item.fit.measured = item.key;
  }
  return true;
}

/** Larguras fracionárias do texto (Range, mesmo com "…") e da caixa, em px da tela; vazio onde não há layout. */
function fractionalWidths(el: HTMLElement): { text?: number; box?: number } {
  const range = document.createRange();
  if (typeof range.getBoundingClientRect !== 'function') return {};
  range.selectNodeContents(el);
  return { text: range.getBoundingClientRect().width, box: el.getBoundingClientRect().width };
}

function injectNodeCardStyles(): void {
  if (document.getElementById('sdq-node-card-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-node-card-styles';
  style.textContent = `
    .sdq-node {
      --rc: var(--g-normal);
      position: absolute;
      width: 212px;
      padding: 12px;
      box-sizing: border-box;
      display: grid;
      gap: 10px;
      background: var(--g-crypt);
      border: 1px solid color-mix(in srgb, var(--rc) 50%, var(--g-line-iron));
      border-radius: var(--g-r-panel);
      color: var(--g-bone);
      font-family: var(--g-font-body);
      font-size: 15px;
      cursor: grab;
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
      z-index: 2;
    }
    .sdq-node[data-rarity="magic"] { --rc: var(--g-magic); }
    .sdq-node[data-rarity="rare"] { --rc: var(--g-rare); }
    .sdq-node[data-rarity="unique"] { --rc: var(--g-unique); }
    .sdq-node--selected { outline: 2px solid var(--g-arcane-hi); outline-offset: 3px; z-index: 4; }
    .sdq-node--flagged { outline: 3px solid var(--g-warn); outline-offset: 4px; z-index: 4; box-shadow: 0 0 18px 2px color-mix(in srgb, var(--g-warn) calc(45% * var(--g-glow, 1)), transparent); }
    .sdq-node--pressure-warn { border-color: var(--g-warn); }
    .sdq-node--pressure-hot { border-color: var(--g-hot); box-shadow: 0 0 0 1px var(--g-hot); }
    .sdq-node--chaos { border-color: var(--g-hot); }
    .sdq-node--chaos::after {
      content: "";
      position: absolute;
      inset: -7px;
      border: 1px dashed var(--g-hot);
      border-radius: 6px;
      pointer-events: none;
    }
    .sdq-node--chaos[data-chaos="down"] { opacity: 0.78; }
    .sdq-node__flag {
      position: absolute;
      top: -14px;
      right: 10px;
      max-width: calc(100% - 20px);
      padding: 4px 7px;
      border: 1px solid currentColor;
      border-radius: var(--g-r-ctl);
      background: var(--g-crypt);
      font: 700 13px/1 var(--g-font-body);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sdq-node__flag--hot { color: var(--g-hot); background: var(--g-hot-night); }
    .sdq-node__flag--warn { color: var(--g-warn); }
    .sdq-node__flag--chaos { left: 10px; right: auto; color: var(--g-hot); background: var(--g-hot-night); }
    .sdq-node:has(.sdq-node__flag--chaos:not([hidden])) .sdq-node__flag:not(.sdq-node__flag--chaos) { top: auto; bottom: -14px; }
    .sdq-node__head { display: grid; grid-template-columns: 40px minmax(0, 1fr); gap: 10px; align-items: center; }
    .sdq-node__socket {
      width: 40px; height: 40px; display: grid; place-items: center;
      border-radius: 50%; background: var(--g-abyss); color: var(--rc);
      border: 1px solid color-mix(in srgb, var(--rc) 55%, transparent);
    }
    .sdq-node__socket svg { width: 26px; height: 26px; }
    .sdq-node__text { min-width: 0; display: grid; gap: 2px; }
    .sdq-node__name { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
    /* AD-128: nome em até 2 linhas equilibradas, quebrando só entre palavras; palavra que não cabe sozinha transborda,
       a medida desce a fonte até o mínimo (clip) e, se nem nele couber, ela ganha reticências (nunca quebra no meio)
       e a dica, o title e o leitor de tela têm o nome inteiro. */
    .sdq-node__label {
      min-width: 0; font: 700 18px/1.15 var(--g-font-body); color: var(--g-bone);
      white-space: normal; text-wrap: balance; -webkit-hyphens: manual; hyphens: manual; overflow-wrap: normal; word-break: normal;
      display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden;
    }
    .sdq-node__label[data-fit="small"] { font-size: 15px; }
    .sdq-node__label[data-fit="clip"] { font-size: 13px; }
    /* reticências não agem no -webkit-box: a palavra larga demais vira uma linha com "…" */
    .sdq-node__label[data-ellipsis] { display: block; white-space: nowrap; text-overflow: ellipsis; }
    .sdq-node__sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
    .sdq-node__sub {
      min-width: 0; margin-top: -1px; font: 500 13px/1.25 var(--g-font-body); color: var(--g-dust);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .sdq-node__sub[hidden] { display: none; }
    .sdq-node__sub[data-fit="small"] { font-size: 12px; letter-spacing: -0.01em; }
    .sdq-node__full {
      display: none; position: absolute; left: 0; bottom: calc(100% + 20px); z-index: 6;
      width: max-content; max-width: 300px; padding: 6px 9px; box-sizing: border-box;
      background: var(--g-crypt); color: var(--g-bone); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl);
      box-shadow: var(--g-float); font: 600 14px/1.3 var(--g-font-body); white-space: normal; overflow-wrap: anywhere;
      pointer-events: none;
    }
    @media (hover: hover) { .sdq-node[data-name-cut]:hover .sdq-node__full { display: block; } }
    .sdq-node[data-name-cut]:focus-within .sdq-node__full { display: block; }
    .sdq-node__reps {
      flex: none; font: 600 14px var(--g-font-mono); color: var(--g-ash);
      padding: 0 4px; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl);
    }
    .sdq-node__type {
      font: 500 15px/1.2 var(--g-font-body); color: var(--rc);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .sdq-node__tags { display: flex; flex-wrap: wrap; gap: 4px 6px; }
    .sdq-node__tag {
      font: 500 14px/1.3 var(--g-font-mono); color: var(--g-ash);
      padding: 1px 6px; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl);
      max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .sdq-node__metrics { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
    .sdq-node__metric { padding: 3px 7px; background: var(--g-stone); border-radius: 2px; display: grid; min-width: 0; }
    .sdq-node__metric span { font: 500 13px/1.2 var(--g-font-body); color: var(--g-dust); }
    .sdq-node__metric b {
      font: 600 16px/1.25 var(--g-font-mono); font-variant-numeric: tabular-nums;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .sdq-node__metric--wide { grid-column: 1 / -1; }
    .sdq-node__metric b[data-tone="hot"] { color: var(--g-hot); }
    .sdq-node__metric b[data-tone="warn"] { color: var(--g-warn); }
    .sdq-node__hp { position: relative; z-index: 4; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; }
    .sdq-node__hp[hidden] { display: none; }
    .sdq-node__hp-bar {
      position: relative; height: 10px; overflow: hidden; border-radius: 2px;
      background: var(--g-abyss); border: 1px solid var(--g-line-iron);
    }
    .sdq-node__hp-bar i, .sdq-node__hp-bar s { position: absolute; inset: 0 auto 0 0; display: block; width: 100%; }
    .sdq-node__hp-bar s { background: var(--g-bone); opacity: 0.55; text-decoration: none; }
    .sdq-node__hp-bar i {
      background: var(--g-ok);
      background-image: repeating-linear-gradient(90deg, transparent 0 calc(10% - 1px), rgba(0, 0, 0, 0.35) calc(10% - 1px) 10%);
    }
    .sdq-node__hp[data-tone="warn"] .sdq-node__hp-bar i { background-color: var(--g-warn); }
    .sdq-node__hp[data-tone="hot"] .sdq-node__hp-bar i { background-color: var(--g-hot); }
    .sdq-node__hp[data-tone="hot"] .sdq-node__hp-bar { border-color: var(--g-hot); }
    .sdq-node__hp-num { min-width: 3ch; text-align: right; font: 700 14px/1 var(--g-font-mono); font-variant-numeric: tabular-nums; color: var(--g-ok); }
    .sdq-node__hp[data-tone="warn"] .sdq-node__hp-num { color: var(--g-warn); }
    .sdq-node__hp[data-tone="hot"] .sdq-node__hp-num { color: var(--g-hot); }
    html:not([data-reduce-motion]) .sdq-node__hp-bar i { transition: width 0.3s ease-out, background-color 0.3s; }
    html:not([data-reduce-motion]) .sdq-node__hp-bar s { transition: width 0.5s ease-in 0.45s; }
    @keyframes sdq-node-hp-hit { 0% { filter: brightness(2.2); } 100% { filter: none; } }
    html:not([data-reduce-motion]) .sdq-node__hp[data-hit] .sdq-node__hp-bar { animation: sdq-node-hp-hit 0.35s ease-out; }
    @media (prefers-reduced-motion: reduce) {
      .sdq-node__hp-bar i, .sdq-node__hp-bar s { transition: none !important; }
      .sdq-node__hp[data-hit] .sdq-node__hp-bar { animation: none !important; }
    }
    .sdq-blueprint--far .sdq-node__hp-bar { height: 22px; }
    .sdq-blueprint--far .sdq-node__hp-num { font-size: 26px; }
    .sdq-node__load { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; }
    .sdq-node__ms-bar { height: 6px; border-radius: 1px; background: var(--g-stone); overflow: hidden; }
    .sdq-node__ms-bar i { display: block; height: 100%; width: 0; background: var(--g-ok); }
    .sdq-node__ms-bar--warn i { background: var(--g-warn); }
    .sdq-node__ms-bar--hot i { background: var(--g-hot); }
    .sdq-node__load-text { font: 600 14px var(--g-font-mono); color: var(--g-ash); white-space: nowrap; }
    .sdq-node__load-reason {
      margin: -4px 0 0; font: 500 13px/1.3 var(--g-font-body); color: var(--g-ash);
      display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
    }
    /* Tray under the selected card: it never changes the card's box, so edges and neighbours stay put. */
    .sdq-node__footer {
      display: none; align-items: center; justify-content: space-between; gap: 6px;
      position: absolute; left: -4px; right: -4px; top: calc(100% + 9px);
      padding: 6px 8px; background: var(--g-crypt);
      border: 1px solid var(--g-arcane-hi); border-radius: var(--g-r-panel); box-shadow: var(--g-float);
    }
    .sdq-node--selected .sdq-node__footer { display: flex; }
    .sdq-node__stepper { display: inline-flex; align-items: center; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); }
    .sdq-node__stepper span { min-width: 40px; text-align: center; font: 600 14px var(--g-font-mono); }
    .sdq-node__rep-btn, .sdq-node__details, .sdq-node__tip {
      width: 34px; height: 34px; display: inline-grid; place-items: center; padding: 0;
      background: none; border: 0; border-radius: var(--g-r-ctl); color: var(--g-bone);
      font: 700 17px var(--g-font-body); cursor: pointer; touch-action: manipulation;
    }
    .sdq-node__rep-btn:hover, .sdq-node__details:hover, .sdq-node__tip:hover { background: var(--g-stone-hi); }
    .sdq-node__rep-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .sdq-node__details, .sdq-node__tip { border: 1px solid var(--g-line-iron); color: var(--g-ash); }
    .sdq-node__details svg { width: 18px; height: 18px; pointer-events: none; }
    .sdq-node__tip { font: 700 13px var(--g-font-mono); }
    .sdq-node__tip[hidden] { display: none; }
    .sdq-node__actions { display: inline-flex; gap: 6px; }
    .sdq-node__tip-bubble {
      position: absolute; left: 8px; right: 8px; bottom: calc(100% + 8px); z-index: 5;
      padding: 8px; border-radius: var(--g-r-panel); border: 1px solid var(--g-line-rune);
      background: var(--g-crypt); color: var(--g-bone); font-size: 13px; line-height: 1.35; box-shadow: var(--g-float);
    }
    /* AD-167: desequilíbrio do Game Server depois de escalar, acima do cartão (não muda a caixa nem as setas) */
    .sdq-node__scale {
      position: absolute; left: -4px; right: -4px; bottom: calc(100% + 22px); z-index: 5; display: grid; gap: 6px;
      padding: 8px 10px; border-radius: var(--g-r-panel); border: 1px solid var(--g-line-rune);
      background: var(--g-crypt); color: var(--g-bone); box-shadow: var(--g-float); pointer-events: none;
    }
    .sdq-node__scale[hidden] { display: none; }
    .sdq-node__scale-row { display: grid; grid-template-columns: 78px minmax(0, 1fr) 46px; gap: 8px; align-items: center; font: 600 13px/1.2 var(--g-font-body); }
    .sdq-node__scale-row b { font: 600 13px var(--g-font-mono); font-variant-numeric: tabular-nums; text-align: right; }
    .sdq-node__scale-bar { height: 8px; border-radius: 1px; background: var(--g-stone); overflow: hidden; }
    .sdq-node__scale-bar i { display: block; height: 100%; width: 0; background: var(--g-ok); }
    .sdq-node__scale-row[data-tone="warn"] .sdq-node__scale-bar i { background: var(--g-warn); }
    .sdq-node__scale-row[data-tone="hot"] .sdq-node__scale-bar i { background: var(--g-hot); }
    .sdq-node__scale-row[data-tone="hot"] b { color: var(--g-hot); }
    html:not([data-reduce-motion]) .sdq-node__scale-bar i { transition: width ${GAME_MINUTE_MS}ms linear; }
    @media (prefers-reduced-motion: reduce) { .sdq-node__scale-bar i { transition: none !important; } }
    .sdq-node__scale-clock { font: 600 12px var(--g-font-mono); color: var(--g-dust); }
    .sdq-node__scale-text { margin: 0; font: 500 13px/1.3 var(--g-font-body); color: var(--g-ash); }
    .sdq-node__handle {
      position: absolute; width: 10px; height: 10px;
      background: var(--g-crypt); border: 1px solid var(--g-arcane); top: 50%;
      transform: translateY(-50%) rotate(45deg);
      z-index: 3;
      touch-action: none;
    }
    .sdq-node__handle--in { left: -6px; }
    .sdq-node__handle--out { right: -6px; }
    .sdq-node__handle::after { content: ""; position: absolute; inset: -10px; }
    /* Semantic zoom (B3b): below 60% the card keeps rune, name and load, in type big enough to read. */
    .sdq-blueprint--far .sdq-node__type,
    .sdq-blueprint--far .sdq-node__reps,
    .sdq-blueprint--far .sdq-node__tags,
    .sdq-blueprint--far .sdq-node__metrics,
    .sdq-blueprint--far .sdq-node__footer,
    .sdq-blueprint--far .sdq-node__tip-bubble,
    .sdq-blueprint--far .sdq-node__load-reason { display: none !important; }
    .sdq-blueprint--far .sdq-node { width: 188px; max-width: 188px; }
    .sdq-blueprint--far .sdq-node__label { font-size: 22px; line-height: 1.1; }
    .sdq-blueprint--far .sdq-node__label[data-fit="small"] { font-size: 18px; }
    .sdq-blueprint--far .sdq-node__label[data-fit="clip"] { font-size: 16px; }
    .sdq-blueprint--far .sdq-node__sub { font-size: 16px; }
    .sdq-blueprint--far .sdq-node__sub[data-fit="small"] { font-size: 13px; }
    .sdq-blueprint--far .sdq-node__full { font-size: 24px; max-width: 420px; bottom: calc(100% + 28px); }
    .sdq-blueprint--far .sdq-node__head { grid-template-columns: 44px minmax(0, 1fr); }
    .sdq-blueprint--far .sdq-node__socket { width: 44px; height: 44px; }
    .sdq-blueprint--far .sdq-node__socket svg { width: 30px; height: 30px; }
    .sdq-blueprint--far .sdq-node__ms-bar { height: 12px; }
    .sdq-blueprint--far .sdq-node__load-text { font-size: 20px; }
    .sdq-blueprint--far .sdq-node__flag { font-size: 18px; top: -20px; }
    .sdq-node[data-tray="above"] .sdq-node__footer { top: auto; bottom: calc(100% + 9px); }
    .sdq-node[data-tray="right"] .sdq-node__footer { top: 0; left: calc(100% + 9px); right: auto; width: max-content; }
    .sdq-node__line { display: none; margin: 0; font: 600 14px/1.2 var(--g-font-mono); color: var(--g-bone); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .sdq-node__line > span { flex: none; }
    .sdq-node__lat[hidden] { display: none; }
    .sdq-node__line[data-tone="hot"] { color: var(--g-hot); }
    .sdq-node__line[data-tone="warn"] { color: var(--g-warn); }
    /* Horde on: a card keeps one line of numbers so it grows less than the room its tags leave (cards never pile up);
       the four figures and the why open on the selected card, which sits above its neighbours. */
    .sdq-node:not(.sdq-node--selected) .sdq-node__metrics,
    .sdq-node:not(.sdq-node--selected) .sdq-node__load-reason { display: none; }
    .sdq-node:not(.sdq-node--selected) .sdq-node__line:not([hidden]) { display: flex; flex-wrap: wrap; }
    /* Portrait touch: the flow runs top to bottom, so the ports sit on top and bottom. */
    .sdq-blueprint--v .sdq-node .sdq-node__handle--in { left: 50%; right: auto; top: -14px; transform: translateX(-50%) rotate(45deg); }
    .sdq-blueprint--v .sdq-node .sdq-node__handle--out { left: 50%; right: auto; top: auto; bottom: -14px; transform: translateX(-50%) rotate(45deg); }
    .sdq-blueprint--v .sdq-node__flag:not(.sdq-node__flag--chaos) { left: calc(50% + 20px); right: auto; max-width: none; }
    /* Touch: compact card, one line of numbers while simulating (the four figures live in the sheet),
       no stepper on the card (it is in the sheet) and the bottleneck flag under the card, so it never
       fights the edge pill that comes in from above. */
    @media ${MQ.touch} {
      .sdq-node { width: 184px; padding: 8px; gap: 6px; }
      .sdq-node__head { grid-template-columns: 30px minmax(0, 1fr); gap: 6px; }
      .sdq-node__socket { width: 30px; height: 30px; }
      .sdq-node__socket svg { width: 20px; height: 20px; }
      .sdq-node__label { font-size: 15px; }
      .sdq-node__label[data-fit="small"] { font-size: 13px; }
      .sdq-node__label[data-fit="clip"] { font-size: 12px; }
      .sdq-node__sub { font-size: 12px; }
      .sdq-node[data-name-cut] .sdq-node__full { display: none !important; }
      .sdq-node__type { font-size: 13px; }
      .sdq-node__tag { font-size: 12px; }
      .sdq-node__tag:nth-child(n + 2) { display: none; }
      .sdq-node__footer, .sdq-node__load-reason, .sdq-node__metrics, .sdq-node__load-text { display: none !important; }
      .sdq-node__line:not([hidden]) { display: flex; flex-wrap: wrap; }
      .sdq-node__flag { top: auto; bottom: -14px; font-size: 12px; }
      .sdq-node__flag--chaos { top: -14px; bottom: auto; }
      .sdq-node:has(.sdq-node__flag--chaos:not([hidden])) .sdq-node__flag:not(.sdq-node__flag--chaos) { bottom: -14px; }
      .sdq-blueprint--far .sdq-node__flag { top: auto; bottom: -20px; }
      .sdq-blueprint--far .sdq-node__flag--chaos { top: -20px; bottom: auto; }
      .sdq-blueprint--far .sdq-node:has(.sdq-node__flag--chaos:not([hidden])) .sdq-node__flag:not(.sdq-node__flag--chaos) { bottom: -20px; }
      .sdq-node__handle::after { inset: -17px; }
      .sdq-blueprint--far .sdq-node { width: 184px; max-width: 184px; }
      .sdq-node__line { font-size: 13px; }
      .sdq-blueprint--far .sdq-node__line { font-size: 18px; }
      .sdq-blueprint--far .sdq-node__lat { flex-basis: 100%; }
      .sdq-blueprint--far .sdq-node__sep { display: none; }
      .sdq-node__hp-bar { height: 12px; }
      .sdq-node:has(.sdq-node__hp:not([hidden])) .sdq-node__load { display: none; }
    }
  `;
  document.head.append(style);
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

function successText(v: number): string {
  if (v >= 0.9995) return '100%';
  const p = v * 100;
  return `${new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: p >= 99 ? 1 : 0 }).format(Math.floor(p * 10) / 10)}%`;
}

function latencyText(ms: number): string {
  return `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;
}

/**
 * The touch card's single line: "3.840/s · lat. 42 ms". The engine has a mean latency per node,
 * not a p99, so the line says "lat." (CANVAS-V2 §5).
 */
export function cardLine(
  stats: Pick<NodeLiveStats, 'inRps' | 'outRps'> | null,
  latencyMs: number | null,
  source = false,
): string {
  const { rps, latency } = cardLineParts(stats, latencyMs, source);
  return latency == null ? rps : `${rps} · ${t('node.line.lat')} ${latency}`;
}

/** The card's compact line in two pieces that never split inside: throughput, then latency (its own row when they do not fit). */
export function cardLineParts(
  stats: Pick<NodeLiveStats, 'inRps' | 'outRps'> | null,
  latencyMs: number | null,
  source = false,
): { rps: string; latency: string | null } {
  const rps = stats ? `${formatCount(source ? stats.outRps : stats.inRps)}/s` : '—';
  return { rps, latency: source || latencyMs == null ? null : latencyText(latencyMs) };
}

export function createNodeCard(node: ComponentNode, callbacks: NodeCardCallbacks): NodeCardHandle {
  injectNodeCardStyles();
  const meta = getComponentMeta(node.type);
  const rarity = CATEGORY_RARITY[meta.category];

  const root = document.createElement('div');
  root.className = 'sdq-node';
  root.dataset.nodeId = node.id;
  root.dataset.testid = `blueprint-node-${node.id}`;
  root.dataset.rarity = rarity;
  root.dataset.category = meta.category;
  root.style.left = `${node.position.x}px`;
  root.style.top = `${node.position.y}px`;

  const handleIn = document.createElement('div');
  handleIn.className = 'sdq-node__handle sdq-node__handle--in';
  handleIn.dataset.handle = 'in';
  const handleOut = document.createElement('div');
  handleOut.className = 'sdq-node__handle sdq-node__handle--out';
  handleOut.dataset.handle = 'out';

  const head = document.createElement('div');
  head.className = 'sdq-node__head';
  const socket = document.createElement('div');
  socket.className = 'sdq-node__socket';
  socket.append(runeIcon(node.type));
  const textCol = document.createElement('div');
  textCol.className = 'sdq-node__text';
  const nameRow = document.createElement('div');
  nameRow.className = 'sdq-node__name';
  const labelEl = document.createElement('div');
  labelEl.className = 'sdq-node__label';
  labelEl.dataset.testid = 'node-label';
  labelEl.dataset.fit = 'base';
  const repsBadge = document.createElement('span');
  repsBadge.className = 'sdq-node__reps';
  repsBadge.setAttribute('data-testid', `node-reps-${node.id}`);
  nameRow.append(labelEl, repsBadge);
  /* complemento entre parênteses: visível embaixo; o leitor de tela ouve o nome inteiro pelo trecho oculto no nome */
  const subEl = document.createElement('div');
  subEl.className = 'sdq-node__sub';
  subEl.dataset.testid = 'node-label-sub';
  subEl.setAttribute('aria-hidden', 'true');
  subEl.hidden = true;
  const fullName = document.createElement('div');
  fullName.className = 'sdq-node__full';
  fullName.dataset.testid = `node-fullname-${node.id}`;
  fullName.setAttribute('role', 'tooltip');
  fullName.setAttribute('aria-hidden', 'true');
  const typeEl = document.createElement('div');
  typeEl.className = 'sdq-node__type';
  typeEl.dataset.testid = 'node-rarity';
  textCol.append(nameRow, subEl, typeEl);
  head.append(socket, textCol);

  const hp = document.createElement('div');
  hp.className = 'sdq-node__hp';
  hp.setAttribute('data-testid', `node-hp-${node.id}`);
  hp.setAttribute('role', 'meter');
  hp.setAttribute('aria-valuemin', '0');
  hp.setAttribute('aria-valuemax', '100');
  hp.hidden = true;
  const hpBar = document.createElement('span');
  hpBar.className = 'sdq-node__hp-bar';
  const hpGhost = document.createElement('s');
  const hpFill = document.createElement('i');
  hpBar.append(hpGhost, hpFill);
  const hpNum = document.createElement('span');
  hpNum.className = 'sdq-node__hp-num';
  hp.append(hpBar, hpNum);
  let hpShown: number | null = null;
  let hpHitTimer = 0;

  const tagsEl = document.createElement('div');
  tagsEl.className = 'sdq-node__tags';
  tagsEl.setAttribute('data-testid', `node-tags-${node.id}`);

  const chaosBadge = document.createElement('div');
  chaosBadge.className = 'sdq-node__flag sdq-node__flag--chaos';
  chaosBadge.setAttribute('data-testid', `node-chaos-${node.id}`);
  chaosBadge.setAttribute('role', 'status');
  chaosBadge.hidden = true;

  const loadLabel = document.createElement('div');
  loadLabel.className = 'sdq-node__flag';
  loadLabel.dataset.testid = 'load-label';
  loadLabel.hidden = true;

  const metrics = document.createElement('div');
  metrics.className = 'sdq-node__metrics';
  metrics.setAttribute('data-testid', `node-metrics-${node.id}`);
  metrics.hidden = true;
  const metric = (key: string): { box: HTMLElement; label: HTMLSpanElement; value: HTMLElement } => {
    const box = document.createElement('div');
    box.className = 'sdq-node__metric';
    box.dataset.metric = key;
    const label = document.createElement('span');
    const value = document.createElement('b');
    box.append(label, value);
    metrics.append(box);
    return { box, label, value };
  };
  const mIn = metric('in');
  const mOut = metric('out');
  const mOk = metric('success');
  const mLat = metric('latency');

  const load = document.createElement('div');
  load.className = 'sdq-node__load';
  load.hidden = true;
  const msBar = document.createElement('div');
  msBar.className = 'sdq-node__ms-bar';
  msBar.dataset.testid = 'ms-bar';
  msBar.setAttribute('role', 'meter');
  msBar.setAttribute('aria-valuemin', '0');
  msBar.setAttribute('aria-valuemax', '100');
  msBar.hidden = true;
  const msFill = document.createElement('i');
  msBar.append(msFill);
  const loadText = document.createElement('span');
  loadText.className = 'sdq-node__load-text';
  loadText.setAttribute('data-testid', `node-load-${node.id}`);
  load.append(msBar, loadText);

  const line = document.createElement('p');
  line.className = 'sdq-node__line';
  line.setAttribute('data-testid', `node-line-${node.id}`);
  line.hidden = true;
  const lineRps = document.createElement('span');
  const lineLat = document.createElement('span');
  lineLat.className = 'sdq-node__lat';
  const lineSep = document.createElement('span');
  lineSep.className = 'sdq-node__sep';
  lineSep.textContent = '\u00a0·\u00a0';
  const lineLatText = document.createElement('span');
  lineLat.append(lineSep, lineLatText);
  line.append(lineRps, lineLat);

  const loadReason = document.createElement('p');
  loadReason.className = 'sdq-node__load-reason';
  loadReason.dataset.testid = 'load-reason';
  loadReason.hidden = true;

  const footer = document.createElement('div');
  footer.className = 'sdq-node__footer';
  footer.setAttribute('data-testid', `node-footer-${node.id}`);
  const stepper = document.createElement('div');
  stepper.className = 'sdq-node__stepper';
  stepper.setAttribute('role', 'group');
  const minus = document.createElement('button');
  minus.type = 'button';
  minus.className = 'sdq-node__rep-btn';
  minus.textContent = '−';
  const repsLabel = document.createElement('span');
  repsLabel.dataset.testid = `replicas-${node.id}`;
  const plus = document.createElement('button');
  plus.type = 'button';
  plus.className = 'sdq-node__rep-btn';
  plus.textContent = '+';
  stepper.append(minus, repsLabel, plus);
  const actions = document.createElement('div');
  actions.className = 'sdq-node__actions';
  const tipBtn = document.createElement('button');
  tipBtn.type = 'button';
  tipBtn.className = 'sdq-node__tip';
  tipBtn.setAttribute('data-testid', `node-tip-${node.id}`);
  tipBtn.textContent = 'i';
  tipBtn.hidden = true;
  const details = document.createElement('button');
  details.type = 'button';
  details.className = 'sdq-node__details';
  details.setAttribute('data-testid', `node-details-${node.id}`);
  details.setAttribute('aria-keyshortcuts', 'Enter');
  details.append(uiIcon('gear'));
  actions.append(tipBtn, details);
  footer.append(stepper, actions);

  const tipBubble = document.createElement('div');
  tipBubble.className = 'sdq-node__tip-bubble';
  tipBubble.setAttribute('data-testid', `node-tip-bubble-${node.id}`);
  tipBubble.setAttribute('role', 'status');
  tipBubble.hidden = true;

  const scaleBox = document.createElement('div');
  scaleBox.className = 'sdq-node__scale';
  scaleBox.dataset.testid = `game-scale-${node.id}`;
  scaleBox.hidden = true;
  const scaleRow = (kind: 'old' | 'new') => {
    const row = document.createElement('div');
    row.className = 'sdq-node__scale-row';
    row.dataset.testid = `game-scale-${kind}-${node.id}`;
    const label = document.createElement('span');
    const bar = document.createElement('span');
    bar.className = 'sdq-node__scale-bar';
    const fill = document.createElement('i');
    bar.append(fill);
    const value = document.createElement('b');
    row.append(label, bar, value);
    return { row, label, fill, value };
  };
  const scaleOld = scaleRow('old');
  const scaleNew = scaleRow('new');
  const scaleClock = document.createElement('span');
  scaleClock.className = 'sdq-node__scale-clock';
  scaleClock.setAttribute('aria-hidden', 'true');
  const scaleText = document.createElement('p');
  scaleText.className = 'sdq-node__scale-text';
  scaleText.setAttribute('aria-live', 'polite');
  scaleBox.append(scaleOld.row, scaleNew.row, scaleClock, scaleText);

  root.append(handleIn, handleOut, chaosBadge, loadLabel, hp, head, tagsEl, metrics, line, load, loadReason, tipBubble, scaleBox, fullName, footer);

  let latestNode = node;
  let labelShown = '';
  const labelFit: LabelFitHooks = {
    measured: null,
    key() {
      if (!root.isConnected) return null;
      const width = root.offsetWidth;
      if (width === 0) return null;
      const far = root.closest('.sdq-blueprint--far') !== null;
      return `${labelShown}|${far ? 'far' : 'near'}|${width}`;
    },
    apply(fit) {
      labelEl.dataset.fit = fit;
    },
    applySub(small) {
      subEl.dataset.fit = small ? 'small' : 'base';
    },
    wordOverflows() {
      return textOverflows({ scroll: labelEl.scrollWidth, client: labelEl.clientWidth });
    },
    setEllipsis(on) {
      if (on) labelEl.dataset.ellipsis = '';
      else delete labelEl.dataset.ellipsis;
    },
    overflows() {
      /* altura: o corte das 2 linhas é uma linha inteira, 1 px de arredondamento não conta */
      return labelEl.scrollHeight > labelEl.clientHeight + 1 || textOverflows({ scroll: labelEl.scrollWidth, client: labelEl.clientWidth });
    },
    subCut() {
      if (subEl.hidden) return false;
      return textOverflows({ scroll: subEl.scrollWidth, client: subEl.clientWidth, ...fractionalWidths(subEl) });
    },
    setCut(cut) {
      if (cut) root.dataset.nameCut = '';
      else delete root.dataset.nameCut;
    },
  };
  let lastPressure: Parameters<NodeCardHandle['setPressure']> = [null];
  let lastReps = node.replicas ?? 1;
  let scaleOut: { from: number; to: number; startedAt: number; reduced: boolean; balancedAt: number | null } | null = null;
  let scaleTimer: number | undefined;

  const stopScaleOut = (): void => {
    window.clearInterval(scaleTimer);
    window.clearTimeout(scaleTimer);
    scaleTimer = undefined;
    scaleOut = null;
    scaleBox.hidden = true;
  };
  const paintScaleRow = (r: ReturnType<typeof scaleRow>, labelKey: 'node.scale.old' | 'node.scale.new', count: number, use: number): void => {
    r.label.textContent = tReplace(labelKey, { n: count });
    r.fill.style.width = `${Math.max(0, Math.min(100, use * 100))}%`;
    r.value.textContent = pct(use);
    r.row.dataset.use = String(Math.round(use * 100));
    r.row.dataset.tone = use > 1 ? 'hot' : use >= 0.85 ? 'warn' : '';
  };
  /** Pinta o quadro do minuto atual; devolve false quando é hora de sumir. */
  const renderScaleOut = (): boolean => {
    if (!scaleOut) return false;
    const now = Date.now();
    const util = lastPressure[3]?.utilization ?? null;
    const minute = scaleOut.reduced ? 0 : Math.min(GAME_MATCH_MINUTES, Math.floor((now - scaleOut.startedAt) / GAME_MINUTE_MS));
    const frame = scaleOutFrame({ utilization: util ?? 0, from: scaleOut.from, to: scaleOut.to, minute });
    if (frame.balanced && !scaleOut.reduced && scaleOut.balancedAt === null) scaleOut.balancedAt = now;
    if (scaleOut.balancedAt !== null && now - scaleOut.balancedAt >= SCALE_OUT_HOLD_MS) return false;
    scaleBox.hidden = util === null || util <= 0;
    const balanceAt = Math.ceil(scaleOutBalanceMinute(scaleOut.from, scaleOut.to));
    scaleBox.dataset.from = String(scaleOut.from);
    scaleBox.dataset.to = String(scaleOut.to);
    scaleBox.dataset.minute = String(frame.minute);
    scaleBox.dataset.balanceMinute = String(balanceAt);
    scaleBox.dataset.phase = scaleOut.reduced ? 'static' : frame.balanced ? 'balanced' : 'moving';
    paintScaleRow(scaleOld, 'node.scale.old', scaleOut.from, frame.oldReplica);
    paintScaleRow(scaleNew, 'node.scale.new', scaleOut.to - scaleOut.from, frame.newReplica);
    scaleClock.textContent = tReplace('node.scale.clock', { m: frame.minute, total: GAME_MATCH_MINUTES });
    scaleClock.hidden = scaleOut.reduced;
    const text = scaleOut.reduced
      ? tReplace('node.scale.static', { m: balanceAt, total: GAME_MATCH_MINUTES })
      : frame.balanced
        ? tReplace('node.scale.balanced', { m: balanceAt })
        : t('node.scale.moving');
    if (scaleText.textContent !== text) scaleText.textContent = text;
    return true;
  };
  /** AD-167: escalar não move partida; as antigas seguem cheias e as novas vazias até chegarem partidas novas. */
  const startScaleOut = (from: number, to: number): void => {
    stopScaleOut();
    const reduced = isReducedMotion();
    scaleOut = { from, to, startedAt: Date.now(), reduced, balancedAt: null };
    renderScaleOut();
    if (reduced) {
      scaleTimer = window.setTimeout(stopScaleOut, SCALE_OUT_STATIC_MS);
      return;
    }
    scaleTimer = window.setInterval(() => {
      if (!renderScaleOut()) stopScaleOut();
    }, GAME_MINUTE_MS);
  };

  const applyChromeLabels = (): void => {
    minus.setAttribute('aria-label', t('canvas.aria.decReplicas'));
    plus.setAttribute('aria-label', t('canvas.aria.incReplicas'));
    stepper.setAttribute('aria-label', t('component.replicas'));
    details.setAttribute('aria-label', t('canvas.aria.config'));
    details.title = `${t('canvas.aria.config')} (Enter)`;
    mIn.label.textContent = t('node.metric.in');
    mOut.label.textContent = t('node.metric.out');
    mOk.label.textContent = t('node.metric.success');
    mLat.label.textContent = t('node.metric.latency');
    if (hpShown !== null) hp.setAttribute('aria-label', tReplace('node.hp', { n: hpShown }));
  };

  const setHealth = (value: number | null): void => {
    if (value === null) {
      hp.hidden = true;
      hpShown = null;
      return;
    }
    const n = Math.round(value * 100);
    if (hpShown !== null && n < hpShown) {
      window.clearTimeout(hpHitTimer);
      hp.removeAttribute('data-hit');
      void hp.offsetWidth;
      hp.setAttribute('data-hit', '');
      hpHitTimer = window.setTimeout(() => hp.removeAttribute('data-hit'), 400);
    }
    hp.hidden = false;
    hpShown = n;
    hp.dataset.hp = String(n);
    hp.dataset.tone = healthTone(value);
    hpFill.style.width = `${n}%`;
    hpGhost.style.width = `${n}%`;
    hpNum.textContent = String(n);
    hp.setAttribute('aria-valuenow', String(n));
    hp.setAttribute('aria-label', tReplace('node.hp', { n }));
  };

  const sync = (n: ComponentNode): void => {
    latestNode = n;
    applyChromeLabels();
    const reps = n.replicas ?? 1;
    if (n.type === 'game_server' && reps > lastReps) startScaleOut(lastReps, reps);
    else if (scaleOut && (reps < lastReps || n.type !== 'game_server')) stopScaleOut();
    lastReps = reps;
    root.style.left = `${n.position.x}px`;
    root.style.top = `${n.position.y}px`;
    const { main, sub } = splitLabel(n.label);
    const shown = `${main}\u0000${sub}\u0000${getLocale()}`;
    if (shown !== labelShown) {
      labelShown = shown;
      labelEl.lang = getLocale() === 'en' ? 'en' : 'pt-BR';
      labelEl.replaceChildren(document.createTextNode(main));
      if (sub) {
        const sr = document.createElement('span');
        sr.className = 'sdq-node__sr';
        sr.textContent = ` (${sub})`;
        labelEl.append(sr);
      }
      subEl.textContent = sub;
      subEl.lang = labelEl.lang;
      subEl.hidden = sub === '';
      fullName.textContent = n.label.trim();
      root.dataset.label = n.label;
      labelFit.measured = null;
      if (root.isConnected) fitNodeLabels([handle]);
    }
    labelEl.title = n.label;
    repsBadge.textContent = `×${formatCount(reps)}`;
    repsBadge.setAttribute('aria-label', tReplace('node.replicasAria', { n: reps }));
    typeEl.textContent = nodeTypeLine(n);
    repsLabel.textContent = `×${formatCount(reps)}`;
    minus.disabled = reps <= 1;
    const tags = cardTags(n);
    tagsEl.replaceChildren(
      ...tags.map((text) => {
        const tag = document.createElement('span');
        tag.className = 'sdq-node__tag';
        tag.textContent = text;
        return tag;
      }),
    );
    tagsEl.hidden = tags.length === 0 || !metrics.hidden;
    if (n.config?.kind === 'sql_db' || n.config?.kind === 'nosql_db' || n.type === 'sql_db' || n.type === 'nosql_db') {
      tipBtn.hidden = false;
      tipBtn.setAttribute('aria-label', t('chaos.replicaTip'));
      tipBubble.textContent = t('chaos.replicaTip');
    } else {
      tipBtn.hidden = true;
      tipBubble.hidden = true;
    }
  };
  const setPressure: NodeCardHandle['setPressure'] = (level, latencyMs = null, reason = null, stats = null) => {
    lastPressure = [level, latencyMs, reason, stats];
    if (scaleOut) renderScaleOut();
    root.classList.remove('sdq-node--pressure-warn', 'sdq-node--pressure-hot');
    loadLabel.classList.remove('sdq-node__flag--hot', 'sdq-node__flag--warn', 'sdq-node__flag--backlog', 'sdq-node__load-label--hot', 'sdq-node__load-label--warn');
    msBar.classList.remove('sdq-node__ms-bar--ok', 'sdq-node__ms-bar--warn', 'sdq-node__ms-bar--hot');

    if (level === null) {
      loadLabel.hidden = true;
      loadLabel.textContent = '';
      loadLabel.removeAttribute('title');
      loadReason.hidden = true;
      loadReason.textContent = '';
      metrics.hidden = true;
      line.hidden = true;
      line.removeAttribute('title');
      load.hidden = true;
      msBar.hidden = true;
      loadText.textContent = '';
      tagsEl.hidden = tagsEl.childElementCount === 0;
      setHealth(null);
      return;
    }

    const util = stats?.utilization ?? null;
    const utilText = util != null ? pct(util) : '';
    if (level === 'warn' || level === 'hot') {
      root.classList.add(`sdq-node--pressure-${level}`);
      loadLabel.hidden = false;
      loadLabel.classList.add(`sdq-node__flag--${level}`, `sdq-node__load-label--${level}`);
      const lag = level === 'warn' ? stats?.backlogLagSeconds : null;
      if (lag != null) {
        loadLabel.classList.add('sdq-node__flag--backlog');
        loadLabel.textContent = tReplace('node.flag.backlog', { lag: formatCount(Math.max(1, Math.round(lag))) });
      } else {
        const word = t(level === 'hot' ? 'node.flag.hot' : stats?.busy ? 'node.flag.busy' : 'node.flag.warn');
        loadLabel.textContent = utilText ? `${word} · ${utilText}` : word;
      }
    } else {
      loadLabel.hidden = true;
      loadLabel.textContent = '';
      loadLabel.removeAttribute('title');
    }

    const reasonText = reason?.trim() ?? '';
    if ((level === 'warn' || level === 'hot') && reasonText) {
      loadReason.hidden = false;
      loadReason.textContent = reasonText;
      loadLabel.title = reasonText;
    } else {
      loadReason.hidden = true;
      loadReason.textContent = '';
    }

    tagsEl.hidden = true;
    metrics.hidden = false;
    const source = stats?.source ?? false;
    setHealth(
      stats && !source
        ? nodeHealth({ utilization: stats.utilization, refused: stats.refused, failing: stats.failing, down: root.dataset.chaos === 'down' })
        : null,
    );
    mIn.box.hidden = source;
    mOk.box.hidden = source;
    mLat.box.hidden = source;
    mOut.box.classList.toggle('sdq-node__metric--wide', source);
    mOut.label.textContent = t(source ? 'node.metric.origin' : 'node.metric.out');
    mIn.value.textContent = stats ? formatCount(stats.inRps) : '—';
    mOut.value.textContent = stats ? formatCount(stats.outRps) : '—';
    mOk.value.textContent = stats ? successText(stats.success) : '—';
    mOk.value.dataset.tone = stats && stats.success < 0.99 ? 'hot' : '';
    mLat.value.textContent = latencyMs != null ? latencyText(latencyMs) : '—';
    mLat.value.dataset.tone = level === 'hot' ? 'hot' : level === 'warn' ? 'warn' : '';

    line.hidden = false;
    const parts = cardLineParts(stats, latencyMs, source);
    lineRps.textContent = parts.rps;
    lineLatText.textContent = parts.latency ?? '';
    lineLat.hidden = parts.latency == null;
    line.title = cardLine(stats, latencyMs, source);
    line.dataset.tone = level === 'hot' ? 'hot' : level === 'warn' ? 'warn' : '';
    load.hidden = source;
    msBar.hidden = source;
    msBar.classList.add(`sdq-node__ms-bar--${level}`);
    const width = util != null ? Math.max(0, Math.min(100, util * 100)) : 0;
    msFill.style.width = `${width}%`;
    msBar.setAttribute('aria-valuenow', String(Math.round(width)));
    msBar.setAttribute('aria-label', t('node.metric.load'));
    const notes: string[] = [];
    if (stats && stats.refused >= 0.005) notes.push(tReplace('node.note.refused', { n: pct(stats.refused) }));
    if (stats && stats.failing >= 0.005) notes.push(tReplace('node.note.failing', { n: pct(stats.failing) }));
    loadText.textContent = [utilText, ...notes].filter(Boolean).join(' · ');
    msBar.title = latencyMs != null ? latencyText(latencyMs) : '';
    msBar.dataset.latency = latencyMs != null ? String(latencyMs) : '';
  };

  const onLocaleChange = (): void => {
    sync(latestNode);
    setPressure(...lastPressure);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
  }

  root.addEventListener('pointerdown', (ev) => {
    const el = ev.target as HTMLElement;
    if (el.closest('.sdq-node__rep-btn') || el.closest('.sdq-node__details') || el.closest('.sdq-node__tip')) {
      return;
    }
    if (el.dataset.handle === 'out' || el.closest('[data-handle="out"]')) {
      ev.preventDefault();
      ev.stopPropagation();
      callbacks.onOutHandleDown(node.id, ev);
      return;
    }
    ev.preventDefault();
    callbacks.onSelect(node.id);
    callbacks.onDragStart(node.id, ev);
  });

  minus.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const current = latestNode.replicas ?? 1;
    callbacks.onReplicasChange(node.id, Math.max(1, current - 1));
  });
  plus.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const current = latestNode.replicas ?? 1;
    callbacks.onReplicasChange(node.id, current + 1);
  });
  details.addEventListener('click', (ev) => {
    ev.stopPropagation();
    callbacks.onOpenDetails?.(node.id);
  });
  tipBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    tipBubble.hidden = !tipBubble.hidden;
    tipBubble.textContent = t('chaos.replicaTip');
  });

  const handle: NodeCardHandle = {
    root,
    labelFit,
    setSelected(selected) {
      root.classList.toggle('sdq-node--selected', selected);
      root.setAttribute('aria-selected', String(selected));
      if (!selected) tipBubble.hidden = true;
    },
    setChaos(state) {
      root.classList.toggle('sdq-node--chaos', state !== null);
      if (!state) {
        delete root.dataset.chaos;
        delete root.dataset.chaosTarget;
        chaosBadge.hidden = true;
        chaosBadge.textContent = '';
        return;
      }
      root.dataset.chaos = state.severity;
      root.dataset.chaosTarget = String(state.target);
      chaosBadge.hidden = false;
      chaosBadge.textContent = state.target
        ? t('node.flag.target')
        : `${t(`chaos.node.${state.severity}`)} · ${state.eventLabel}`;
      chaosBadge.title = `${t(`chaos.node.${state.severity}`)} · ${state.eventLabel}`;
    },
    setPressure,
    sync,
    destroy() {
      stopScaleOut();
      if (typeof window !== 'undefined') {
        window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      }
      root.remove();
    },
  };
  sync(node);
  return handle;
}

export function buildNewNode(
  type: ComponentType,
  position: { x: number; y: number },
  id: string,
): ComponentNode {
  const meta = getComponentMeta(type);
  const config = defaultConfigForType(type);
  return {
    id,
    type,
    label: meta.label,
    replicas: 1,
    position: { x: position.x, y: position.y },
    ...(config ? { config } : {}),
  };
}
