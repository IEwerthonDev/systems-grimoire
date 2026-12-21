import { readingMs } from '../ui/reading-time';
import type { BlueprintCanvas } from '../blueprint/blueprint-canvas';
import { t, tReplace } from '../i18n/t';
import { FX_STYLES, REDUCE_MOTION_CSS } from './dom-stage-styles';
import { placeStatus } from './status-placement';
import { CANVAS_BEFORE_FIT_EVENT, CANVAS_VIEW_EVENT } from '../blueprint/canvas-events';
import { createStatusQueue } from './status-queue';
import type { FxPoint, FxRarity } from './fx-events';
import { SPRITE_STRIDE, type SpriteBuffer } from './particle-pool';
import type { BoardMark, FxBox, FxStage, MarkKind, NodeMark, StageAnchor, StageEdge, StageFade, StageMotion, StageNode } from './stage';


const EASE_OUT = 'cubic-bezier(.22,1,.36,1)';
const EASE_IN = 'cubic-bezier(.55,0,1,.45)';
const EASE_STAMP = 'cubic-bezier(.34,1.4,.64,1)';
const SVG_NS = 'http://www.w3.org/2000/svg';
const STATUS_MIN_MS = 2200;

const TONE: Record<string, string> = { arcane: 'var(--g-arcane-hi)', gold: 'var(--g-rare)', hot: 'var(--g-hot)', bone: 'var(--g-bone)' };
const RARITY_CSS: Record<string, string> = { normal: 'var(--g-normal)', common: 'var(--g-normal)', magic: 'var(--g-magic)', uncommon: 'var(--g-magic)', rare: 'var(--g-rare)', unique: 'var(--g-unique)', legendary: 'var(--g-unique)' };

/** The runes of the brand seal's outer ring (docs/design/marca/selo.svg), in a 14-unit box. */
const SEAL_RUNES = ['M0 7V-7M-4-6l4 4 4-4', 'M-3-7V7M-3-4l6 4-6 4', 'M-3-7V7M3-7V7M-3-3l6 6', 'M-3 7V-7l6 4V7', 'M0-7V7M-4-3l4-4 4 4', 'M-3-7l5 5-4 4 5 5', 'M0-7V7M-3-2l6 4', 'M-4 7V-7l4 5 4-5V7', 'M-3 7V-7l6 4-6 3 6 7'];

/** Frame of each school around the summoned rune, in a unit circle. */
function schoolFrame(school: string): string {
  const poly = (n: number, rot: number, r = 1): string =>
    Array.from({ length: n }, (_, i) => {
      const a = rot + (i / n) * Math.PI * 2;
      return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)}`;
    }).join(' ') + 'Z';
  switch (school) {
    case 'client':
      return 'M1 0A1 1 0 1 1-1 0A1 1 0 1 1 1 0Z';
    case 'edge':
      return poly(6, 0);
    case 'traffic':
      return poly(4, -Math.PI / 2);
    case 'compute':
      return 'M-.62-.86H.62L.86-.62V.62L.62.86H-.62L-.86.62V-.62Z';
    case 'data':
      return 'M-.55-.8H.55L1-.25 0 .95-1-.25ZM-1-.25H1';
    case 'messaging':
      return poly(8, Math.PI / 8);
    case 'observability':
      return 'M-1 0Q0-.9 1 0Q0 .9-1 0Z';
    default:
      return 'M0-1 .85-.6V.1C.85.55.5.85 0 1-.5.85-.85.55-.85.1V-.6Z';
  }
}

const SKULL = '<path d="M12 3a8 8 0 0 0-5 14.2V20h10v-2.8A8 8 0 0 0 12 3Z M9 20v-2 M12 20v-2 M15 20v-2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="9" cy="11.5" r="1.7" fill="currentColor"/><circle cx="15" cy="11.5" r="1.7" fill="currentColor"/>';
const STAR = '<path d="M12 2.5l2.2 6.4 6.8.2-5.4 4.1 1.9 6.5L12 15.9l-5.5 3.8 1.9-6.5L3 9.1l6.8-.2Z" fill="currentColor"/>';

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

function div(className: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  return el;
}

/** "Gargalo · 132%": the word hides when the board is zoomed far out, the number stays on the card. */
function fillFlag(flag: HTMLElement, word: string, pct: number): void {
  const w = document.createElement('span');
  w.className = 'sdq-fx-flag__word';
  w.textContent = `${word} ·\u00a0`;
  const n = document.createElement('b');
  n.textContent = `${pct}%`;
  flag.replaceChildren(w, n);
  flag.setAttribute('aria-label', `${word} · ${pct}%`);
}

function hash(s: string): number {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  return x >>> 0;
}

function rng(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let v = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

/** A crack from an edge of the card inwards; seeded by the node id, so the same node always cracks the same way. */
export function crackPath(nodeId: string, k: number, w: number, h: number): string {
  const r = rng(hash(nodeId) + k * 7919);
  const side = Math.floor(r() * 4);
  let x = side === 0 ? r() * w : side === 1 ? w : side === 2 ? r() * w : 0;
  let y = side === 0 ? 0 : side === 1 ? r() * h : side === 2 ? h : r() * h;
  let ang = Math.atan2(h / 2 - y, w / 2 - x);
  let d = `M${x.toFixed(1)},${y.toFixed(1)}`;
  const segs = 4 + Math.floor(r() * 3);
  for (let i = 0; i < segs; i++) {
    ang += (r() - 0.5) * 1.1;
    const len = (7 + r() * 11) * Math.max(1, Math.min(w, h) / 70);
    x += Math.cos(ang) * len;
    y += Math.sin(ang) * len;
    d += ` L${x.toFixed(1)},${y.toFixed(1)}`;
  }
  if (r() > 0.4) {
    const a2 = ang + (r() > 0.5 ? 0.9 : -0.9);
    d += ` M${x.toFixed(1)},${y.toFixed(1)} l${(Math.cos(a2) * 9).toFixed(1)},${(Math.sin(a2) * 9).toFixed(1)}`;
  }
  return d;
}

export interface DomStageOptions {
  canvas: BlueprintCanvas;
  reduced: () => boolean;
}

export interface DomStage extends FxStage {
  /** Re-reads the cards (after the canvas rebuilt them) and puts the marks back. */
  refresh(): void;
  destroy(): void;
}

export function injectFxStyles(): void {
  if (typeof document === 'undefined' || document.getElementById('sdq-fx-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-fx-styles';
  style.textContent = FX_STYLES + REDUCE_MOTION_CSS;
  document.head.append(style);
}

export function createDomStage(options: DomStageOptions): DomStage {
  injectFxStyles();
  const { canvas } = options;
  const root = canvas.root;
  const world = root.querySelector<HTMLElement>('.sdq-blueprint-world')!;

  const worldLayer = div('sdq-fx-world');
  worldLayer.setAttribute('aria-hidden', 'true');
  world.append(worldLayer);
  const worldCanvas = document.createElement('canvas');
  worldCanvas.className = 'sdq-fx-canvas';
  worldCanvas.setAttribute('aria-hidden', 'true');
  const board = div('sdq-fx-board');
  const status = div('sdq-fx-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('data-testid', 'fx-status');
  const statusTag = document.createElement('b');
  const statusText = document.createElement('span');
  status.append(statusTag, statusText);
  root.append(worldCanvas, board, status);
  const screenLayer = div('sdq-fx-screen');
  screenLayer.setAttribute('aria-hidden', 'true');
  const screenCanvas = document.createElement('canvas');
  screenLayer.append(screenCanvas);
  document.body.append(screenLayer);

  const contexts = new Map<HTMLCanvasElement, CanvasRenderingContext2D | null>();
  /** Created on the first frame that has something to draw (and never where there is no 2D canvas). */
  const contextOf = (c: HTMLCanvasElement): CanvasRenderingContext2D | null => {
    if (!contexts.has(c)) {
      let ctx: CanvasRenderingContext2D | null = null;
      try {
        ctx = typeof CanvasRenderingContext2D !== 'undefined' ? c.getContext('2d') : null;
      } catch {
        ctx = null;
      }
      contexts.set(c, ctx);
    }
    return contexts.get(c) ?? null;
  };
  /** Moved off its spot to clear a card of the drawing: then Enquadrar does not reserve room for it (it follows the drawing). */
  let dodging = false;
  /** Cards grow when the horde starts and floating cards come and go: while the line is on screen it follows them. */
  let followFrame: number | null = null;
  let lastLayout = '';
  const layoutKey = (): string =>
    [...world.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]'), ...[...document.querySelectorAll<HTMLElement>('[data-canvas-occluder]')].filter((el) => el !== status), root]
      .map((el) => {
        const r = el.getBoundingClientRect();
        return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}`;
      })
      .join(';');
  const follow = (): void => {
    followFrame = null;
    if (!status.hasAttribute('data-on')) return;
    const key = layoutKey();
    if (key !== lastLayout) placeStatusLine();
    followFrame = requestAnimationFrame(follow);
  };
  const placeStatusLine = (): void => {
    status.style.removeProperty('bottom');
    status.style.removeProperty('max-width');
    status.style.removeProperty('right');
    const occluders = [...document.querySelectorAll<HTMLElement>('[data-canvas-occluder]')].filter((el) => el !== status).map((el) => el.getBoundingClientRect());
    const cards = [...world.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]')].map((el) => el.getBoundingClientRect());
    const canvas = root.getBoundingClientRect();
    const line = status.getBoundingClientRect();
    const spot = placeStatus(canvas, line, occluders);
    const place = placeStatus(canvas, line, occluders, undefined, cards);
    dodging = place?.bottom !== spot?.bottom || place?.maxWidth !== spot?.maxWidth;
    if (place?.maxWidth != null) {
      status.style.right = 'auto';
      status.style.maxWidth = `${place.maxWidth}px`;
    }
    if (place?.bottom != null) status.style.bottom = `${place.bottom}px`;
    lastLayout = layoutKey();
    if (!status.hasAttribute('data-on')) return;
    if (dodging) status.removeAttribute('data-canvas-occluder');
    else status.setAttribute('data-canvas-occluder', 'soft');
  };
  const onWindowResize = (): void => {
    if (status.hasAttribute('data-on')) placeStatusLine();
  };
  /** Enquadrar reserves the line's own spot; once the drawing moved, the line clears it again. */
  const beforeFit = (): void => {
    if (!status.hasAttribute('data-on')) return;
    status.style.removeProperty('bottom');
    status.style.removeProperty('max-width');
    status.style.removeProperty('right');
    status.setAttribute('data-canvas-occluder', 'soft');
  };
  const viewMoved = (): void => {
    if (status.hasAttribute('data-on')) placeStatusLine();
  };
  root.addEventListener(CANVAS_BEFORE_FIT_EVENT, beforeFit);
  root.addEventListener(CANVAS_VIEW_EVENT, viewMoved);
  window.addEventListener('resize', onWindowResize);
  let dpr = 1;
  let worldDirty = false;
  let screenDirty = false;
  const statusQueue = createStatusQueue(
    {
      show(text, tone) {
        statusTag.textContent = t(`vfx.tone.${tone}`);
        statusTag.hidden = statusTag.textContent === '';
        statusText.textContent = text;
        status.dataset.tone = tone;
        status.setAttribute('data-on', '');
        placeStatusLine();
        if (followFrame == null) followFrame = requestAnimationFrame(follow);
      },
      hide() {
        status.removeAttribute('data-on');
        status.removeAttribute('data-canvas-occluder');
        if (followFrame != null) cancelAnimationFrame(followFrame);
        followFrame = null;
      },
    },
    {
      now: () => performance.now(),
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      readMs: (text) => readingMs(text),
      minMs: STATUS_MIN_MS,
    },
  );

  const marks = new Map<string, Map<MarkKind, NodeMark>>();
  const boardMarks = new Map<string, BoardMark>();
  const curveCache = new Map<string, Float32Array>();
  const spriteCache = new Map<string, HTMLCanvasElement>();

  const cardOf = (id: string): HTMLElement | null => {
    for (const el of world.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]')) if (el.dataset.nodeId === id) return el;
    return null;
  };
  const boxOf = (card: HTMLElement): FxBox => ({ x: Number.parseFloat(card.style.left) || 0, y: Number.parseFloat(card.style.top) || 0, w: card.offsetWidth || 212, h: card.offsetHeight || 96 });
  const describe = (card: HTMLElement): StageNode => ({
    id: card.dataset.nodeId ?? '',
    label: card.querySelector('[data-testid="node-label"]')?.textContent?.trim() || card.dataset.nodeId || '',
    rarity: (card.dataset.rarity as FxRarity) ?? 'normal',
    school: card.dataset.category ?? 'compute',
    source: card.dataset.category === 'client',
    box: boxOf(card),
  });
  const view = (): { scale: number; panX: number; panY: number } => canvas.getView?.() ?? { scale: canvas.getZoom(), panX: 0, panY: 0 };
  const rootRect = (): DOMRect => root.getBoundingClientRect();
  const animate = (el: Element, frames: Keyframe[], opts: KeyframeAnimationOptions): Animation | null => (typeof (el as HTMLElement).animate === 'function' ? (el as HTMLElement).animate(frames, opts) : null);
  const transient = (el: Element, layer: Element, frames: Keyframe[], opts: KeyframeAnimationOptions): void => {
    layer.append(el);
    const a = animate(el, frames, opts);
    if (!a) return void el.remove();
    a.finished.then(() => el.remove(), () => el.remove());
  };
  const draw = [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }];

  const sprite = (light: boolean, r: number, g: number, b: number): HTMLCanvasElement => {
    const key = `${light ? 1 : 0}:${Math.round(r * 15)}:${Math.round(g * 15)}:${Math.round(b * 15)}`;
    let sp = spriteCache.get(key);
    if (sp) return sp;
    sp = document.createElement('canvas');
    sp.width = sp.height = 64;
    const x = sp.getContext('2d')!;
    const grad = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    const rgb = `${(r * 255) | 0},${(g * 255) | 0},${(b * 255) | 0}`;
    if (light) {
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.18, `rgba(${rgb},.9)`);
      grad.addColorStop(0.5, `rgba(${rgb},.25)`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
    } else {
      grad.addColorStop(0, `rgba(${rgb},.85)`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
    }
    x.fillStyle = grad;
    x.fillRect(0, 0, 64, 64);
    spriteCache.set(key, sp);
    return sp;
  };

  const fit = (c: HTMLCanvasElement, w: number, h: number): void => {
    const pw = Math.max(1, Math.round(w * dpr));
    const ph = Math.max(1, Math.round(h * dpr));
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
    }
  };

  const paint = (ctx: CanvasRenderingContext2D, sprites: SpriteBuffer, screen: boolean, w: number, h: number): boolean => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const v = screen ? { scale: 1, panX: 0, panY: 0 } : view();
    let drew = false;
    for (const light of [0, 1]) {
      ctx.globalCompositeOperation = light ? 'lighter' : 'source-over';
      for (let i = 0; i < sprites.count; i++) {
        const o = i * SPRITE_STRIDE;
        if (sprites.data[o + 7] !== light || (sprites.data[o + 8] === 1) !== screen) continue;
        const size = Math.max(4, sprites.data[o + 2]! * (light ? 1.6 : 1) * v.scale);
        const x = v.panX + sprites.data[o]! * v.scale;
        const y = v.panY + sprites.data[o + 1]! * v.scale;
        if (x < -size || y < -size || x > w + size || y > h + size) continue;
        ctx.globalAlpha = Math.max(0, Math.min(1, sprites.data[o + 6]!));
        ctx.drawImage(sprite(light === 1, sprites.data[o + 3]!, sprites.data[o + 4]!, sprites.data[o + 5]!), x - size / 2, y - size / 2, size, size);
        drew = true;
      }
    }
    ctx.globalAlpha = 1;
    return drew;
  };

  /* ── marks: the information itself, drawn on the card ── */
  const cracks = (id: string, n: number, box: FxBox, grow: boolean): SVGSVGElement => {
    const svg = svgEl('svg', { class: 'sdq-fx-cracks', viewBox: `0 0 ${box.w} ${box.h}`, preserveAspectRatio: 'none' });
    for (let k = 0; k < n; k++) {
      const d = crackPath(id, k, box.w, box.h);
      for (const cls of ['c-under', 'c-line']) {
        const p = svgEl('path', { d, class: cls, pathLength: 1 });
        svg.append(p);
        if (grow) animate(p, draw, { duration: 420, easing: EASE_OUT, delay: (k % 3) * 60, fill: 'backwards' });
      }
    }
    return svg;
  };

  const renderMarks = (id: string, grow: MarkKind | null): void => {
    const card = cardOf(id);
    if (!card) return;
    const set = marks.get(id);
    let host = card.querySelector<HTMLElement>(':scope > .sdq-fx-marks');
    if (!set || set.size === 0) {
      host?.remove();
      card.removeAttribute('data-fx-cursed');
      card.removeAttribute('data-fx-blessed');
      card.removeAttribute('data-fx-heat');
      card.removeAttribute('data-fx-down');
      return;
    }
    if (!host) {
      host = div('sdq-fx-marks');
      card.append(host);
    }
    const box = boxOf(card);
    const moving = !options.reduced();
    const parts: HTMLElement[] = [];
    const curse = set.get('curse');
    const boon = set.get('boon');
    const heat = set.get('heat');
    const queue = set.get('queue');
    const down = set.get('down');
    const wound = set.get('wound');
    host.toggleAttribute('data-cursed', Boolean(curse));
    card.toggleAttribute('data-fx-cursed', Boolean(curse));
    card.toggleAttribute('data-fx-blessed', Boolean(boon));
    card.toggleAttribute('data-fx-down', Boolean(down));
    if (heat?.kind === 'heat') card.dataset.fxHeat = heat.level;
    else card.removeAttribute('data-fx-heat');

    if (heat?.kind === 'heat') {
      const el = div('sdq-fx-heat');
      el.dataset.level = heat.level;
      const fill = div('sdq-fx-heat__fill');
      fill.style.setProperty('--fx-heat', String(Math.max(0, Math.min(1, (heat.pct - 55) / 50))));
      el.append(fill);
      const n = heat.level === 'saturated' ? 5 : heat.level === 'hot' ? 3 : 0;
      if (n > 0) el.append(cracks(id, n, box, moving && grow === 'heat'));
      parts.push(el);
      if (heat.flag) {
        const edge = div('sdq-fx-edge');
        edge.dataset.level = heat.level;
        const flag = div('sdq-fx-flag');
        flag.dataset.level = heat.level;
        flag.setAttribute('data-testid', 'fx-flag');
        fillFlag(flag, t(heat.level === 'warm' ? 'vfx.flag.warm' : 'vfx.flag.hot'), heat.pct);
        if (heat.reason) flag.title = heat.reason;
        parts.push(edge, flag);
      }
    }
    if (wound?.kind === 'wound') {
      const el = div('sdq-fx-heat');
      el.dataset.level = 'hot';
      el.append(cracks(id, 4, box, moving && grow === 'wound'));
      const flag = div('sdq-fx-flag sdq-fx-flag--wound');
      flag.setAttribute('data-testid', 'fx-wound');
      fillFlag(flag, t('vfx.flag.wound'), wound.pct);
      parts.push(el, flag);
    }
    if (down?.kind === 'down') {
      const el = div('sdq-fx-down');
      el.setAttribute('data-testid', 'fx-down');
      parts.push(el);
    }
    if (boon?.kind === 'boon') {
      const el = div('sdq-fx-boon');
      el.setAttribute('data-testid', 'fx-boon');
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', tReplace('vfx.mark.boon', { name: boon.name, lasts: boon.lasts }));
      const glow = div('sdq-fx-boon__glow');
      const badge = div('sdq-fx-boon__badge');
      badge.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${STAR}</svg>`;
      badge.append(document.createTextNode(boon.name));
      el.append(glow, badge);
      if (moving && grow === 'boon') animate(el, [{ opacity: 0, transform: 'scale(1.12)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE_OUT });
      parts.push(el);
    }
    if (curse?.kind === 'curse') {
      const el = div('sdq-fx-curse');
      el.setAttribute('data-testid', 'fx-curse');
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', tReplace('vfx.mark.curse', { name: curse.name, tier: roman(curse.tier) }));
      const ring = div('sdq-fx-curse__ring');
      const seal = div('sdq-fx-curse__seal');
      seal.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SKULL}</svg><b>${roman(curse.tier)}</b>`;
      const name = div('sdq-fx-curse__name');
      name.textContent = curse.name;
      el.append(ring, seal, name);
      if (moving && grow === 'curse') animate(seal, [{ transform: 'scale(2.4) rotate(-90deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: EASE_STAMP });
      parts.push(el);
    }
    if (queue?.kind === 'queue') {
      const el = div('sdq-fx-queue');
      el.setAttribute('data-testid', 'fx-queue');
      const label = document.createElement('b');
      const full = document.createElement('span');
      full.className = 'sdq-fx-queue__full';
      full.textContent = tReplace('vfx.queue', { n: queue.depth.toLocaleString() });
      const short = document.createElement('span');
      short.className = 'sdq-fx-queue__short';
      short.textContent = tReplace('vfx.queueShort', { n: queue.depth.toLocaleString() });
      label.append(full, short);
      el.append(label);
      const n = Math.min(8, Math.max(1, Math.ceil(Math.log2(queue.depth + 1) / 1.5)));
      for (let i = 0; i < n; i++) el.append(document.createElement('i'));
      parts.push(el);
    }
    host.replaceChildren(...parts);
  };

  const renderBoard = (): void => {
    const frames: HTMLElement[] = [];
    const labels = div('sdq-fx-board__labels');
    let ended: BoardMark | null = null;
    for (const mark of boardMarks.values()) {
      if (mark.kind === 'ended') {
        ended = mark;
        continue;
      }
      if (!frames.some((f) => f.dataset.kind === mark.kind)) {
        const frame = div('sdq-fx-board__frame');
        frame.dataset.kind = mark.kind;
        frames.push(frame);
      }
      const label = div('sdq-fx-board__label');
      label.dataset.kind = mark.kind;
      label.setAttribute('data-testid', `fx-board-${mark.kind}`);
      label.textContent = mark.kind === 'boon' ? tReplace('vfx.board.boon', { name: mark.name, lasts: mark.lasts }) : tReplace('vfx.board.curse', { name: mark.name, tier: roman(mark.tier) });
      labels.append(label);
    }
    board.replaceChildren(...frames, labels);
    if (ended?.kind === 'ended') root.dataset.fxEnded = ended.result;
    else root.removeAttribute('data-fx-ended');
  };

  const cardObserver =
    typeof MutationObserver === 'function'
      ? new MutationObserver((records) => {
          if (records.some((r) => [...r.addedNodes].some((n) => n instanceof HTMLElement && n.classList.contains('sdq-node')))) for (const id of marks.keys()) renderMarks(id, null);
          if (worldLayer.parentNode !== world) world.append(worldLayer);
        })
      : null;
  cardObserver?.observe(world, { childList: true });

  const anchorEl = (name: StageAnchor, id?: string): Element | null => {
    const q = (sel: string): Element | null => document.querySelector(sel);
    switch (name) {
      case 'curses':
        return (id && q(`[data-testid="rogue-chip-${id}"]`)) || q('[data-testid="rogue-strip-curses"]') || q('[data-testid="rogue-strip"]');
      case 'boons':
        return (id && q(`[data-testid="rogue-boon-chip-${id}"]`)) || q('[data-testid="rogue-strip-boons"]') || q('[data-testid="rogue-strip"]');
      case 'relics':
        return q('.sdq-rogue-strip__relics');
      case 'integrity':
        return q('[data-testid="rogue-hud-integrity"]');
      case 'spoils':
        return q('[data-testid="rogue-hud-spoils"]');
      case 'end-seal':
        return q('.sdq-rend__sigil');
      case 'goal':
        return q('.sdq-goal-toast:not([hidden])');
      case 'submit':
        return q('[data-testid="submit-button"]');
      case 'xp':
        return q('.sdq-xp__bar');
      case 'levelup':
        return q('.sdq-xp__levelup');
      case 'achievement':
        return q('.sdq-xp__ach');
      case 'victory':
        return q('.sdq-victory__card');
      case 'victory-seal':
        return q('.sdq-victory__sigil');
      case 'loot':
        return id ? q(`[data-victory-item="${id}"]`) : null;
    }
  };

  const worldRing = (at: FxPoint, radius: number, color: string, ms: number, layer: Element): void => {
    const el = div('sdq-fx-ring');
    el.style.cssText = `left:${at.x - radius}px;top:${at.y - radius}px;width:${radius * 2}px;height:${radius * 2}px;--fx-c:${color}`;
    transient(el, layer, [{ transform: 'scale(.55)', opacity: 0.9 }, { transform: 'scale(1.3)', opacity: 0 }], { duration: ms, easing: EASE_OUT });
  };

  const summonCircle = (node: StageNode, still: boolean): SVGSVGElement => {
    const r0 = Math.max(node.box.w, node.box.h * 1.4) * 0.56;
    const size = r0 * 2 + 24;
    const cx = node.box.x + node.box.w / 2;
    const cy = node.box.y + node.box.h / 2;
    const svg = svgEl('svg', { class: 'sdq-fx-summon', width: size, height: size, viewBox: `${-size / 2} ${-size / 2} ${size} ${size}` });
    svg.style.cssText = `left:${cx - size / 2}px;top:${cy - size / 2}px;--fx-c:${RARITY_CSS[node.rarity] ?? RARITY_CSS.normal}`;
    const outer = svgEl('g');
    const inner = svgEl('g');
    const rings = [
      svgEl('circle', { r: r0, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, pathLength: 1 }),
      svgEl('circle', { r: r0 * 0.86, fill: 'none', stroke: 'currentColor', 'stroke-width': 0.9, opacity: 0.5, pathLength: 1 }),
      svgEl('circle', { r: r0 * 1.06, fill: 'none', stroke: 'currentColor', 'stroke-width': 0.7, opacity: 0.35, pathLength: 1 }),
    ];
    outer.append(...rings);
    const ticks: SVGElement[] = [];
    const count = 18;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2;
      const tick = svgEl('path', { d: SEAL_RUNES[i % SEAL_RUNES.length]!, fill: 'none', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', transform: `translate(${Math.cos(a) * r0 * 0.93},${Math.sin(a) * r0 * 0.93}) rotate(${(a * 180) / Math.PI + 90}) scale(${(r0 / 118).toFixed(3)})` });
      ticks.push(tick);
    }
    ticks.push(svgEl('path', { d: 'M0,-5.2 5.2,0 0,5.2 -5.2,0Z', fill: 'currentColor', transform: `translate(0,${-r0})` }));
    outer.append(...ticks);
    const k = r0 * 0.7;
    const frame = svgEl('path', { d: schoolFrame(node.school), transform: `scale(${k})`, pathLength: 1, fill: 'none', stroke: 'currentColor', 'stroke-width': (1.6 / k).toFixed(4), 'stroke-linejoin': 'round' });
    inner.append(frame);
    svg.append(outer, inner);
    worldLayer.append(svg);
    if (still) return svg;
    for (const c of rings) animate(c, draw, { duration: 360, easing: EASE_OUT });
    animate(frame, [{ strokeDasharray: '1 1', strokeDashoffset: -1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 360, easing: EASE_OUT });
    ticks.forEach((tick, i) => animate(tick, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 100 + i * 14, fill: 'backwards' }));
    for (const [g, from] of [[outer, -40], [inner, 40]] as const) {
      g.style.transformOrigin = '0 0';
      animate(g, [{ transform: `rotate(${from}deg)` }, { transform: 'rotate(0deg)' }], { duration: 900, easing: EASE_OUT });
    }
    return svg;
  };

  const thread = (edgeId: string, ms: number, delay: number, hold: number): void => {
    const path = [...world.querySelectorAll<SVGGElement>('svg g')].find((g) => g.dataset.edgeId === edgeId)?.querySelector('path');
    const d = path?.getAttribute('d');
    if (!d) return;
    const svg = svgEl('svg', { class: 'sdq-fx-thread' });
    const p = svgEl('path', { d, pathLength: 1 });
    svg.append(p);
    worldLayer.append(svg);
    const a = animate(p, [{ strokeDasharray: '1 1', strokeDashoffset: 1, opacity: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0, opacity: 1, offset: ms / (ms + hold) }, { strokeDasharray: '1 1', strokeDashoffset: 0, opacity: 0 }], { duration: ms + hold, delay, easing: 'linear', fill: 'backwards' });
    if (!a) return void svg.remove();
    a.finished.then(() => svg.remove(), () => svg.remove());
  };

  const arcFrames = (from: FxPoint, to: FxPoint, lift: number, extra: (u: number) => string, fade = true): Keyframe[] => {
    const n = 12;
    const cx = (from.x + to.x) / 2;
    const cy = Math.min(from.y, to.y) - lift;
    return Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n;
      const v = 1 - u;
      const x = v * v * from.x + 2 * v * u * cx + u * u * to.x;
      const y = v * v * from.y + 2 * v * u * cy + u * u * to.y;
      return { transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) ${extra(u)}`, opacity: fade && i === n ? 0.2 : 1 };
    });
  };

  const sealDisc = (offer: 'curse' | 'boon', label: string, color: string | null): HTMLDivElement => {
    const el = div('sdq-fx-seal');
    el.dataset.offer = offer;
    if (color) el.style.setProperty('--fx-c', color);
    el.innerHTML = `<svg viewBox="0 0 24 24">${offer === 'curse' ? SKULL : STAR}</svg>${label ? `<b>${label}</b>` : ''}`;
    return el;
  };

  let forming: HTMLElement | null = null;

  const motion = (m: StageMotion): void => {
    switch (m.name) {
      case 'summon': {
        const card = cardOf(m.nodeId);
        if (!card) return;
        const node = describe(card);
        const circle = summonCircle(node, false);
        animate(card, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 0, transform: 'scale(.94)', offset: 0.53 }, { opacity: 1, transform: 'none' }], { duration: 640, easing: EASE_OUT });
        const socket = card.querySelector('.sdq-node__socket svg');
        if (socket) animate(socket, [{ opacity: 0.15, transform: 'scale(.7)' }, { opacity: 0.15, transform: 'scale(.7)', offset: 0.6 }, { opacity: 1, transform: 'none' }], { duration: 760, easing: EASE_OUT });
        const sock = card.querySelector<HTMLElement>('.sdq-node__socket');
        const dx = sock ? sock.offsetLeft + sock.offsetWidth / 2 - node.box.w / 2 : 0;
        const dy = sock ? sock.offsetTop + sock.offsetHeight / 2 - node.box.h / 2 : 0;
        const a = animate(circle, [{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) scale(.18)`, opacity: 0 }], { duration: 260, delay: 640, easing: EASE_IN, fill: 'forwards' });
        if (a) a.finished.then(() => circle.remove(), () => circle.remove());
        else circle.remove();
        return;
      }
      case 'materialize': {
        const card = cardOf(m.nodeId);
        if (card) animate(card, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: m.delayMs, easing: EASE_OUT, fill: 'backwards' });
        return;
      }
      case 'edge-draw':
        return thread(m.edgeId, m.ms, 0, 260);
      case 'edge-ignite':
        return thread(m.edgeId, 240, m.delayMs, 320);
      case 'port-pulse': {
        const card = cardOf(m.nodeId);
        if (!card) return;
        const b = boxOf(card);
        const at = canvas.isVertical?.() ? { x: b.x + b.w / 2, y: b.y } : { x: b.x, y: b.y + b.h / 2 };
        const el = div('sdq-fx-ring');
        el.style.cssText = `left:${at.x - 7}px;top:${at.y - 7}px;width:14px;height:14px;--fx-c:var(--g-arcane-hi);border-width:2px`;
        transient(el, worldLayer, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.8)', opacity: 0 }], { duration: 240, easing: EASE_OUT });
        return;
      }
      case 'nudge': {
        const card = cardOf(m.nodeId);
        if (card) animate(card, [{ transform: 'none' }, { transform: `translate(${m.dx}px,${m.dy}px)` }, { transform: 'none' }], { duration: 240, easing: EASE_OUT });
        return;
      }
      case 'ring':
        return worldRing(m.at, m.radius, TONE[m.tone]!, m.ms ?? 600, m.world ? worldLayer : screenLayer);
      case 'tremor': {
        const card = cardOf(m.nodeId);
        if (card) animate(card, [0, 1.5, -1.5, 1.5, -1.5, 1.5, -1.5, 1.5, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 240, easing: 'linear' });
        return;
      }
      case 'strike': {
        const card = cardOf(m.nodeId);
        if (!card) return;
        const b = boxOf(card);
        worldRing({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, b.w * 0.7, TONE.hot!, 520, worldLayer);
        animate(card, [0, 2, -2, 1, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 260, easing: 'linear' });
        return;
      }
      case 'sink': {
        const card = cardOf(m.nodeId);
        if (card) animate(card, [{ transform: 'none' }, { transform: 'translateY(3px) scale(.985)' }, { transform: 'none' }], { duration: 250, easing: EASE_OUT });
        return;
      }
      case 'shatter': {
        const card = cardOf(m.nodeId);
        if (!card) return;
        const b = boxOf(card);
        const r = rng(hash(m.nodeId));
        animate(card, [{ transform: 'none', opacity: 1 }, { transform: 'scale(.97)', opacity: 1, offset: 0.13 }, { transform: 'scale(.97)', opacity: 0.25, offset: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 900, easing: 'linear' });
        const cols = Math.ceil(Math.sqrt(m.shards * 1.6));
        const rows = Math.ceil(m.shards / cols);
        for (let i = 0; i < m.shards; i++) {
          const cw = b.w / cols;
          const ch = b.h / rows;
          const x = b.x + (i % cols) * cw;
          const y = b.y + Math.floor(i / cols) * ch;
          const el = div('sdq-fx-shard');
          const cut = [r() * 30, r() * 30, 70 + r() * 30, r() * 30, 70 + r() * 30, 70 + r() * 30, r() * 30, 70 + r() * 30];
          el.style.cssText = `left:${x}px;top:${y}px;width:${cw}px;height:${ch}px;clip-path:polygon(${cut[0]}% ${cut[1]}%,${cut[2]}% ${cut[3]}%,${cut[4]}% ${cut[5]}%,${cut[6]}% ${cut[7]}%)`;
          const ox = (x + cw / 2 - (b.x + b.w / 2)) * (0.8 + r());
          const fall = 60 + r() * 80;
          const rot = (r() - 0.5) * 80;
          transient(el, worldLayer, [{ transform: 'none', opacity: 0.95 }, { transform: `translate(${ox}px,${fall}px) rotate(${rot}deg)`, opacity: 0 }], { duration: 700, delay: 120, easing: EASE_IN, fill: 'backwards' });
        }
        return;
      }
      case 'rise': {
        const card = cardOf(m.nodeId);
        if (card) animate(card, [{ opacity: 0.4 }, { opacity: 1 }], { duration: 400, easing: EASE_OUT });
        return;
      }
      case 'card-glint': {
        const el = div('sdq-fx-glint');
        const w = 280;
        const h = 400;
        el.style.cssText = `left:${m.at.x - w / 2}px;top:${m.at.y - h / 2}px;width:${w}px;height:${h}px;--fx-c:${m.offer === 'curse' ? 'var(--g-hot)' : (RARITY_CSS[m.rarity ?? 'normal'] ?? RARITY_CSS.normal)}`;
        transient(el, screenLayer, [{ transform: 'scale(.94)', opacity: 0 }, { transform: 'scale(1)', opacity: 0.7, offset: 0.4 }, { transform: 'scale(1.06)', opacity: 0 }], { duration: 520, easing: EASE_OUT });
        return;
      }
      case 'seal-form': {
        forming?.remove();
        const el = sealDisc(m.offer, '', m.offer === 'boon' ? (RARITY_CSS[m.rarity ?? 'normal'] ?? null) : null);
        el.style.left = `${m.at.x}px`;
        el.style.top = `${m.at.y}px`;
        screenLayer.append(el);
        forming = el;
        animate(el, [{ transform: 'scale(.3) rotate(-120deg)', opacity: 0 }, { transform: 'scale(1.15) rotate(0deg)', opacity: 1, offset: 0.7 }, { transform: 'scale(1) rotate(0deg)', opacity: 1 }], { duration: Math.min(m.ms, 520), easing: EASE_OUT, fill: 'forwards' });
        setTimeout(() => {
          if (forming === el) {
            el.remove();
            forming = null;
          }
        }, m.ms + 900);
        return;
      }
      case 'seal-fly': {
        forming?.remove();
        forming = null;
        const el = sealDisc('curse', roman(m.tier), null);
        el.style.left = '0';
        el.style.top = '0';
        el.style.opacity = '1';
        transient(el, screenLayer, arcFrames(m.from, m.to, 90, (u) => `rotate(${(u * 90).toFixed(0)}deg) scale(${(1 - 0.6 * u).toFixed(2)})`), { duration: m.ms, easing: EASE_IN });
        return;
      }
      case 'orb-fly': {
        forming?.remove();
        forming = null;
        const el = div('sdq-fx-orb');
        el.style.cssText = `left:0;top:0;opacity:1;--fx-c:${RARITY_CSS[m.rarity] ?? RARITY_CSS.rare}`;
        transient(el, screenLayer, arcFrames(m.from, m.to, 80, (u) => `scale(${(1.3 - 0.5 * u).toFixed(2)})`), { duration: m.ms, easing: EASE_OUT });
        return;
      }
      case 'chip-pulse': {
        const el = anchorEl(m.anchor, m.id);
        if (el) animate(el, [{ transform: 'none' }, { transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 420, easing: EASE_OUT });
        return;
      }
      case 'vignette': {
        const r = rootRect();
        const el = div('sdq-fx-vignette');
        el.dataset.tone = m.tone;
        el.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
        transient(el, screenLayer, [{ opacity: 0 }, { opacity: 0.55, offset: 0.35 }, { opacity: 0 }], { duration: m.ms, easing: 'linear' });
        return;
      }
      case 'sweep': {
        const r = (m.anchor && anchorEl(m.anchor)?.getBoundingClientRect()) || rootRect();
        const clip = div('');
        clip.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;overflow:hidden`;
        const band = div('sdq-fx-sweep');
        band.style.position = 'absolute';
        clip.append(band);
        screenLayer.append(clip);
        const a = animate(band, [{ transform: `translateX(${-r.width * 0.4}px)`, opacity: 1 }, { transform: `translateX(${r.width * 1.05}px)`, opacity: 1 }], { duration: m.ms, easing: EASE_OUT });
        if (!a) return void clip.remove();
        a.finished.then(() => clip.remove(), () => clip.remove());
        return;
      }
      case 'float-text': {
        const el = div('sdq-fx-float');
        el.setAttribute('data-testid', 'fx-float');
        el.textContent = m.text;
        el.style.cssText = `left:${m.at.x}px;top:${m.at.y}px;color:${TONE[m.tone]}`;
        const path = m.rise ? [0, -8, -42] : [8, 14, 36];
        const x = m.rise ? 'translateX(-50%) ' : '';
        transient(el, screenLayer, [{ transform: `${x}translateY(${path[0]}px)`, opacity: 0 }, { transform: `${x}translateY(${path[1]}px)`, opacity: 1, offset: 0.2 }, { transform: `${x}translateY(${path[2]}px)`, opacity: 0 }], { duration: 1100, easing: EASE_OUT });
        return;
      }
      case 'stamp': {
        const el = anchorEl(m.anchor) as HTMLElement | null;
        if (!el) return;
        if (!el.querySelector('.sdq-fx-rays')) {
          el.style.position = 'relative';
          el.style.isolation = 'isolate';
          const rays = div('sdq-fx-rays');
          el.prepend(rays);
          animate(rays, [{ opacity: 0 }, { opacity: 0.8 }], { duration: 500, delay: 400, fill: 'backwards' });
        }
        animate(el, [{ transform: 'scale(1.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 420, easing: EASE_STAMP });
        return;
      }
      case 'seal-break': {
        const el = anchorEl(m.anchor);
        if (el) animate(el, [{ transform: 'none' }, { transform: 'rotate(-6deg) translateY(2px)', offset: 0.4 }, { transform: 'rotate(4deg) translateY(4px)' }], { duration: 900, easing: EASE_IN, fill: 'forwards' });
        return;
      }
      case 'glow': {
        const el = anchorEl(m.anchor);
        if (el) animate(el, [{ opacity: 0.45 }, { opacity: 1 }], { duration: 600, easing: EASE_OUT });
        return;
      }
    }
  };

  const fade = (f: StageFade): void => {
    if (f.name === 'summon-still') {
      const card = cardOf(f.nodeId);
      if (!card) return;
      animate(card, [{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'linear' });
      const circle = summonCircle(describe(card), true);
      const a = animate(circle, [{ opacity: 0.6 }, { opacity: 0.6, offset: 0.73 }, { opacity: 0 }], { duration: 550, easing: 'linear' });
      if (a) a.finished.then(() => circle.remove(), () => circle.remove());
      else circle.remove();
      return;
    }
    const card = cardOf(f.nodeId);
    if (!card) return;
    const b = boxOf(card);
    const el = div('sdq-fx-ring');
    const pad = 6;
    el.style.cssText = `left:${b.x - pad}px;top:${b.y - pad}px;width:${b.w + pad * 2}px;height:${b.h + pad * 2}px;border-radius:8px;--fx-c:${f.name === 'ring-still' ? TONE[f.tone] : TONE.arcane}`;
    transient(el, worldLayer, [{ opacity: 0.9 }, { opacity: 0.9, offset: 0.6 }, { opacity: 0 }], { duration: 400, easing: 'linear' });
  };

  const api: DomStage = {
    node(id) {
      const card = cardOf(id);
      return card ? describe(card) : null;
    },
    nodes: () => [...world.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]')].map(describe),
    edges() {
      const out: StageEdge[] = [];
      const byId = new Map(canvas.getGraph().edges.map((e) => [e.id, e]));
      const live = new Set<string>();
      for (const g of world.querySelectorAll<SVGGElement>('svg:not(.sdq-fx-thread):not(.sdq-fx-summon) g[data-edge-id]')) {
        const edge = byId.get(g.dataset.edgeId ?? '');
        const path = g.querySelector('path');
        const d = path?.getAttribute('d');
        if (!edge || !path || !d) continue;
        live.add(d);
        let points = curveCache.get(d);
        if (!points) {
          const steps = 24;
          points = new Float32Array((steps + 1) * 2);
          const total = typeof path.getTotalLength === 'function' ? path.getTotalLength() : 0;
          for (let i = 0; i <= steps; i++) {
            const p = total > 0 ? path.getPointAtLength((i / steps) * total) : { x: 0, y: 0 };
            points[i * 2] = p.x;
            points[i * 2 + 1] = p.y;
          }
          curveCache.set(d, points);
        }
        out.push({ id: edge.id, from: edge.from, to: edge.to, points });
      }
      if (curveCache.size > live.size + 32) for (const key of [...curveCache.keys()]) if (!live.has(key)) curveCache.delete(key);
      return out;
    },
    toScreen(p) {
      const r = rootRect();
      const v = view();
      return { x: r.left + v.panX + p.x * v.scale, y: r.top + v.panY + p.y * v.scale };
    },
    viewport() {
      const r = rootRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    },
    anchor(name, id) {
      const el = anchorEl(name, id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return null;
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    setMark(nodeId, kind, mark, grow) {
      let set = marks.get(nodeId);
      if (!mark) {
        if (!set?.has(kind)) return;
        set.delete(kind);
        if (set.size === 0) marks.delete(nodeId);
      } else {
        if (!set) marks.set(nodeId, (set = new Map()));
        set.set(kind, mark);
      }
      renderMarks(nodeId, mark && grow ? kind : null);
    },
    setBoardMark(kind, id, mark) {
      const key = `${kind}:${id}`;
      if (mark) boardMarks.set(key, mark);
      else boardMarks.delete(key);
      renderBoard();
    },
    announce(text, tone, topic) {
      statusQueue.announce(text, tone, topic);
    },
    retract(text) {
      statusQueue.retract(text);
    },
    motion,
    fade,
    setPackets(on) {
      root.classList.toggle('sdq-fx-packets', on);
    },
    render(sprites) {
      let hasWorld = false;
      let hasScreen = false;
      for (let i = 0; i < sprites.count; i++) {
        if (sprites.data[i * SPRITE_STRIDE + 8] === 1) hasScreen = true;
        else hasWorld = true;
        if (hasWorld && hasScreen) break;
      }
      const ctxWorld = hasWorld || worldDirty ? contextOf(worldCanvas) : null;
      const ctxScreen = hasScreen || screenDirty ? contextOf(screenCanvas) : null;
      if (ctxWorld) {
        const w = root.clientWidth;
        const h = root.clientHeight;
        fit(worldCanvas, w, h);
        worldDirty = paint(ctxWorld, sprites, false, w, h);
      }
      if (ctxScreen) {
        const w = window.innerWidth;
        const h = window.innerHeight;
        fit(screenCanvas, w, h);
        screenDirty = paint(ctxScreen, sprites, true, w, h);
      }
    },
    setQuality(next) {
      dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, next);
    },
    refresh() {
      for (const id of marks.keys()) renderMarks(id, null);
      renderBoard();
    },
    destroy() {
      cardObserver?.disconnect();
      if (followFrame != null) cancelAnimationFrame(followFrame);
      root.removeEventListener(CANVAS_BEFORE_FIT_EVENT, beforeFit);
      root.removeEventListener(CANVAS_VIEW_EVENT, viewMoved);
      statusQueue.destroy();
      for (const id of [...marks.keys()]) {
        marks.delete(id);
        renderMarks(id, null);
      }
      root.classList.remove('sdq-fx-packets');
      root.removeAttribute('data-fx-ended');
      worldLayer.remove();
      worldCanvas.remove();
      board.remove();
      window.removeEventListener('resize', onWindowResize);
      status.remove();
      screenLayer.remove();
    },
  };
  return api;
}

function roman(n: number): string {
  return ['I', 'II', 'III', 'IV', 'V'][Math.max(1, Math.min(5, n)) - 1]!;
}
