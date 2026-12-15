import {
  getComponentMeta,
  getMission,
  healthTone,
  showcaseFrame,
  showcaseTimeline,
  surgeMultiplier,
  SHOWCASE_LOOP_SECONDS,
  type HealthTone,
  type ShowcaseFrame,
  type ShowcaseSource,
} from '@sdq/shared';
import type { Locale } from '../i18n/locale';
import { t } from '../i18n/t';
import { CATEGORY_RARITY } from '../theme/tokens';
import { runeIcon } from '../theme/runes';
import { fxQualityChoice, isReducedMotion, MOTION_CHANGE_EVENT } from '../vfx/motion';
import { ARENA_CARD, ARENA_CARD_COMPACT, layoutArena, type ArenaCardSize, type ArenaFlow, type ArenaLayout } from './arena-layout';
import { injectArenaStyles } from './horde-arena-styles';

export type ArenaState = 'loading' | 'live' | 'still' | 'paused';

export interface ArenaView {
  state: ArenaState;
  origin: ShowcaseSource['origin'];
  missionId: string;
  rps: number;
  wounded: string[];
}

export interface HordeArenaOptions {
  source: ShowcaseSource;
  locale: () => Locale;
  storage?: Storage;
  /** Tests: no animation frames, the peak shown at once. */
  still?: boolean;
  /** When to run the engine for the loop; defaults to after the first paint, when the browser is idle. */
  defer?: (run: () => void) => void;
}

export interface HordeArena {
  /** The scene (decorative, `aria-hidden`). */
  scene: HTMLElement;
  /** Visible one-line readout of what the horde is doing. */
  caption: HTMLElement;
  /** Screen-reader summary of the peak. */
  summary: HTMLElement;
  setSource(source: ShowcaseSource): void;
  refreshLocale(): void;
  view(): ArenaView;
  destroy(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const TIMELINE_STEPS = 16;
const DAMAGE_EVERY_S = 1.4;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, cls: string): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  el.setAttribute('class', cls);
  return el;
}

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function defaultDefer(run: () => void): void {
  const idle = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const later = (): void => {
    if (idle) idle(run, { timeout: 600 });
    else setTimeout(run, 120);
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(later, 0));
  else setTimeout(run, 0);
}

interface Card {
  id: string;
  el: HTMLElement;
  hpFill: HTMLElement | null;
  source: boolean;
  hp: number;
  tone: HealthTone;
}

interface Grunt {
  c: SVGCircleElement;
  t: number;
  lane: number;
  sp: number;
  target: number;
}

const NAME_PX = 13;
const NAME_MAX_PX = 15;
/** A card name never reads smaller than this on screen, whatever the scene's zoom. */
const NAME_MIN_SCREEN_PX = 11.5;

type Point = { x: number; y: number };

/** An edge inside one band, leaving the card on the side the band runs to. */
function laneEdge(a: Point, b: Point, wide: boolean, C: ArenaCardSize, dir: 1 | -1): number[] {
  if (!wide) {
    const ax = a.x + C.w / 2;
    const ay = dir === 1 ? a.y + C.h : a.y;
    const bx = b.x + C.w / 2;
    const by = dir === 1 ? b.y : b.y + C.h;
    const back = dir === 1 ? by <= ay : by >= ay;
    const k = (back ? 60 : Math.abs(by - ay) * 0.5) * dir;
    return [ax, ay, ax, ay + k, bx, by - k, bx, by];
  }
  const ax = dir === 1 ? a.x + C.w : a.x;
  const ay = a.y + C.h / 2;
  const bx = dir === 1 ? b.x : b.x + C.w;
  const by = b.y + C.h / 2;
  const back = dir === 1 ? bx <= ax : bx >= ax;
  const k = (back ? 60 : Math.abs(bx - ax) * 0.5) * dir;
  return [ax, ay, ax + k, ay, bx - k, by, bx, by];
}

/** From one band to the next one: straight across the gap between them. */
function bandTurn(a: Point, b: Point, wide: boolean, C: ArenaCardSize): number[] {
  if (wide) {
    const ax = a.x + C.w / 2;
    const ay = a.y + C.h;
    const bx = b.x + C.w / 2;
    const by = b.y;
    const k = Math.max(20, (by - ay) * 0.5);
    return [ax, ay, ax, ay + k, bx, by - k, bx, by];
  }
  const ax = a.x + C.w;
  const ay = a.y + C.h / 2;
  const bx = b.x;
  const by = b.y + C.h / 2;
  const k = Math.max(20, (bx - ax) * 0.5);
  return [ax, ay, ax + k, ay, bx - k, by, bx, by];
}

/**
 * The quest board's arena (AD-120): the horde marching on a drawing, with the real engine's verdict on each piece
 * (health bar, heat, floating damage). The engine runs once per loop step, off the first paint; one
 * requestAnimationFrame moves the horde and stops off screen, with the tab hidden, and with reduced motion or effects off.
 */
export function mountHordeArena(options: HordeArenaOptions): HordeArena {
  injectArenaStyles();
  let source = options.source;
  const defer = options.defer ?? defaultDefer;
  const tl = (key: string): string => t(key, options.locale(), options.storage);
  const nf = (n: number): string => new Intl.NumberFormat(options.locale() === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 0 }).format(Math.round(n));

  const scene = document.createElement('div');
  scene.className = 'sdq-arena__scene';
  scene.setAttribute('aria-hidden', 'true');
  scene.setAttribute('data-testid', 'library-arena-scene');
  const horde = svg('svg', 'sdq-arena__horde');
  const world = document.createElement('div');
  world.className = 'sdq-arena__world';
  const edgesSvg = svg('svg', 'sdq-arena__edges');
  world.append(edgesSvg);
  const fx = document.createElement('div');
  fx.className = 'sdq-arena__fx';
  scene.append(horde, world, fx);

  const caption = document.createElement('p');
  caption.className = 'sdq-arena__caption';
  caption.setAttribute('data-testid', 'library-arena-caption');
  const summary = document.createElement('p');
  summary.className = 'sr-only';
  summary.setAttribute('data-testid', 'library-arena-summary');

  let cards = new Map<string, Card>();
  let layout: ArenaLayout | null = null;
  let geom = { s: 1, tx: 0, ty: 0 };
  let edges: Array<{ from: string; to: string; path: SVGPathElement; p: number[]; packets: Array<{ c: SVGCircleElement; t: number }> }> = [];
  let grunts: Grunt[] = [];
  let timeline: ShowcaseFrame[] | null = null;
  let peak: ShowcaseFrame | null = null;
  let shown: ShowcaseFrame | null = null;
  let clock = SHOWCASE_LOOP_SECONDS * 0.3;
  let lastDamage = 0;
  let keyIndex = -1;
  let state: ArenaState = 'loading';
  let token = 0;
  let attached = false;
  let destroyed = false;

  const isStill = (): boolean => options.still === true || isReducedMotion(options.storage) || fxQualityChoice(options.storage) === 'off';
  const coarse = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  function publish(): void {
    scene.dataset.state = state;
    scene.dataset.origin = source.origin;
    scene.dataset.mission = source.missionId;
    const w = typeof window !== 'undefined' ? (window as { __GAME_STATE__?: { arena?: ArenaView | null } }).__GAME_STATE__ : undefined;
    if (w) w.arena = view();
  }

  function view(): ArenaView {
    return {
      state,
      origin: source.origin,
      missionId: source.missionId,
      rps: Math.round(shown?.rps ?? 0),
      wounded: shown?.wounded.map((w) => w.id) ?? [],
    };
  }

  function buildCards(): void {
    world.querySelectorAll('.sdq-arena__card').forEach((el) => el.remove());
    cards = new Map();
    for (const n of source.graph.nodes) {
      const sourceNode = getComponentMeta(n.type).category === 'client';
      const el = document.createElement('div');
      el.className = 'sdq-arena__card';
      el.dataset.node = n.id;
      el.dataset.rarity = CATEGORY_RARITY[getComponentMeta(n.type).category];
      el.dataset.tone = 'ok';
      el.dataset.source = String(sourceNode);
      el.setAttribute('data-testid', `library-arena-node-${n.id}`);
      const rune = document.createElement('span');
      rune.className = 'sdq-arena__rune';
      rune.append(runeIcon(n.type, 'sdq-arena__rune-icon'));
      const name = document.createElement('span');
      name.className = 'sdq-arena__name';
      name.textContent = n.label;
      el.append(rune, name);
      let hpFill: HTMLElement | null = null;
      if (!sourceNode) {
        const hp = document.createElement('span');
        hp.className = 'sdq-arena__hp';
        hpFill = document.createElement('i');
        hp.append(hpFill);
        el.append(hp);
      }
      world.append(el);
      cards.set(n.id, { id: n.id, el, hpFill, source: sourceNode, hp: 1, tone: 'ok' });
    }
  }

  function relayout(): void {
    const W = scene.clientWidth;
    const H = scene.clientHeight;
    if (W <= 0 || H <= 0) return;
    attached = true;
    const nodes = [...cards.values()].map((c) => ({ id: c.id, source: c.source }));
    const pad = 12;
    const frame = (flow: ArenaFlow) => {
      const entry = flow === 'wide' ? Math.max(48, Math.min(200, W * 0.22)) : Math.max(36, Math.min(64, H * 0.16));
      const availW = W - pad * 2 - (flow === 'wide' ? entry : 0);
      const availH = H - pad * 2 - (flow === 'tall' ? entry : 0);
      const fit = (l: ArenaLayout): number => Math.max(0.3, Math.min(1.15, availW / l.width, availH / l.height));
      let best = layoutArena(nodes, source.graph.edges, flow, ARENA_CARD);
      for (let bands = 2; bands <= 3 && fit(best) < NAME_MIN_SCREEN_PX / NAME_MAX_PX; bands++) {
        const snake = layoutArena(nodes, source.graph.edges, flow, ARENA_CARD, Math.ceil(best.columns / bands));
        if (snake.columns > bands && fit(snake) > fit(best) * 1.1) best = snake;
      }
      if (fit(best) < 0.8) {
        const compact = layoutArena(nodes, source.graph.edges, flow, ARENA_CARD_COMPACT, Math.ceil(best.columns / (Math.max(...Object.values(best.lanes).map((l) => l.band)) + 1)));
        if (fit(compact) > fit(best)) best = compact;
      }
      return { flow, entry, availW, availH, layout: best, s: fit(best) };
    };
    const wideFrame = frame('wide');
    const tallFrame = frame('tall');
    const chosen = tallFrame.s > wideFrame.s * 1.25 ? tallFrame : wideFrame;
    const { flow, entry, availW, availH } = chosen;
    layout = chosen.layout;
    const s = chosen.s;
    world.dataset.compact = String(layout.card.w < ARENA_CARD.w);
    world.style.setProperty('--arena-name', `${Math.min(NAME_MAX_PX, Math.max(NAME_PX, NAME_MIN_SCREEN_PX / s)).toFixed(1)}px`);
    world.style.width = `${layout.width}px`;
    world.style.height = `${layout.height}px`;
    for (const c of cards.values()) {
      const p = layout.cards[c.id]!;
      c.el.style.left = `${p.x}px`;
      c.el.style.top = `${p.y}px`;
      c.el.style.width = `${layout.card.w}px`;
      c.el.style.height = `${layout.card.h}px`;
    }
    const tx = (flow === 'wide' ? pad + entry : pad) + (availW - layout.width * s) / 2;
    const ty = (flow === 'tall' ? pad + entry : pad) + (availH - layout.height * s) / 2;
    geom = { s, tx, ty };
    world.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    world.dataset.flow = flow;
    horde.setAttribute('viewBox', `0 0 ${W} ${H}`);
    drawEdges();
    seedHorde();
    paint(0);
  }

  function drawEdges(): void {
    edgesSvg.replaceChildren();
    if (!layout) return;
    edgesSvg.setAttribute('width', String(layout.width));
    edgesSvg.setAttribute('height', String(layout.height));
    const wide = layout.flow === 'wide';
    const C = layout.card;
    edges = source.graph.edges.flatMap((e) => {
      const a = layout!.cards[e.from];
      const b = layout!.cards[e.to];
      if (!a || !b) return [];
      const la = layout!.lanes[e.from]!;
      const lb = layout!.lanes[e.to]!;
      const p = lb.band > la.band ? bandTurn(a, b, wide, C) : laneEdge(a, b, wide, C, la.band === lb.band ? la.dir : 1);
      const path = svg('path', 'sdq-arena__edge');
      path.setAttribute('d', `M ${p[0]} ${p[1]} C ${p[2]} ${p[3]}, ${p[4]} ${p[5]}, ${p[6]} ${p[7]}`);
      edgesSvg.append(path);
      const packets = Array.from({ length: 3 }, (_, i) => {
        const c = svg('circle', 'sdq-arena__packet');
        c.setAttribute('r', '3');
        edgesSvg.append(c);
        return { c, t: i / 3 };
      });
      return [{ from: e.from, to: e.to, path, p, packets }];
    });
  }

  function entryPoints(): Array<{ x: number; y: number }> {
    if (!layout) return [];
    const wide = layout.flow === 'wide';
    const C = layout.card;
    return [...cards.values()]
      .filter((c) => c.source)
      .map((c) => {
        const p = layout!.cards[c.id]!;
        const x = wide ? p.x - 6 : p.x + C.w / 2;
        const y = wide ? p.y + C.h / 2 : p.y - 6;
        return { x: geom.tx + x * geom.s, y: geom.ty + y * geom.s };
      });
  }

  function seedHorde(): void {
    horde.replaceChildren();
    const R = seeded(source.missionId.length * 31 + source.graph.nodes.length);
    const targets = Math.max(1, entryPoints().length);
    const count = coarse() || scene.clientWidth < 600 ? 34 : 72;
    grunts = Array.from({ length: count }, () => {
      const c = svg('circle', 'sdq-arena__grunt');
      c.setAttribute('r', (1.6 + R() * 2).toFixed(1));
      horde.append(c);
      return { c, t: R(), lane: R() * 2 - 1, sp: 0.1 + R() * 0.09, target: Math.floor(R() * targets) };
    });
  }

  function frameAt(second: number): ShowcaseFrame | null {
    if (!timeline) return peak;
    const step = SHOWCASE_LOOP_SECONDS / timeline.length;
    const i = Math.floor(second / step) % timeline.length;
    return timeline[i]!;
  }

  function hpAt(second: number, id: string): number {
    if (!timeline) return peak?.nodes.find((n) => n.id === id)?.hp ?? 1;
    const step = SHOWCASE_LOOP_SECONDS / timeline.length;
    const i = Math.floor(second / step) % timeline.length;
    const j = (i + 1) % timeline.length;
    const f = (second - i * step) / step;
    const a = timeline[i]!.nodes.find((n) => n.id === id)?.hp ?? 1;
    const b = timeline[j]!.nodes.find((n) => n.id === id)?.hp ?? 1;
    return a + (b - a) * f;
  }

  function applyFrame(frame: ShowcaseFrame | null, second: number): void {
    for (const c of cards.values()) {
      if (c.source || !c.hpFill) continue;
      const hp = frame ? hpAt(second, c.id) : 1;
      if (Math.abs(hp - c.hp) > 0.004 || c.hpFill.style.width === '') {
        c.hp = hp;
        c.hpFill.style.width = `${Math.round(hp * 100)}%`;
        c.el.dataset.hp = String(Math.round(hp * 100));
      }
      const tone = healthTone(hp);
      if (tone !== c.tone) {
        c.tone = tone;
        c.el.dataset.tone = tone;
      }
    }
    for (const e of edges) e.path.dataset.hot = String(cards.get(e.to)?.tone === 'hot');
  }

  function renderCaption(): void {
    const kind = getMission(source.missionId)?.kind[options.locale()] ?? source.missionId;
    const frame = shown;
    caption.replaceChildren();
    const origin = document.createElement('b');
    origin.textContent = tl(`home.arena.origin.${source.origin}`);
    const k = document.createElement('span');
    k.className = 'sdq-library__kind';
    k.textContent = kind;
    const head = document.createElement('span');
    head.className = 'sdq-arena__line';
    head.append(origin, document.createTextNode(' · '), k);
    const live = document.createElement('span');
    live.className = 'sdq-arena__line';
    live.setAttribute('data-testid', 'library-arena-caption-live');
    live.textContent = '\u00a0';
    caption.append(head, live);
    if (frame) {
      const rps = document.createElement('span');
      rps.className = 'sdq-arena__rps';
      rps.textContent = tl('home.arena.rps').replace('{rps}', nf(frame.rps));
      const worst = frame.wounded[0];
      const status = document.createElement('span');
      status.className = 'sdq-arena__status';
      status.dataset.tone = worst ? 'hot' : 'ok';
      status.textContent = worst ? tl('home.arena.giving').replace('{node}', labelOf(worst.id)) : tl('home.arena.holding');
      live.replaceChildren(rps, document.createTextNode(' · '), status);
    }
    const p = peak ?? (timeline ? timeline.reduce((a, b) => (b.multiplier > a.multiplier ? b : a)) : null);
    if (p) {
      const worst = p.wounded[0];
      summary.textContent = tl('home.arena.summary')
        .replace('{origin}', tl(`home.arena.origin.${source.origin}`))
        .replace('{kind}', kind)
        .replace('{rps}', nf(p.rps))
        .replace('{status}', worst ? tl('home.arena.giving').replace('{node}', labelOf(worst.id)) : tl('home.arena.holding'));
    } else {
      summary.textContent = tl('home.arena.label');
    }
  }

  const labelOf = (id: string): string => source.graph.nodes.find((n) => n.id === id)?.label ?? id;

  function floatDamage(frame: ShowcaseFrame): void {
    if (!layout || typeof fx.animate !== 'function') return;
    for (const w of frame.wounded) {
      const p = layout.cards[w.id];
      if (!p) continue;
      const el = document.createElement('span');
      el.className = 'sdq-arena__float';
      el.textContent = tl('vfx.damage').replace('{n}', nf(w.lostRps));
      el.style.left = `${geom.tx + (p.x + layout.card.w / 2) * geom.s}px`;
      el.style.top = `${geom.ty + p.y * geom.s}px`;
      fx.append(el);
      const anim = el.animate(
        [
          { transform: 'translate(-50%, 0)', opacity: 0 },
          { transform: 'translate(-50%, -8px)', opacity: 1, offset: 0.2 },
          { transform: 'translate(-50%, -38px)', opacity: 0 },
        ],
        { duration: 1100, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
      anim.onfinish = () => el.remove();
    }
  }

  function paint(dt: number): void {
    const still = state !== 'live';
    if (!still) clock = (clock + dt) % SHOWCASE_LOOP_SECONDS;
    const second = still ? SHOWCASE_LOOP_SECONDS / 2 : clock;
    const frame = still ? (peak ?? frameAt(second)) : frameAt(second);
    applyFrame(frame, second);
    const index = timeline && !still ? Math.floor(second / (SHOWCASE_LOOP_SECONDS / timeline.length)) : -2;
    if (frame && (index !== keyIndex || shown !== frame)) {
      keyIndex = index;
      shown = frame;
      renderCaption();
      publish();
    }
    const intensity = frame ? Math.min(1, frame.multiplier / 1.9) : surgeMultiplier(second) / 1.9;
    const W = scene.clientWidth;
    const H = scene.clientHeight;
    const targets = entryPoints();
    const wide = layout?.flow !== 'tall';
    grunts.forEach((g, i) => {
      if (!still) g.t = (g.t + dt * g.sp * (0.6 + intensity)) % 1;
      const target = targets[g.target % Math.max(1, targets.length)] ?? { x: W / 2, y: H / 2 };
      const visible = i / grunts.length < 0.2 + intensity * 0.8;
      const t = g.t;
      const x0 = wide ? -8 : target.x + g.lane * W * 0.5;
      const y0 = wide ? target.y + g.lane * H * 0.5 : -8;
      const ease = t * t;
      const x = x0 + (target.x - x0) * (wide ? t : ease) + (wide ? 0 : Math.sin(t * 18 + g.lane * 9) * 2.5 * (1 - t));
      const sway = Math.sin(t * 18 + g.lane * 9) * 2.5 * (1 - t);
      const y = y0 + (target.y - y0) * (wide ? ease : t) + (wide ? sway : 0);
      g.c.setAttribute('cx', x.toFixed(1));
      g.c.setAttribute('cy', y.toFixed(1));
      g.c.setAttribute('opacity', visible ? (Math.min(1, t * 4) * (0.35 + 0.65 * t)).toFixed(2) : '0');
      g.c.dataset.surge = String(intensity > 0.75);
    });
    for (const e of edges) {
      const rps = frame?.edges.find((x) => x.from === e.from && x.to === e.to)?.rps ?? 0;
      const speed = rps > 0 ? 0.25 + Math.min(0.6, Math.log10(1 + rps) / 8) : 0;
      e.packets.forEach((pk) => {
        if (!still) pk.t = (pk.t + dt * speed) % 1;
        const u = 1 - pk.t;
        const p = e.p;
        const x = u * u * u * p[0]! + 3 * u * u * pk.t * p[2]! + 3 * u * pk.t * pk.t * p[4]! + pk.t * pk.t * pk.t * p[6]!;
        const y = u * u * u * p[1]! + 3 * u * u * pk.t * p[3]! + 3 * u * pk.t * pk.t * p[5]! + pk.t * pk.t * pk.t * p[7]!;
        pk.c.setAttribute('cx', x.toFixed(1));
        pk.c.setAttribute('cy', y.toFixed(1));
        pk.c.setAttribute('opacity', still || rps <= 0 ? '0' : '1');
      });
    }
    if (!still && frame && frame.wounded.length && clock - lastDamage >= DAMAGE_EVERY_S) {
      lastDamage = clock;
      floatDamage(frame);
    } else if (clock < lastDamage) {
      lastDamage = clock;
    }
  }

  let raf = 0;
  let last = 0;
  let onScreen = true;
  const tick = (ts: number): void => {
    raf = 0;
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
    last = ts;
    paint(dt);
    schedule();
  };

  function schedule(): void {
    if (destroyed) return;
    if (attached && !scene.isConnected) {
      api.destroy();
      return;
    }
    const ready = timeline !== null || peak !== null;
    const still = isStill();
    const running = ready && !still && onScreen && document.visibilityState !== 'hidden' && scene.isConnected;
    const next: ArenaState = !ready ? 'loading' : still ? 'still' : running ? 'live' : 'paused';
    if (next !== state) {
      state = next;
      if (state !== 'live') fx.replaceChildren();
      paint(0);
      publish();
    }
    if (running && !raf && typeof requestAnimationFrame === 'function') {
      raf = requestAnimationFrame(tick);
    } else if (!running && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    if (!running) last = 0;
  }

  function compute(): void {
    const mine = ++token;
    const run = (): void => {
      if (mine !== token) return;
      if (isStill()) {
        const second = SHOWCASE_LOOP_SECONDS / 2;
        peak = showcaseFrame(source, surgeMultiplier(second), second);
        timeline = null;
      } else {
        timeline = showcaseTimeline(source, TIMELINE_STEPS);
        peak = timeline.reduce((a, b) => (b.multiplier > a.multiplier ? b : a));
      }
      keyIndex = -1;
      shown = null;
      relayout();
      schedule();
      paint(0);
    };
    if (options.still) run();
    else defer(run);
  }

  function reset(): void {
    timeline = null;
    peak = null;
    shown = null;
    state = 'loading';
    buildCards();
    renderCaption();
    publish();
    compute();
  }

  const io =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
          onScreen = entries.some((e) => e.isIntersecting);
          schedule();
        })
      : null;
  io?.observe(scene);
  const onVisibility = (): void => schedule();
  document.addEventListener('visibilitychange', onVisibility);
  let resizeQueued = 0;
  const onResize = (): void => {
    if (resizeQueued) return;
    const run = (): void => {
      resizeQueued = 0;
      relayout();
      schedule();
    };
    if (typeof requestAnimationFrame === 'function') resizeQueued = requestAnimationFrame(run);
    else run();
  };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
  ro?.observe(scene);
  const onMotion = (): void => {
    const wasStill = timeline === null;
    if (wasStill !== isStill()) compute();
    else schedule();
  };
  window.addEventListener(MOTION_CHANGE_EVENT, onMotion);
  const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  motionQuery?.addEventListener?.('change', onMotion);

  const api: HordeArena = {
    scene,
    caption,
    summary,
    setSource(next) {
      if (next.missionId === source.missionId && next.origin === source.origin && next.graph === source.graph) return;
      source = next;
      reset();
      relayout();
    },
    refreshLocale() {
      renderCaption();
    },
    view,
    destroy() {
      destroyed = true;
      token++;
      if (raf) cancelAnimationFrame(raf);
      if (resizeQueued) cancelAnimationFrame(resizeQueued);
      io?.disconnect();
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(MOTION_CHANGE_EVENT, onMotion);
      motionQuery?.removeEventListener?.('change', onMotion);
    },
  };
  reset();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => relayout());
  return api;
}
