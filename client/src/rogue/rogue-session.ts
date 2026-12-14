import { boonActsOn, waveSoFar, type ArchitectureGraph, type CurseId, type RunLog, type RunState, type SimulationEvaluation, type WaveResult } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { publishFx } from '../vfx/fx-bus';
import { mountRogueHud, type RogueHud } from '../ui/rogue-hud';
import { mountRoguePanel, type RoguePanel } from '../ui/rogue-panel';
import { ROGUE_SCREENS, type RogueScreen, type RogueScreens } from '../ui/rogue-screens';
import { curseLabel } from '../ui/rogue-format';
import { mountRogueCodex, type RogueCodex } from '../ui/rogue-codex';
import { mountRogueWave, waveMarks, type RogueWave, type RogueWaveOptions } from '../ui/rogue-wave';
import type { RogueController, RogueResult, RogueStart } from './rogue-controller';
import type { WaveSpeed } from './rogue-storage';
import { canRunKeyShortcut } from '../ui/keyboard-guard';

export interface RogueTimer {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** Real time of a whole wave at normal speed: 80 s for 60 game seconds (AD-110). */
export const WAVE_REAL_MS = 80_000;
/** "Acelerar": six times normal, a wave in about 13 s. */
export const FAST_FACTOR = 6;
/** A burst of changes becomes one fix once the drawing is still for this long (ms, real time). */
export const EDIT_SETTLE_MS = 450;
/** …or after this long, even if the player keeps changing it. */
export const EDIT_MAX_MS = 2500;
const TICK_MS = 100;

/** The canvas the live wave paints on: its heat comes from the wave's moment instead of the plain drawing. */
export interface RogueCanvasHooks {
  setPressureSource?(source: ((graph: ArchitectureGraph) => SimulationEvaluation | null) | null): void;
  refreshPressures?(): void;
}

export interface RogueChromeOptions {
  controller: RogueController;
  /** Session bar status slot (HUD items). */
  statusSlot: HTMLElement;
  /** Where the strip and the between-waves screens go. */
  host: HTMLElement;
  getGraph(): ArchitectureGraph;
  /** Sets the canvas simulation to the wave's load (live metrics follow the round). */
  applyLoad(rps: number, readRatio: number): void;
  notify(message: string, testId: string): void;
  /** Opens the panel on the Ultimato tab. */
  openPanel(): void;
  restart(start: RogueStart): void;
  exit(): void;
  onEnded?(state: RunState, log: RunLog): void;
  screens?: Partial<RogueScreens>;
  timer?: RogueTimer;
  /** Real clock in ms (tests inject one). */
  now?(): number;
  /** Forecast debounce after a drawing change (ms). */
  forecastDelayMs?: number;
  /** Wave strip options; `realMs` sets how long a wave takes at normal speed. */
  wave?: RogueWaveOptions;
  canvas?: RogueCanvasHooks;
  /** Document for the keyboard shortcuts and the auto-pause when the tab is hidden. */
  doc?: Document;
}

export interface RogueChrome {
  hud: RogueHud;
  panel: RoguePanel;
  codex: RogueCodex;
  wave: RogueWave;
  /** The drawing changed: the forecast is recomputed after the debounce; during the wave it becomes a fix. */
  graphChanged(): void;
  /** Recomputes the forecast now (tests, locale change). */
  flush(): void;
  /** The time button: starts the wave while building, toggles the speed while it runs. */
  startWave(): RogueResult | null;
  toggleSpeed(): void;
  togglePause(): void;
  /** Advances the live wave by `ms` of real time at the current speed (tests). */
  advance(ms: number): void;
  destroy(): void;
}

/** Pato de borracha (design §13.3): while it acts, the node that gives way first in the forecast, and when. */
export function rubberDuck(state: RunState, forecast: WaveResult | null, graph: ArchitectureGraph): { nodeId: string; label: string; second: number | null; pct: number } | null {
  if (!forecast?.peakNodeId) return null;
  if (!state.boons.some((b) => b.boonId === 'rubber_duck' && boonActsOn(b, state.round))) return null;
  const nodeId = forecast.peakNodeId;
  const label = graph.nodes.find((n) => n.id === nodeId)?.label ?? nodeId;
  const give = forecast.segments.find((s) => s.hottestId === nodeId && s.hottestPct >= 100);
  return { nodeId, label, second: give ? give.t0 : null, pct: Math.round(forecast.peakPct) };
}

function rejectionText(code: string, detail: string | undefined): string {
  const named = detail && code === 'BOUND_ANCHOR_BROKEN' ? curseLabel(detail as CurseId) : (detail ?? code);
  const key = `rogue.reject.${code}`;
  const text = tReplace(key, { detail: named });
  return text === key ? tReplace('rogue.reject.generic', { detail: code }) : text;
}

interface Moment {
  hottestId: string | null;
  hottestPct: number;
  evaluation: SimulationEvaluation;
}

/** What a fix did right now: the node that was failing holds, or holds and passed the problem on, or nothing changed. */
export function fixVerdict(before: Moment | null, after: Moment | null, slo: { availability: number; p99Ms: number }): { kind: 'resolved' | 'moved'; nodeId: string; nextId: string | null } | null {
  if (!before || !after || !before.hottestId) return null;
  const failing = (m: Moment): boolean => m.hottestPct >= 100 || m.evaluation.availability < slo.availability || m.evaluation.p99LatencyMs > slo.p99Ms;
  if (!failing(before)) return null;
  if (!failing(after)) return { kind: 'resolved', nodeId: before.hottestId, nextId: null };
  if (after.hottestId && after.hottestId !== before.hottestId && after.hottestPct >= 100) {
    const old = after.evaluation.runtime[before.hottestId]?.utilization ?? 0;
    if (old < 1) return { kind: 'moved', nodeId: before.hottestId, nextId: after.hottestId };
  }
  return null;
}

function e2eRealMs(): number | null {
  if (typeof window === 'undefined' || !window.__SDQ_E2E__) return null;
  try {
    const raw = window.localStorage.getItem('sdq-e2e-wave-ms');
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** Ultimato chrome on the canvas: HUD, Ultimato tab, the time button, the live wave and the screens between waves. */
export function mountRogueChrome(options: RogueChromeOptions): RogueChrome {
  const c = options.controller;
  const timer: RogueTimer = options.timer ?? { setTimeout: (fn, ms) => window.setTimeout(fn, ms), clearTimeout: (h) => window.clearTimeout(h as number) };
  const now = options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const delay = options.forecastDelayMs ?? 300;
  const screens: RogueScreens = { ...ROGUE_SCREENS, ...options.screens };
  const doc = options.doc ?? document;
  const seconds = c.rules.wave.seconds;
  const realMs = options.wave?.realMs ?? e2eRealMs() ?? WAVE_REAL_MS;
  /* the wave clock has its own timer: the forecast debounce and the clock never share a handle */
  const loopTimer: RogueTimer = options.wave?.timer ?? { setTimeout: (fn, ms) => window.setTimeout(fn, ms), clearTimeout: (h) => window.clearTimeout(h as number) };
  /** Game seconds per real second. */
  const rate = (): number => (seconds / (realMs / 1000)) * (c.speed() === 'fast' ? FAST_FACTOR : 1);

  let forecast: WaveResult | null = null;
  let pendingHandle: unknown = null;
  let screen: RogueScreen | null = null;
  let screenFor: string | null = null;
  let paused = c.status() === 'wave';
  let tickHandle: unknown = null;
  let lastReal = now();
  let editHandle: unknown = null;
  let editStartedAt: number | null = null;
  let editSecond: number | null = null;
  let damageSoFar = 0;
  let resolvedText: string | null = null;
  let announced = new Set<string>();

  const isWave = (): boolean => c.status() === 'wave';

  const publishLive = (): void => {
    if (typeof window === 'undefined' || !window.__GAME_STATE__?.rogue) return;
    window.__GAME_STATE__.rogue.live = isWave()
      ? { clock: Math.round(c.waveClock() * 10) / 10, speed: c.speed(), paused, edits: (c.timeline()?.length ?? 1) - 1, damageSoFar, resolved: resolvedText }
      : null;
  };

  const startWave = (): RogueResult | null => {
    if (isWave()) {
      toggleSpeed();
      return null;
    }
    if (c.status() !== 'building') return null;
    const g = options.getGraph();
    if (g.nodes.length === 0) {
      options.notify(t('rogue.reject.empty'), 'rogue-wave-rejected');
      return null;
    }
    const result = c.startWave(g);
    if (!result.ok) options.notify(rejectionText(result.code, result.detail), 'rogue-wave-rejected');
    return result;
  };

  const hud = mountRogueHud(options.statusSlot, options.host, {
    rounds: c.rules.rounds,
    onStartWave: () => void startWave(),
    onPause: () => togglePause(),
    onBoon: () => options.openPanel(),
    onCurse: (id) => {
      options.openPanel();
      panel.focusCurse(id);
    },
  });
  const panel = mountRoguePanel(c.rules);
  const wave = mountRogueWave(options.host, options.wave);
  wave.setRules(c.rules);
  const codex = mountRogueCodex(c.rules);

  const paintTime = (): void => hud.setTime({ phase: isWave() ? 'wave' : c.status() === 'building' ? 'building' : 'idle', speed: c.speed(), paused });

  const render = (): void => {
    const state = c.state();
    const next = c.nextWave();
    const shown = forecast ?? c.lastRound()?.wave ?? null;
    hud.render(state, { costUsd: shown?.costUsd ?? 0, capUsd: shown?.capUsd ?? next.capUsd, rps: shown?.rps ?? next.rps });
    panel.render(state, forecast);
    paintTime();
  };

  const paintStrip = (): void => {
    if (isWave()) {
      if (!forecast) return;
      const soFar = waveSoFar(forecast, c.waveClock(), c.rules, c.state().relics.some((r) => r.relicId === 'budget_flask'));
      damageSoFar = soFar.damage;
      wave.live({ wave: forecast, t: c.waveClock(), soFar, paused, speed: c.speed() });
    } else if (c.status() === 'building') wave.preview(forecast, c.state().round);
    publishLive();
  };

  const markDuck = (): void => {
    const state = c.state();
    const duck = c.status() === 'building' ? rubberDuck(state, forecast, options.getGraph()) : null;
    for (const node of document.querySelectorAll<HTMLElement>('.sdq-node[data-duck]')) node.removeAttribute('data-duck');
    if (duck) [...document.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]')].find((n) => n.dataset.nodeId === duck.nodeId)?.setAttribute('data-duck', 'true');
    panel.setDuck(duck ? (duck.second === 0 ? tReplace('rogueDuck.markStart', { label: duck.label }) : duck.second != null ? tReplace('rogueDuck.mark', { label: duck.label, s: duck.second }) : tReplace('rogueDuck.peak', { label: duck.label, pct: duck.pct })) : null);
    if (typeof window !== 'undefined' && window.__GAME_STATE__?.rogue) window.__GAME_STATE__.rogue.duck = duck ? duck.nodeId : null;
  };

  const compute = (): void => {
    pendingHandle = null;
    const s = c.status();
    forecast = s === 'building' || s === 'wave' ? c.forecast(options.getGraph()) : null;
    panel.setPending(false);
    render();
    paintStrip();
    markDuck();
    codex.update(c.state(), options.getGraph());
  };

  const syncScreen = (): void => {
    const status = c.status();
    const want = status === 'crossroads' || status === 'blessing' || status === 'ended' ? `${status}:${c.state().round}:${c.log().commands.length}` : null;
    if (want === screenFor) return;
    screen?.destroy();
    screen = null;
    screenFor = want;
    if (!want) return;
    const ctx = { controller: c, restart: options.restart, exit: options.exit };
    screen = status === 'crossroads' ? screens.crossroads(options.host, ctx) : status === 'blessing' ? screens.blessing(options.host, ctx) : screens.end(options.host, ctx);
  };

  /* ── live wave ─────────────────────────────────────────── */

  const labelOf = (id: string | null): string => (id ? (options.getGraph().nodes.find((n) => n.id === id)?.label ?? id) : '');

  const commitEdit = (): void => {
    if (editHandle !== null) timer.clearTimeout(editHandle);
    editHandle = null;
    const at = editSecond;
    editStartedAt = null;
    editSecond = null;
    if (!isWave() || at === null) return;
    const g = options.getGraph();
    if (!c.changesWave(g)) return;
    const prev = c.timeline();
    const prevGraph = prev ? prev[prev.length - 1]!.graph : null;
    const t0 = Math.max(at, Math.floor(c.waveClock()));
    const before = prevGraph ? c.liveMoment(prevGraph, t0) : null;
    const result = c.editWave(g, at);
    if (!result.ok) {
      options.notify(result.code === 'TOO_MANY_EDITS' ? tReplace('rogue.live.tooMany', { n: c.rules.live.maxEditsPerWave }) : rejectionText(result.code, result.detail), 'rogue-wave-rejected');
      return;
    }
    const after = c.liveMoment(g, t0);
    const verdict = fixVerdict(before, after, forecast?.slo ?? c.rules.slo);
    if (verdict) {
      const label = labelOf(verdict.nodeId);
      resolvedText = verdict.kind === 'resolved' ? tReplace('rogue.live.resolved', { label }) : tReplace('rogue.live.moved', { label, next: labelOf(verdict.nextId) });
      publishFx({ kind: 'rogue.wave.fixed', nodeId: verdict.nodeId, label, nextId: verdict.nextId, nextLabel: verdict.nextId ? labelOf(verdict.nextId) : null, text: resolvedText });
      publishLive();
    }
  };

  const queueEdit = (): void => {
    if (!isWave()) return;
    if (!c.changesWave(options.getGraph())) {
      if (editHandle !== null) timer.clearTimeout(editHandle);
      editHandle = null;
      editStartedAt = null;
      editSecond = null;
      return;
    }
    const realNow = now();
    if (editStartedAt === null) {
      editStartedAt = realNow;
      editSecond = Math.min(seconds - 1, Math.floor(c.waveClock()));
    }
    if (editHandle !== null) timer.clearTimeout(editHandle);
    const wait = Math.max(0, Math.min(EDIT_SETTLE_MS, EDIT_MAX_MS - (realNow - editStartedAt)));
    editHandle = timer.setTimeout(commitEdit, wait);
  };

  const announceStrikes = (from: number, to: number): void => {
    if (!forecast) return;
    for (const m of waveMarks(forecast, c.rules)) {
      const key = `${m.kind}:${m.from}`;
      if (announced.has(key) || m.from > to || m.from < from) continue;
      announced.add(key);
      if (m.kind === 'strike') {
        const seg = forecast.segments.find((s) => s.t0 === m.from);
        const targets = c.state().curses.filter((cu) => seg?.active.includes(cu.curseId) && cu.targetNodeId).map((cu) => cu.targetNodeId!);
        publishFx({ kind: 'rogue.wave.strike', round: forecast.round, name: m.label, targets });
      } else publishFx({ kind: 'rogue.wave.peak', round: forecast.round, text: m.label });
    }
  };

  const stopLoop = (): void => {
    if (tickHandle !== null) loopTimer.clearTimeout(tickHandle);
    tickHandle = null;
  };

  const step = (ms: number): void => {
    if (!isWave()) return;
    if (!paused) {
      const before = c.waveClock();
      const next = Math.min(seconds, before + ms * rate() / 1000);
      c.setWaveClock(next);
      if (Math.floor(next) !== Math.floor(before)) {
        announceStrikes(Math.floor(before) + (before === 0 ? 0 : 1), Math.floor(next));
        options.canvas?.refreshPressures?.();
      }
      if (next >= seconds) {
        if (editHandle !== null) commitEdit();
        const done = c.finishWave();
        if (!done.ok) options.notify(rejectionText(done.code, done.detail), 'rogue-wave-rejected');
        return;
      }
    }
    paintStrip();
  };

  const tick = (): void => {
    tickHandle = null;
    const realNow = now();
    const ms = Math.min(1000, Math.max(0, realNow - lastReal));
    lastReal = realNow;
    step(ms);
    if (isWave()) tickHandle = loopTimer.setTimeout(tick, TICK_MS);
  };

  const startLoop = (): void => {
    stopLoop();
    lastReal = now();
    tickHandle = loopTimer.setTimeout(tick, TICK_MS);
  };

  const pressureSource = (graph: ArchitectureGraph): SimulationEvaluation | null => c.liveMoment(graph, Math.floor(c.waveClock()))?.evaluation ?? null;

  const enterWave = (resumed: boolean): void => {
    announced = new Set();
    resolvedText = null;
    damageSoFar = 0;
    paused = resumed;
    options.canvas?.setPressureSource?.(pressureSource);
    options.canvas?.refreshPressures?.();
    if (!resumed) announceStrikes(0, 0);
    /* a reload mid-wave brings back the drawing on screen; if it differs from the one in effect, it becomes a fix */
    else if (c.changesWave(options.getGraph())) queueEdit();
    startLoop();
    paintTime();
  };

  const leaveWave = (): void => {
    stopLoop();
    if (editHandle !== null) timer.clearTimeout(editHandle);
    editHandle = null;
    editStartedAt = null;
    editSecond = null;
    paused = false;
    options.canvas?.setPressureSource?.(null);
    options.canvas?.refreshPressures?.();
  };

  function toggleSpeed(): void {
    if (!isWave()) return;
    const next: WaveSpeed = c.speed() === 'fast' ? 'normal' : 'fast';
    c.setSpeed(next);
    paintTime();
    paintStrip();
  }

  function togglePause(): void {
    if (!isWave()) return;
    paused = !paused;
    lastReal = now();
    paintTime();
    paintStrip();
  }

  const unsubscribe = c.subscribe((change) => {
    if (change.cause === 'seal') {
      compute();
      enterWave(false);
      if (c.state().round === 1) options.notify(t('rogue.live.hint'), 'rogue-live-hint');
    }
    if (change.cause === 'finish') {
      leaveWave();
      const record = change.state.rounds[change.state.rounds.length - 1];
      if (record) {
        wave.play(record, change.state, () => undefined);
      }
    }
    if (change.state.status === 'building') {
      options.applyLoad(c.nextWave().rps, c.rules.load.readRatio);
    }
    if (change.cause !== 'seal') compute();
    syncScreen();
    publishLive();
  });
  const unsubscribeEnd = c.onEnded((state, log) => options.onEnded?.(state, log));

  const onKey = (ev: KeyboardEvent): void => {
    if (!canRunKeyShortcut(ev, doc)) return;
    const key = ev.key.toLowerCase();
    if (key === 'v' && (isWave() || c.status() === 'building')) {
      ev.preventDefault();
      void startWave();
    } else if (key === 'p' && isWave()) {
      ev.preventDefault();
      togglePause();
    }
  };
  const onVisibility = (): void => {
    if (doc.visibilityState === 'hidden' && isWave() && !paused) {
      paused = true;
      paintTime();
      paintStrip();
    }
  };
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('visibilitychange', onVisibility);
  wave.root.addEventListener('sdq:rogue-wave-linger-end', () => paintStrip());

  compute();
  syncScreen();
  if (isWave()) {
    enterWave(true);
    options.notify(tReplace('rogue.live.resumed', { t: `${Math.floor(c.waveClock())}` }), 'rogue-live-resumed');
  }
  publishLive();

  return {
    hud,
    panel,
    codex,
    wave,
    graphChanged() {
      if (pendingHandle !== null) timer.clearTimeout(pendingHandle);
      const s = c.status();
      if (s !== 'building' && s !== 'wave') return;
      if (s === 'wave') queueEdit();
      panel.setPending(true);
      pendingHandle = timer.setTimeout(compute, s === 'wave' ? Math.min(delay, 150) : delay);
    },
    flush() {
      if (pendingHandle !== null) timer.clearTimeout(pendingHandle);
      if (editHandle !== null) commitEdit();
      compute();
    },
    startWave,
    toggleSpeed,
    togglePause,
    advance(ms) {
      let left = ms;
      while (left > 0 && isWave()) {
        const chunk = Math.min(TICK_MS, left);
        step(chunk);
        left -= chunk;
      }
    },
    destroy() {
      if (pendingHandle !== null) timer.clearTimeout(pendingHandle);
      stopLoop();
      if (editHandle !== null) timer.clearTimeout(editHandle);
      options.canvas?.setPressureSource?.(null);
      doc.removeEventListener('keydown', onKey);
      doc.removeEventListener('visibilitychange', onVisibility);
      unsubscribe();
      unsubscribeEnd();
      for (const node of document.querySelectorAll<HTMLElement>('.sdq-node[data-duck]')) node.removeAttribute('data-duck');
      screen?.destroy();
      wave.destroy();
      codex.destroy();
      hud.destroy();
      panel.destroy();
    },
  };
}
