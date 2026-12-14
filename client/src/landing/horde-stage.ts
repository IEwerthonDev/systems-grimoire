import { copy, type CopyKey, type LandingLocale } from './copy';
import { clearOfText } from './stage-fit';
import { rpsToSlider, sliderToRps, STAGE_EDGES, STAGE_MAX_RPS, STAGE_MIN_RPS, type StageState } from './stage-graph';

type StageEngine = typeof import('./stage-engine');

/**
 * O palco do hero: o grafo do tutorial com os números do motor real (`evaluateStage`) e a horda
 * (requisições subindo até o nó Web). Um único requestAnimationFrame, pausado fora da tela,
 * com a aba oculta e com `prefers-reduced-motion`.
 *
 * O motor chega por import dinâmico (AD-160): o palco fica invisível (`data-stage` sem `ready`) até
 * a primeira conta, então ninguém vê nó sem número; o slider mexido antes disso vale quando ele chega.
 */
export interface HordeStage {
  /** Resolve quando o motor chegou e o palco mostra os números dele. */
  readonly ready: Promise<void>;
  setLocale(locale: LandingLocale): void;
  setRps(rps: number): void;
  /** `null` até o motor chegar. */
  getState(): StageState | null;
  relayout(): void;
  destroy(): void;
}

type Pos = Record<string, [number, number]> & { w: [number, number] };

const WIDE: Pos = { w: [930, 560], web: [0, 236], lb: [252, 236], app: [504, 236], redis: [754, 40], db: [754, 236], mq: [754, 432] };
const TALL: Pos = { w: [372, 450], web: [126, 0], lb: [126, 104], app: [126, 214], redis: [0, 366], db: [126, 366], mq: [252, 366] };
const SVG_NS = 'http://www.w3.org/2000/svg';
const CRACKABLE = ['app', 'db', 'lb'] as const;
const REASON: Partial<Record<string, CopyKey>> = { app: 'reason.app', lb: 'reason.lb', db: 'reason.db', mq: 'reason.mq', redis: 'reason.redis' };

type Pt = { x: number; y: number };
type Box = { x: number; y: number; w: number; h: number };

function bez(p: Pt[], t: number): Pt {
  const u = 1 - t;
  return {
    x: u * u * u * p[0]!.x + 3 * u * u * t * p[1]!.x + 3 * u * t * t * p[2]!.x + t * t * t * p[3]!.x,
    y: u * u * u * p[0]!.y + 3 * u * u * t * p[1]!.y + 3 * u * t * t * p[2]!.y + t * t * t * p[3]!.y,
  };
}

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, cls: string): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  el.setAttribute('class', cls);
  return el;
}

export interface HordeStageOptions {
  locale: LandingLocale;
  /** Tests and reduced motion: no animation frames at all. */
  still?: boolean;
}

export function mountHordeStage(root: HTMLElement, options: HordeStageOptions): HordeStage {
  const field = root.querySelector<HTMLElement>('.lp-field')!;
  const world = root.querySelector<HTMLElement>('.lp-world')!;
  const edgesSvg = root.querySelector<SVGSVGElement>('.lp-edges')!;
  const horde = root.querySelector<SVGSVGElement>('.lp-horde')!;
  const slider = root.querySelector<HTMLInputElement>('#lp-traffic')!;
  const out = root.querySelector<HTMLOutputElement>('#lp-rps')!;
  const msg = root.querySelector<HTMLElement>('#lp-msg')!;
  const hero = root.querySelector<HTMLElement>('.lp-hero') ?? field;
  const nodeEl = (id: string): HTMLElement => world.querySelector<HTMLElement>(`[data-id="${id}"]`)!;

  let locale = options.locale;
  const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const isStill = (): boolean => options.still === true || motionQuery?.matches === true;

  let engine: StageEngine | null = null;
  let state: StageState | null = null;
  let destroyed = false;
  const evaluate = (rps: number): void => {
    if (engine) state = engine.evaluateStage(rps);
  };
  let tall = false;
  let geom = { s: 1, tx: 0, ty: 0 };
  let edges: Array<{ to: string; p: Pt[]; path: SVGPathElement; label: SVGTextElement; packets: Array<{ c: SVGCircleElement; t: number }> }> = [];
  let grunts: Array<{ c: SVGCircleElement; t: number; lane: number; sp: number; r: number }> = [];
  let sheds: Array<{ c: SVGCircleElement; t: number; dx: number; sp: number; r: number }> = [];
  let crackGroup: SVGGElement | null = null;

  const nf = (): Intl.NumberFormat => new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 1 });
  const box = (id: string): Box => {
    const el = nodeEl(id);
    return { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
  };
  const toField = (p: Pt): Pt => ({ x: geom.tx + p.x * geom.s, y: geom.ty + p.y * geom.s });
  const load = (): number => Math.min(1, Math.log((state?.rps ?? sliderToRps(Number(slider.value))) / STAGE_MIN_RPS) / Math.log(STAGE_MAX_RPS / STAGE_MIN_RPS));
  const nodeName = (id: string): string =>
    id === 'mq' ? copy(locale, 'stage.queue') : id === 'lb' ? 'Load Balancer' : id === 'app' ? 'App Server' : id === 'db' ? copy(locale, 'stage.db') : id === 'redis' ? 'Cache' : 'Web';

  function layout(): void {
    const W = field.clientWidth;
    const H = field.clientHeight;
    tall = W > 0 && W < 600;
    const P = tall ? TALL : WIDE;
    world.dataset.compact = String(tall);
    world.style.width = `${P.w[0]}px`;
    world.style.height = `${P.w[1]}px`;
    for (const id of ['web', 'lb', 'app', 'redis', 'db', 'mq']) {
      const el = nodeEl(id);
      el.style.left = `${P[id]![0]}px`;
      el.style.top = `${P[id]![1]}px`;
    }
    const web = box('web');
    const lb = box('lb');
    const webEl = nodeEl('web');
    if (tall) webEl.style.left = `${lb.x + (lb.w - web.w) / 2}px`;
    else webEl.style.top = `${lb.y + (lb.h - web.h) / 2}px`;
    let s: number;
    let tx: number;
    let ty: number;
    if (tall) {
      s = Math.min((W - 32) / P.w[0], (H - 72) / P.w[1]);
      tx = (W - P.w[0] * s) / 2;
      ty = 56 + (H - 56 - P.w[1] * s) / 2;
    } else if (getComputedStyle(field).position !== 'absolute') {
      s = Math.min((W - 48) / P.w[0], (H - 48) / P.w[1]);
      tx = (W - P.w[0] * s) / 2;
      ty = (H - P.w[1] * s) / 2 + 12;
    } else if (H < 500) {
      const ctl = root.querySelector<HTMLElement>('.lp-ctl')?.offsetHeight ?? 0;
      s = Math.min((W * 0.46) / P.w[0], (H - ctl - 24) / P.w[1]);
      tx = W - P.w[0] * s - 16;
      ty = Math.max(8, (H - ctl - P.w[1] * s) / 2);
    } else {
      s = Math.min(1, (W * 0.53) / P.w[0], (H - 230) / P.w[1]);
      tx = W - P.w[0] * s - Math.max(48, (W - 1320) / 2);
      ty = Math.max(64, H * 0.5 - 280 * s);
    }
    if (!tall && getComputedStyle(field).position === 'absolute') {
      const f = field.getBoundingClientRect();
      const range = document.createRange();
      const text = [...root.querySelectorAll<HTMLElement>('.lp-hero__text > *')].map((el) => {
        range.selectNodeContents(el);
        const r = range.getBoundingClientRect();
        return { x: r.left - f.left, y: r.top - f.top, w: r.width, h: r.height };
      });
      ({ s, tx, ty } = clearOfText({ s, tx, ty }, [P.w[0], P.w[1]], ['web', 'lb', 'app', 'redis', 'db', 'mq'].map(box), text));
    }
    geom = { s: Math.max(0.1, s), tx, ty };
    world.style.transform = `translate(${tx}px, ${ty}px) scale(${geom.s})`;
    drawEdges();
    seedHorde();
    render();
  }

  function drawEdges(): void {
    edgesSvg.replaceChildren();
    crackGroup = svg('g', 'lp-cracks');
    edgesSvg.append(crackGroup);
    edges = STAGE_EDGES.map((e) => {
      const A = box(e.from);
      const B = box(e.to);
      let p: Pt[];
      if (tall) {
        const a = { x: A.x + A.w / 2, y: A.y + A.h + 2 };
        const b = { x: B.x + B.w / 2, y: B.y - 2 };
        const dy = Math.abs(b.y - a.y) * 0.5;
        p = [a, { x: a.x, y: a.y + dy }, { x: b.x, y: b.y - dy }, b];
      } else {
        const a = { x: A.x + A.w + 6, y: A.y + A.h / 2 };
        const b = { x: B.x - 6, y: B.y + B.h / 2 };
        const dx = Math.abs(b.x - a.x) * 0.45;
        p = [a, { x: a.x + dx, y: a.y }, { x: b.x - dx, y: b.y }, b];
      }
      const path = svg('path', 'lp-edge');
      path.setAttribute('d', `M ${p[0]!.x} ${p[0]!.y} C ${p[1]!.x} ${p[1]!.y}, ${p[2]!.x} ${p[2]!.y}, ${p[3]!.x} ${p[3]!.y}`);
      if (isStill()) path.setAttribute('stroke-dasharray', '2 6');
      edgesSvg.append(path);
      const m = bez(p, 0.5);
      const a = p[0]!;
      const b = p[3]!;
      const off = tall ? { x: -14, y: 4 } : Math.abs(b.y - a.y) < 4 ? { x: 0, y: -12 } : { x: -24, y: b.y < a.y ? -2 : 12 };
      const label = svg('text', 'lp-edge-rps');
      label.setAttribute('text-anchor', tall ? 'end' : 'middle');
      label.setAttribute('x', String(m.x + off.x));
      label.setAttribute('y', String(m.y + off.y));
      if (tall && (e.to === 'redis' || e.to === 'mq')) label.style.display = 'none';
      edgesSvg.append(label);
      const packets = Array.from({ length: 6 }, (_, k) => {
        const c = svg('circle', 'lp-packet');
        c.setAttribute('r', '2.6');
        edgesSvg.append(c);
        return { c, t: k / 6 };
      });
      return { to: e.to, p, path, label, packets };
    });
  }

  function seedHorde(): void {
    horde.replaceChildren();
    const R = seeded(7);
    grunts = Array.from({ length: tall ? 90 : 320 }, () => {
      const c = svg('circle', 'lp-grunt');
      horde.append(c);
      return { c, t: R(), lane: (R() - 0.5) * 2, sp: 0.05 + R() * 0.05, r: 0.9 + R() * 1.8 };
    });
    sheds = Array.from({ length: tall ? 10 : 26 }, () => {
      const c = svg('circle', 'lp-shed');
      horde.append(c);
      return { c, t: R(), dx: (R() - 0.3) * 70, sp: 0.25 + R() * 0.35, r: 1.2 + R() * 1.4 };
    });
  }

  function drawCracks(): void {
    if (!crackGroup || !state) return;
    crackGroup.replaceChildren();
    for (const id of CRACKABLE) {
      const n = state.nodes[id];
      if (!n || n.level !== 'hot' || n.utilPct < 105) continue;
      const A = box(id);
      const R = seeded(id.length * 13);
      const cx = A.x + A.w / 2;
      const cy = A.y + A.h / 2;
      const count = id === 'app' ? 7 : 4;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + R() * 0.6;
        let x = cx + Math.cos(ang) * A.w * 0.48;
        let y = cy + Math.sin(ang) * A.h * 0.56;
        let d = `M ${x.toFixed(1)} ${y.toFixed(1)}`;
        const len = (tall ? 18 : 34) + R() * (tall ? 20 : 46);
        for (let k = 0; k < 4; k++) {
          x += (Math.cos(ang + (R() - 0.5) * 1.1) * len) / 4;
          y += (Math.sin(ang + (R() - 0.5) * 1.1) * len) / 4;
          d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
        }
        const p = svg('path', 'lp-crack');
        p.setAttribute('d', d);
        crackGroup.append(p);
      }
    }
  }

  function render(): void {
    const cur = state;
    if (!cur) return;
    const f = nf();
    const rpsText = `${f.format(cur.rps)} RPS`;
    out.textContent = rpsText;
    slider.setAttribute('aria-valuetext', rpsText);
    for (const id of ['lb', 'app', 'redis', 'db', 'mq']) {
      const s = cur.nodes[id]!;
      const el = nodeEl(id);
      el.dataset.state = s.level;
      el.dataset.over = String(s.utilPct > 100);
      const meter = el.querySelector<HTMLElement>('.lp-meter');
      meter?.style.setProperty('--v', `${Math.min(100, Math.max(3, s.utilPct))}%`);
      meter?.style.setProperty('--c', s.level === 'hot' ? 'var(--g-hot)' : s.level === 'warn' ? 'var(--g-warn)' : 'var(--g-ok)');
      const num = el.querySelector<HTMLElement>('.lp-node__num');
      if (num) num.textContent = `${f.format(s.utilPct)}% · ${f.format(s.latencyMs)} ms`;
      const flag = el.querySelector<HTMLElement>('.lp-node__flag');
      if (flag) flag.hidden = s.level !== 'hot';
    }
    edges.forEach((e, i) => {
      e.label.textContent = `${f.format(cur.edgeRps[STAGE_EDGES[i]!.id] ?? 0)}/s`;
      e.path.dataset.hot = String(cur.nodes[e.to]?.level === 'hot');
    });
    msg.replaceChildren();
    const b = cur.bottleneck;
    if (b) {
      msg.dataset.ok = 'false';
      const key = REASON[b.id];
      const reason = key ? copy(locale, key, { u: f.format(cur.nodes[b.id]!.utilPct) }) : '';
      const strong = document.createElement('b');
      strong.textContent = copy(locale, 'stage.bottleneck', { node: nodeName(b.id) });
      const others = cur.hot.filter((id) => id !== b.id).map(nodeName);
      const tail = others.length ? copy(locale, 'stage.also', { nodes: others.join(', ') }) : copy(locale, 'stage.drag');
      msg.append(strong, document.createTextNode(`: ${reason}. ${tail}`));
    } else {
      msg.dataset.ok = 'true';
      const strong = document.createElement('b');
      strong.textContent = copy(locale, 'stage.ok');
      msg.append(strong, document.createTextNode(` ${copy(locale, 'stage.drag')}`));
    }
    drawCracks();
    paint(0);
  }

  let last = 0;
  function paint(dt: number): void {
    if (!grunts.length) return;
    const still = isStill();
    const L = load();
    const W = field.clientWidth;
    const H = field.clientHeight;
    const web = box('web');
    const inP = toField(tall ? { x: web.x + web.w / 2, y: web.y } : { x: web.x - 6, y: web.y + web.h / 2 });
    grunts.forEach((g, i) => {
      if (!still) g.t = (g.t + dt * g.sp * (0.5 + L)) % 1;
      const visible = i / grunts.length < 0.25 + L * 0.75;
      const t = g.t;
      let x: number;
      let y: number;
      if (tall) {
        x = inP.x + g.lane * (1 - t * t) * W * 0.48;
        y = inP.y - (1 - t) * 52;
      } else {
        const x0 = W * (0.51 + g.lane * 0.11);
        const y0 = H + 10;
        const cx = x0 + (inP.x - x0) * 0.15;
        const cy = inP.y + 60;
        const u = 1 - t;
        x = u * u * x0 + 2 * u * t * cx + t * t * inP.x;
        y = u * u * y0 + 2 * u * t * cy + t * t * inP.y;
      }
      g.c.setAttribute('cx', x.toFixed(1));
      g.c.setAttribute('cy', y.toFixed(1));
      g.c.setAttribute('r', String(g.r));
      g.c.setAttribute('opacity', visible ? (Math.min(1, t * 3) * (0.35 + 0.65 * t)).toFixed(2) : '0');
    });
    const hotApp = state?.nodes.app?.level === 'hot';
    const app = box('app');
    const appC = toField({ x: app.x + app.w / 2, y: app.y + app.h });
    for (const s of sheds) {
      if (!still) s.t = (s.t + dt * s.sp) % 1;
      s.c.setAttribute('cx', (appC.x + s.dx * s.t * geom.s * 1.4).toFixed(1));
      s.c.setAttribute('cy', (appC.y + 6 + s.t * s.t * 120 * geom.s * (tall ? 0.5 : 1)).toFixed(1));
      s.c.setAttribute('r', String(s.r));
      s.c.setAttribute('opacity', hotApp ? (1 - s.t).toFixed(2) : '0');
    }
    for (const e of edges) {
      e.packets.forEach((p, i) => {
        if (!still) p.t = (p.t + dt * (0.35 + L * 0.5)) % 1;
        const q = bez(e.p, p.t);
        p.c.setAttribute('cx', q.x.toFixed(1));
        p.c.setAttribute('cy', q.y.toFixed(1));
        p.c.setAttribute('opacity', still ? '0' : i < 2 + L * 4 ? '1' : '0');
      });
    }
  }

  let raf = 0;
  let onScreen = true;
  const tick = (ts: number): void => {
    raf = 0;
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
    last = ts;
    paint(dt);
    schedule();
  };
  function schedule(): void {
    const running = !isStill() && onScreen && document.visibilityState !== 'hidden' && root.isConnected && root.offsetParent !== null;
    if (running && !raf && typeof requestAnimationFrame === 'function') {
      raf = requestAnimationFrame(tick);
    } else if (!running && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    }
    if (!running) last = 0;
  }

  let pending = 0;
  const onInput = (): void => {
    if (pending) return;
    const run = (): void => {
      pending = 0;
      evaluate(sliderToRps(Number(slider.value)));
      render();
    };
    if (typeof requestAnimationFrame === 'function') pending = requestAnimationFrame(run);
    else run();
  };
  slider.addEventListener('input', onInput);

  const io =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
          onScreen = entries.some((e) => e.isIntersecting);
          schedule();
        })
      : null;
  io?.observe(hero);
  const onVisibility = (): void => schedule();
  document.addEventListener('visibilitychange', onVisibility);
  let resizeQueued = 0;
  const onResize = (): void => {
    if (resizeQueued) return;
    const run = (): void => {
      resizeQueued = 0;
      layout();
      schedule();
    };
    if (typeof requestAnimationFrame === 'function') resizeQueued = requestAnimationFrame(run);
    else run();
  };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
  ro?.observe(field);
  window.addEventListener('resize', onResize);
  const onMotion = (): void => {
    drawEdges();
    render();
    schedule();
  };
  motionQuery?.addEventListener?.('change', onMotion);

  layout();
  schedule();

  const ready = import('./stage-engine').then((m) => {
    if (destroyed) return;
    engine = m;
    evaluate(sliderToRps(Number(slider.value)));
    render();
    root.dataset.stage = 'ready';
  });

  return {
    ready,
    setLocale(next) {
      locale = next;
      render();
    },
    setRps(rps) {
      slider.value = String(rpsToSlider(rps));
      if (!engine) return;
      evaluate(rps);
      render();
    },
    getState: () => state,
    relayout() {
      layout();
      schedule();
    },
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      if (pending) cancelAnimationFrame(pending);
      slider.removeEventListener('input', onInput);
      io?.disconnect();
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      motionQuery?.removeEventListener?.('change', onMotion);
    },
  };
}
