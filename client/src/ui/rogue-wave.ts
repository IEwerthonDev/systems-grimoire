import { readingMs } from './reading-time';
import type { RoundRecord, RunState, Ruleset, WaveResult, WaveSegment, WaveSoFar } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { motionChoice } from '../vfx/motion';
import { uiIcon } from '../theme/runes';
import { MQ } from './breakpoints';
import { strikeIcon } from './rogue-glyphs';
import { curseLabel, fmtDec, fmtInt } from './rogue-format';

export type WaveSegmentState = 'ok' | 'warn' | 'hot';

/** Segment colour of the wave strip, with the word next to it (never colour alone). */
export function segmentState(seg: WaveSegment, slo: { availability: number; p99Ms: number }): WaveSegmentState {
  if (seg.availability < slo.availability || seg.p99 > slo.p99Ms) return 'hot';
  if (seg.hottestPct >= 85) return 'warn';
  return 'ok';
}

/** Game seconds as m:ss. */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** What the timeline marks ahead of time: the load peaks of the profile and the second each curse strike lands. */
export interface WaveMark {
  kind: 'peak' | 'strike';
  from: number;
  to: number;
  label: string;
}

export function waveMarks(wave: WaveResult, rules: Ruleset): WaveMark[] {
  const marks: WaveMark[] = rules.wave.profile.filter((p) => p.peak).map((p) => ({ kind: 'peak', from: p.from, to: p.to, label: tReplace('rogueWave.peak', { pct: Math.round((p.mul - 1) * 100) }) }));
  const seen = new Set<string>();
  for (const seg of wave.segments) {
    for (const id of seg.active) {
      if (seen.has(id)) continue;
      const span = wave.segments.filter((s) => s.active.includes(id));
      const isStrike = span.length > 0 && (span[0]!.t0 > 0 || span[span.length - 1]!.t1 < rules.wave.seconds);
      if (!isStrike) continue;
      seen.add(id);
      marks.push({ kind: 'strike', from: span[0]!.t0, to: span[span.length - 1]!.t1, label: curseLabel(id) });
    }
  }
  return marks.sort((a, b) => a.from - b.from);
}

export interface RogueWaveOptions {
  /** Movimento reduzido: the playhead jumps a second at a time instead of gliding. */
  reducedMotion?: () => boolean;
  /** How long the result stays before the strip goes back to the next wave's preview (ms); 0 keeps it. */
  lingerMs?: number;
  timer?: { setTimeout(fn: () => void, ms: number): unknown; clearTimeout(handle: unknown): void };
  /** Real milliseconds a whole wave takes at normal speed (tests and e2e shorten it). */
  realMs?: number;
}

export interface RogueWaveLive {
  wave: WaveResult;
  t: number;
  soFar: WaveSoFar;
  paused: boolean;
  speed: 'normal' | 'fast';
}

export interface RogueWave {
  root: HTMLElement;
  /** Ruleset of the run: where the profile's peaks are. */
  setRules(rules: Ruleset): void;
  /** Before the wave: the coming wave's timeline with its peaks and strikes, from the forecast. */
  preview(forecast: WaveResult | null, round: number): void;
  /** During the wave: what already happened, the playhead and the damage so far; the rest is the forecast with the drawing as it is now. */
  live(view: RogueWaveLive): void;
  /** The wave ended: the result, at once. `done` runs right away. */
  play(record: RoundRecord, state: RunState, done: () => void): void;
  /** Kept for callers of the old strip: the result is always on screen at once now. */
  skip(): void;
  playing(): boolean;
  hide(): void;
  destroy(): void;
}

function defaultReduced(): boolean {
  const choice = motionChoice();
  if (choice !== null) return choice;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function injectStyles(): void {
  if (document.getElementById('sdq-rogue-wave-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-rogue-wave-styles';
  style.textContent = `
    .sdq-rwave {
      position: fixed; top: calc(var(--cv-top) + var(--cv-hud, 0px)); left: var(--cv-left); right: var(--cv-right);
      min-height: var(--cv-incident, 44px); z-index: 14; display: flex; align-items: center; gap: 12px; padding: 4px 8px 4px 12px;
      background: var(--g-crypt); border-bottom: 1px solid var(--g-line-rune); color: var(--g-bone); font: 500 14px var(--g-font-body); box-sizing: border-box;
    }
    .sdq-rwave[hidden] { display: none; }
    .sdq-rwave__label { flex: none; font-weight: 700; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .sdq-rwave__track { position: relative; flex: 1 1 auto; min-width: 120px; height: 22px; border-radius: 3px; background: var(--g-stone-hi); overflow: visible; }
    .sdq-rwave__segs { position: absolute; inset: 0; border-radius: 3px; overflow: hidden; }
    .sdq-rwave__seg { position: absolute; top: 0; bottom: 0; display: grid; place-items: center; border-right: 1px solid var(--g-crypt); background: color-mix(in srgb, var(--g-ok) 45%, var(--g-stone)); color: var(--g-ink); }
    .sdq-rwave__seg[data-state="warn"] { background: color-mix(in srgb, var(--g-warn) 70%, var(--g-stone)); }
    .sdq-rwave__seg[data-state="hot"] { background: var(--g-hot); box-shadow: inset 0 -4px 0 var(--g-hot-night); }
    .sdq-rwave__seg[data-future] { opacity: 0.35; }
    .sdq-rwave__seg svg { width: 14px; height: 14px; }
    .sdq-rwave__mark { position: absolute; top: -3px; bottom: -3px; pointer-events: none; }
    .sdq-rwave__mark[data-kind="peak"] { border-top: 3px solid var(--g-parchment); border-bottom: 3px solid var(--g-parchment); box-sizing: border-box; }
    .sdq-rwave__mark[data-kind="strike"] { width: 0; border-left: 2px dashed var(--g-hot); }
    .sdq-rwave__mark[data-kind="strike"] svg { position: absolute; top: -12px; left: -8px; width: 14px; height: 14px; color: var(--g-hot); background: var(--g-crypt); border-radius: 50%; }
    .sdq-rwave__head { position: absolute; top: -4px; bottom: -4px; left: 0; width: 3px; margin-left: -1px; background: var(--g-parchment); box-shadow: 0 0 0 1px var(--g-crypt); transition: left 120ms linear; }
    .sdq-rwave__head[hidden] { display: none; }
    .sdq-rwave[data-reduced] .sdq-rwave__head { transition: none; }
    .sdq-rwave__result { flex: none; display: inline-flex; align-items: center; gap: 6px; font-weight: 700; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .sdq-rwave__result svg { width: 18px; height: 18px; }
    .sdq-rwave__result[data-outcome="clean"] { color: var(--g-ok); }
    .sdq-rwave__result[data-outcome="wounded"], .sdq-rwave__result[data-hurt] { color: var(--g-hot); }
    .sdq-rwave__btn { flex: none; min-height: 36px; min-width: 36px; display: inline-grid; place-items: center; padding: 0 10px; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); background: none; color: var(--g-bone); font: 700 14px var(--g-font-body); cursor: pointer; }
    .sdq-rwave__btn[hidden] { display: none; }
    .sdq-rwave__btn:hover { background: var(--g-stone); }
    .sdq-rwave__btn:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
    .sdq-rwave__btn svg { width: 18px; height: 18px; }
    .sdq-rwave__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    @media ${MQ.touch} {
      .sdq-rwave { gap: 8px; padding: 4px 6px 4px 10px; flex-wrap: wrap; row-gap: 4px; }
      .sdq-rwave__label { font-size: 13px; }
      .sdq-rwave__track { order: 5; flex-basis: 100%; height: 14px; margin-top: 6px; }
      .sdq-rwave__result { margin-left: auto; font-size: 13px; }
      .sdq-rwave__btn { min-height: 44px; min-width: 44px; }
    }
  `;
  document.head.append(style);
}

/**
 * Wave strip (AD-110): before the wave, the coming timeline with its marked peaks and strikes; during it, the
 * playhead over what already happened and the forecast of the rest; after it, the result.
 */
export function mountRogueWave(host: HTMLElement, options: RogueWaveOptions = {}): RogueWave {
  injectStyles();
  const reduced = options.reducedMotion ?? defaultReduced;
  const timer = options.timer ?? { setTimeout: (fn: () => void, ms: number) => window.setTimeout(fn, ms), clearTimeout: (h: unknown) => window.clearTimeout(h as number) };

  const root = document.createElement('div');
  root.className = 'sdq-rwave';
  root.setAttribute('role', 'region');
  root.setAttribute('data-testid', 'rogue-wave');
  root.hidden = true;
  const label = document.createElement('span');
  label.className = 'sdq-rwave__label';
  label.setAttribute('data-testid', 'rogue-wave-clock');
  const track = document.createElement('div');
  track.className = 'sdq-rwave__track';
  track.setAttribute('role', 'img');
  track.setAttribute('data-testid', 'rogue-wave-track');
  const segsBox = document.createElement('div');
  segsBox.className = 'sdq-rwave__segs';
  const marksBox = document.createElement('div');
  const head = document.createElement('span');
  head.className = 'sdq-rwave__head';
  head.setAttribute('data-testid', 'rogue-wave-head');
  track.append(segsBox, marksBox, head);
  const list = document.createElement('ul');
  list.className = 'sdq-rwave__sr';
  list.setAttribute('data-testid', 'rogue-wave-segments');
  const result = document.createElement('span');
  result.className = 'sdq-rwave__result';
  result.setAttribute('data-testid', 'rogue-wave-outcome');
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'sdq-rwave__btn';
  action.setAttribute('data-testid', 'rogue-wave-close');
  action.hidden = true;
  root.append(label, track, list, result, action);
  host.append(root);
  const html = document.documentElement;
  const heightWatch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => html.style.setProperty('--rogue-wave-h', `${root.offsetHeight}px`)) : null;
  heightWatch?.observe(root);

  let lingerHandle: unknown = null;
  let drawnFor: WaveResult | null = null;
  const total = (w: WaveResult): number => Math.max(1, w.segments[w.segments.length - 1]?.t1 ?? 60);

  const drawSegments = (w: WaveResult, revealedUntil: number | null): void => {
    const span = total(w);
    const segs: HTMLElement[] = [];
    const items: HTMLElement[] = [];
    for (const seg of w.segments) {
      const st = segmentState(seg, w.slo);
      const el = document.createElement('span');
      el.className = 'sdq-rwave__seg';
      el.dataset.state = st;
      if (revealedUntil !== null && seg.t0 >= revealedUntil) el.dataset.future = '';
      el.style.left = `${(seg.t0 / span) * 100}%`;
      el.style.width = `${((seg.t1 - seg.t0) / span) * 100}%`;
      if (st === 'hot' && revealedUntil !== null && seg.t0 < revealedUntil) el.append(uiIcon('flame'));
      const what = seg.active.length > 0 ? seg.active.map((id) => curseLabel(id)).join(', ') : t('rogueWave.base');
      const text = `${tReplace('rogueWave.segment', { t0: fmtInt(seg.t0), t1: fmtInt(seg.t1), what, avail: fmtDec(seg.availability, 2), p99: fmtInt(seg.p99) })} · ${t(`rogueWave.state.${st}`)}`;
      el.title = text;
      segs.push(el);
      const li = document.createElement('li');
      li.textContent = text;
      items.push(li);
    }
    segsBox.replaceChildren(...segs);
    list.replaceChildren(...items);
  };

  const drawMarks = (w: WaveResult, rules: Ruleset | null): WaveMark[] => {
    if (!rules) {
      marksBox.replaceChildren();
      return [];
    }
    const span = total(w);
    const marks = waveMarks(w, rules);
    marksBox.replaceChildren(
      ...marks.map((m) => {
        const el = document.createElement('span');
        el.className = 'sdq-rwave__mark';
        el.dataset.kind = m.kind;
        el.setAttribute('data-testid', `rogue-wave-mark-${m.kind}`);
        el.style.left = `${(m.from / span) * 100}%`;
        if (m.kind === 'peak') el.style.width = `${((m.to - m.from) / span) * 100}%`;
        else el.append(strikeIcon());
        el.title = `${clockText(m.from)} · ${m.label}`;
        return el;
      }),
    );
    return marks;
  };

  let rulesRef: Ruleset | null = null;

  const marksText = (marks: WaveMark[]): string =>
    marks.length === 0 ? t('rogueWave.noMarks') : marks.map((m) => `${clockText(m.from)} ${m.label}`).join(' · ');

  const api: RogueWave = {
    root,
    setRules(rules) {
      rulesRef = rules;
    },
    preview(forecast, round) {
      if (lingerHandle !== null) return;
      delete root.dataset.phase;
      action.hidden = true;
      result.removeAttribute('data-outcome');
      result.removeAttribute('data-hurt');
      result.removeAttribute('role');
      if (!forecast) {
        root.hidden = true;
        return;
      }
      root.hidden = false;
      root.dataset.phase = 'preview';
      root.setAttribute('aria-label', tReplace('rogueWave.region', { n: round }));
      label.textContent = tReplace('rogueWave.label', { n: round, rps: fmtInt(forecast.rps) });
      head.hidden = true;
      drawSegments(forecast, 0);
      const marks = drawMarks(forecast, rulesRef);
      track.setAttribute('aria-label', `${tReplace('rogueWave.timeline', { n: round })}: ${marksText(marks)}`);
      result.textContent = marks.length > 0 ? tReplace('rogueWave.ahead', { n: marks.length }) : '';
      result.title = marksText(marks);
      drawnFor = null;
    },
    live(view) {
      if (lingerHandle !== null) {
        timer.clearTimeout(lingerHandle);
        lingerHandle = null;
      }
      const w = view.wave;
      root.hidden = false;
      root.dataset.phase = 'play';
      root.toggleAttribute('data-reduced', reduced());
      root.dataset.speed = view.speed;
      root.toggleAttribute('data-paused', view.paused);
      action.hidden = true;
      root.setAttribute('aria-label', tReplace('rogueWave.region', { n: w.round }));
      const shown = reduced() ? Math.floor(view.t) : view.t;
      label.textContent = `${clockText(shown)} / ${clockText(total(w))}${view.paused ? ` · ${t('rogueWave.paused')}` : ''}`;
      head.hidden = false;
      head.style.left = `${Math.min(100, (shown / total(w)) * 100)}%`;
      const second = Math.floor(view.t);
      if (drawnFor !== w || root.dataset.second !== String(second)) {
        drawSegments(w, view.t);
        const marks = drawMarks(w, rulesRef);
        track.setAttribute('aria-label', `${tReplace('rogueWave.timeline', { n: w.round })}: ${marksText(marks)}`);
        drawnFor = w;
        root.dataset.second = String(second);
      }
      result.removeAttribute('data-outcome');
      result.toggleAttribute('data-hurt', view.soFar.damage > 0);
      result.replaceChildren(document.createTextNode(view.soFar.damage > 0 ? tReplace('rogueWave.soFar', { damage: view.soFar.damage }) : t('rogueWave.holding')));
      result.title = tReplace('rogueWave.soFarTitle', { budget: fmtDec(view.soFar.budgetUsedPct, 0), p99: fmtInt(view.soFar.p99BreachS), cost: fmtInt(view.soFar.costUsd), cap: fmtInt(w.capUsd) });
    },
    play(record, state, done) {
      void state;
      const w = record.wave;
      root.hidden = false;
      root.dataset.phase = 'done';
      head.hidden = true;
      label.textContent = tReplace('rogueWave.label', { n: record.round, rps: fmtInt(w.rps) });
      drawSegments(w, null);
      drawMarks(w, rulesRef);
      track.setAttribute('aria-label', tReplace('rogueWave.timeline', { n: record.round }));
      result.removeAttribute('data-hurt');
      result.dataset.outcome = w.outcome;
      result.title = '';
      result.replaceChildren(
        uiIcon(w.outcome === 'clean' ? 'check' : 'flame'),
        document.createTextNode(w.outcome === 'clean' ? tReplace('rogueWave.clean', { points: fmtInt(record.points) }) : tReplace('rogueWave.wounded', { damage: record.damage, points: fmtInt(record.points) })),
      );
      action.hidden = false;
      action.replaceChildren(uiIcon('close'));
      action.setAttribute('aria-label', t('rogueWave.close'));
      action.title = t('rogueWave.close');
      drawnFor = null;
      if (lingerHandle !== null) timer.clearTimeout(lingerHandle);
      const lingerMs = options.lingerMs ?? readingMs(result.textContent ?? '');
      lingerHandle = lingerMs > 0 ? timer.setTimeout(() => {
        lingerHandle = null;
        root.dispatchEvent(new CustomEvent('sdq:rogue-wave-linger-end'));
      }, lingerMs) : null;
      done();
    },
    skip() {
      /* the result is shown at once */
    },
    playing: () => root.dataset.phase === 'play' && !root.hidden,
    hide() {
      if (lingerHandle !== null) timer.clearTimeout(lingerHandle);
      lingerHandle = null;
      root.hidden = true;
    },
    destroy() {
      if (lingerHandle !== null) timer.clearTimeout(lingerHandle);
      heightWatch?.disconnect();
      html.style.removeProperty('--rogue-wave-h');
      root.remove();
    },
  };
  action.addEventListener('click', () => {
    api.hide();
    root.dispatchEvent(new CustomEvent('sdq:rogue-wave-linger-end'));
  });
  return api;
}

