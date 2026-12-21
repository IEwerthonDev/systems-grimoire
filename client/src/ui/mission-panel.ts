import { motionChoice } from '../vfx/motion';
import { formatMetric, type Cmp, type Hint, type Locale, type MetricKey, type Mission } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { windowClock, type MissionClock, type MissionSnapshot } from '../mission/mission-tracker';
import { getGameState } from '../test-hook';
import { uiIcon } from '../theme/runes';

export interface MissionPanelOptions {
  mission: Mission;
  /** Reference designs unlock after the first submission (MISSOES-V2 §5). */
  hasSubmitted?(): boolean;
  getLocale?(): Locale;
  /** Interview mode (AD-066): goals stay visible, hints and the nudge are off until the submission. */
  interview?: boolean;
  /** A hint level was opened by the player (progress event `hint`). */
  onHint?(stepId: string, level: 1 | 2 | 3): void;
  /** "Mostrar no canvas": highlight what the hint points at. */
  onShowOnCanvas?(focus: NonNullable<Hint['focus']>, snapshot: MissionSnapshot): void;
  /** Idle nudge only shows while the Missão panel can be seen. */
  isVisible?(): boolean;
  clock?: MissionClock;
  /** Guided tutorial: this hint level opens by itself on the current step. */
  autoHintLevel?: 0 | 1 | 2 | 3;
  /** Guided tutorial (AD-189): each step's line on what the screen shows, and what stars and the score mean at the end. */
  tutorial?: boolean;
  /** AD-190: the last teaching card (combat card, recado) can be opened again from the current goal. */
  tips?: { has(): boolean; reread(): void };
  /**
   * AD-191: "Pedir uma dica ao Mentor" next to the current goal; `offered` is the goal the player got stuck on
   * (the button gets a short line once, until dismissed). The AI only runs on the click.
   */
  mentor?: { ask(): void; offered(): string | null; dismiss(): void };
  reducedMotion?(): boolean;
}

export interface MissionPanel {
  root: HTMLElement;
  /** `fresh`: steps just met; their check draws itself in. */
  render(snapshot: MissionSnapshot, fresh?: readonly string[]): void;
  /** Card of the current step, where hints and the nudge live. */
  currentCard(): HTMLElement | null;
  /** The drawing changed: the idle nudge goes away and its 90 s start again. */
  noteActivity(): void;
  destroy(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Five-point star drawn as SVG (filled = earned), so it inherits colour and never renders as emoji. */
export function starIcon(filled: boolean): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'sdq-star');
  svg.dataset.filled = String(filled);
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M12 3.2l2.6 5.6 6.1.7-4.5 4.2 1.2 6.1L12 16.8l-5.4 3 1.2-6.1-4.5-4.2 6.1-.7z');
  path.setAttribute('fill', filled ? 'currentColor' : 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.6');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

/** MISSOES-V2 §2.4: 90 s with no change to the drawing. */
export const NUDGE_MS = 90_000;

const CMP_SIGN: Record<Cmp, string> = { lt: '<', lte: '≤', gt: '>', gte: '≥', eq: '=' };

export function gaugeLabel(metric: MetricKey): string {
  return t(`goals.gauge.${metric}`);
}

function injectStyles(): void {
  if (document.getElementById('sdq-goals-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-goals-styles';
  style.textContent = `
    .sdq-goals { display: grid; gap: 16px; font: 15px/1.45 var(--g-font-body); color: var(--g-bone); }
    section.sdq-goals p, section.sdq-goals li { margin: 0; }
    section.sdq-goals ul, section.sdq-goals ol { margin: 0; padding: 0; list-style: none; }
    .sdq-goals__id { margin: 0; font-size: 15px; color: var(--g-dust); }
    .sdq-goals__id b { color: var(--g-kind); font-weight: 700; }
    .sdq-goals__objective { margin: 0; color: var(--g-bone); }
    .sdq-goals__gauges { display: grid; grid-template-columns: repeat(auto-fit, minmax(92px, 1fr)); gap: 6px; }
    .sdq-goals__gauge {
      padding: 6px 8px 7px; border-radius: var(--g-r-ctl, 4px); background: var(--g-stone);
      border-bottom: 2px solid var(--g-line-iron); min-width: 0;
    }
    .sdq-goals__gauge[data-ok="true"] { border-bottom-color: var(--g-ok); }
    .sdq-goals__gauge span { display: block; font-size: 12px; color: var(--g-dust); }
    .sdq-goals__gauge b { display: block; font: 600 14px/1.3 var(--g-font-mono); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
    .sdq-goals__gauge small { font: 500 12px var(--g-font-mono); color: var(--g-dust); }
    .sdq-goals__progress { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 14px; color: var(--g-ash); }
    .sdq-goals__stars { display: inline-flex; gap: 3px; color: var(--g-rare); }
    .sdq-star { width: 16px; height: 16px; flex: none; display: block; }
    .sdq-goals__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
    .sdq-goals__step { display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: 2px 8px; align-items: start; }
    .sdq-goals__mark { width: 22px; height: 22px; display: grid; place-items: center; border-radius: 50%; font: 600 12px var(--g-font-mono); color: var(--g-dust); border: 1px solid var(--g-line-iron); box-sizing: border-box; }
    .sdq-goals__mark svg { width: 16px; height: 16px; }
    .sdq-goals__step[data-state="done"] .sdq-goals__mark { color: var(--g-ok); border-color: color-mix(in srgb, var(--g-ok) 60%, transparent); }
    .sdq-goals__step[data-state="done"] .sdq-goals__title { color: var(--g-ash); }
    .sdq-goals__step[data-state="next"] .sdq-goals__title { color: var(--g-dust); }
    .sdq-goals__title { font-weight: 600; margin: 0; }
    .sdq-goals__how { grid-column: 2; margin: 0; font-size: 13px; color: var(--g-dust); }
    .sdq-goals__summary {
      grid-column: 2; min-height: 44px; margin: -11px 0; padding: 0; background: none; border: 0; text-align: left;
      color: inherit; font: inherit; cursor: pointer;
    }
    .sdq-goals__summary:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    .sdq-goals__current {
      grid-column: 1 / -1; display: grid; gap: 6px; padding: 10px 12px; margin: 2px 0;
      background: var(--g-stone); border-radius: var(--g-r-ctl, 4px); border: 1px solid var(--g-line-gold);
    }
    .sdq-goals__current .sdq-goals__title { font-size: 16px; }
    .sdq-goals__current p { margin: 0; }
    .sdq-goals__live { font: 500 13px/1.4 var(--g-font-mono); color: var(--g-bone); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
    .sdq-goals__teach { margin: 6px 0 0; padding-left: 10px; border-left: 2px solid var(--g-line-gold); color: var(--g-bone); font-size: 14px; line-height: 1.45; }
    .sdq-goals h4 { margin: 0 0 6px; font: 700 14px var(--g-font-body); color: var(--g-bone); }
    .sdq-goals__bonus { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: 14px; }
    .sdq-goals__bonus li { display: flex; gap: 8px; align-items: baseline; color: var(--g-ash); }
    .sdq-goals__bonus li[data-done="true"] { color: var(--g-bone); }
    .sdq-goals__bonus li span:first-child { color: var(--g-dust); width: 16px; flex: none; align-self: center; }
    .sdq-goals__bonus li[data-done="true"] span:first-child { color: var(--g-rare); }
    .sdq-goals__ref p { margin: 0 0 6px; font-size: 14px; color: var(--g-ash); }
    .sdq-goals__ref b { color: var(--g-bone); }
    .sdq-goals__hints { display: grid; gap: 6px; margin-top: 2px; }
    .sdq-goals__hint { margin: 0; padding: 6px 8px; border-radius: var(--g-r-ctl, 4px); background: var(--g-abyss); font-size: 14px; color: var(--g-bone); }
    .sdq-goals__hint small { display: block; font-size: 12px; color: var(--g-dust); }
    .sdq-goals__actions { display: flex; flex-wrap: wrap; gap: 6px; }
    .sdq-goals__btn {
      min-height: 44px; padding: 0 12px; border-radius: var(--g-r-ctl, 4px); cursor: pointer;
      background: var(--g-crypt); color: var(--g-bone); border: 1px solid var(--g-line-iron); font: 600 14px var(--g-font-body);
    }
    .sdq-goals__btn:hover { border-color: var(--g-ash); }
    .sdq-goals__btn:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    .sdq-goals__btn[data-nudge="true"] { border-color: var(--g-bone); animation: sdq-goals-nudge 800ms ease-out 1; }
    .sdq-goals__nudge { margin: 0; font-size: 13px; color: var(--g-dust); }
    .sdq-goals__btn[data-nudge="static"] { border-color: var(--g-bone); }
    .sdq-goals__mentor { display: grid; gap: 4px; margin-top: 6px; }
    .sdq-goals__mentor > .sdq-goals__btn { justify-self: start; }
    .sdq-goals__mentor small { font-size: 12px; color: var(--g-dust); }
    .sdq-goals__offer { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin: 0; font-size: 13px; color: var(--g-bone); }
    .sdq-goals__offer button { min-height: 32px; padding: 0 8px; background: none; border: 0; color: var(--g-dust); text-decoration: underline; cursor: pointer; font: inherit; }
    .sdq-goals__offer button:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    @media (pointer: coarse) { .sdq-goals__offer button { min-height: 44px; } }
    @keyframes sdq-goals-nudge {
      0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--g-bone) 50%, transparent); }
      100% { box-shadow: 0 0 0 8px transparent; }
    }
    .sdq-goals__mark[data-fresh="true"] svg path { stroke-dasharray: 24; stroke-dashoffset: 24; animation: sdq-goals-draw 300ms ease-out forwards; }
    @keyframes sdq-goals-draw { to { stroke-dashoffset: 0; } }
    [data-tutorial-target="true"] { outline: 2px solid var(--g-warn) !important; outline-offset: 3px; animation: sdq-goals-focus 1.6s ease-in-out infinite alternate; }
    [data-mission-focus="true"] { outline: 2px solid var(--g-warn) !important; outline-offset: 3px; animation: sdq-goals-focus 1.2s ease-out 2; }
    @keyframes sdq-goals-focus { 0% { outline-offset: 10px; } 100% { outline-offset: 3px; } }
    @media (prefers-reduced-motion: reduce) {
      .sdq-goals__btn[data-nudge="true"] { animation: none; }
      .sdq-goals__mark[data-fresh="true"] svg path { stroke-dashoffset: 0; animation: none; }
      [data-tutorial-target="true"] { animation: none; }
      [data-mission-focus="true"] { animation: none; }
    }
    .sdq-goals__done-all { margin: 0; padding: 8px 10px; border-radius: var(--g-r-ctl, 4px); background: color-mix(in srgb, var(--g-ok) 12%, transparent); color: var(--g-bone); font-size: 14px; }
  `;
  document.head.append(style);
}

/** Aba Metas do painel Missão (MISSOES-V2 §5.1, M-12): identity, objective, progress, checklist, stars. */
export function mountMissionPanel(options: MissionPanelOptions): MissionPanel {
  injectStyles();
  const { mission } = options;
  const locale = (): Locale => options.getLocale?.() ?? getLocale();
  const root = document.createElement('section');
  root.className = 'sdq-goals';
  root.setAttribute('data-testid', 'mission-goals');
  let current: HTMLElement | null = null;
  const expanded = new Set<string>();
  let last: MissionSnapshot | null = null;
  const hintLevels = new Map<string, number>();
  const nudged = new Set<string>();
  let nudgeOn = false;
  let nudgeHandle: unknown = null;
  const clock = options.clock ?? windowClock;
  const reduced = (): boolean =>
    options.reducedMotion?.() ?? motionChoice() ?? (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const publishHints = (): void => {
    const state = getGameState().mission;
    if (!state || state.id !== mission.id) return;
    state.hintLevel = state.currentStepId ? hintLevels.get(state.currentStepId) ?? 0 : 0;
    state.nudge = nudgeOn;
  };

  const fill = (text: string, snap: MissionSnapshot): string => text.replace(/\{bottleneck\}/g, snap.bottleneck.label ?? '—');

  const armNudge = (): void => {
    if (nudgeHandle != null) clock.clearTimeout(nudgeHandle);
    nudgeHandle = null;
    if (options.interview) return;
    nudgeHandle = clock.setTimeout(() => {
      nudgeHandle = null;
      const step = last?.evaluation.currentStepId;
      if (!step || nudged.has(step) || (hintLevels.get(step) ?? 0) > 0) return;
      if (options.isVisible && !options.isVisible()) {
        armNudge();
        return;
      }
      nudged.add(step);
      nudgeOn = true;
      if (last) render(last);
    }, NUDGE_MS);
  };

  const hintBlock = (stepId: string, hints: readonly Hint[], snap: MissionSnapshot, loc: Locale): HTMLElement => {
    const wrap = document.createElement('div');
    wrap.className = 'sdq-goals__hints';
    wrap.setAttribute('data-testid', 'mission-hints');
    if (options.autoHintLevel && (hintLevels.get(stepId) ?? 0) < options.autoHintLevel) hintLevels.set(stepId, options.autoHintLevel);
    const level = hintLevels.get(stepId) ?? 0;
    for (const h of hints.slice(0, level)) {
      const p = document.createElement('p');
      p.className = 'sdq-goals__hint';
      p.setAttribute('data-testid', `mission-hint-${h.level}`);
      const small = document.createElement('small');
      small.textContent = t(`goals.hintLevel.${h.level}`);
      p.append(small, document.createTextNode(fill(h.text[loc], snap)));
      wrap.append(p);
    }
    const actions = document.createElement('div');
    actions.className = 'sdq-goals__actions';
    if (level < 3) {
      const ask = document.createElement('button');
      ask.type = 'button';
      ask.className = 'sdq-goals__btn';
      ask.setAttribute('data-testid', 'mission-hint-ask');
      ask.textContent = tReplace(level === 0 ? 'goals.hintAsk' : 'goals.hintNext', { n: level + 1, m: 3 });
      if (nudgeOn && level === 0) ask.dataset.nudge = reduced() ? 'static' : 'true';
      ask.addEventListener('click', () => {
        const next = Math.min(3, level + 1) as 1 | 2 | 3;
        hintLevels.set(stepId, next);
        nudgeOn = false;
        options.onHint?.(stepId, next);
        render(snap);
        root.querySelector<HTMLElement>(`[data-testid="mission-hint-${next}"]`)?.setAttribute('tabindex', '-1');
        root.querySelector<HTMLElement>(`[data-testid="mission-hint-${next}"]`)?.focus({ preventScroll: true });
      });
      actions.append(ask);
    }
    const focus = hints.slice(0, level).map((h) => h.focus).filter((f): f is NonNullable<Hint['focus']> => Boolean(f)).pop();
    if (focus && options.onShowOnCanvas) {
      const show = document.createElement('button');
      show.type = 'button';
      show.className = 'sdq-goals__btn';
      show.setAttribute('data-testid', 'mission-show-on-canvas');
      show.textContent = t('goals.showOnCanvas');
      show.addEventListener('click', () => options.onShowOnCanvas?.(focus, snap));
      actions.append(show);
    }
    if (options.tips?.has()) {
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'sdq-goals__btn';
      again.setAttribute('data-testid', 'mission-tip-reread');
      again.textContent = t('tips.reread');
      again.addEventListener('click', () => options.tips?.reread());
      actions.append(again);
    }
    if (actions.childElementCount) wrap.append(actions);
    if (options.mentor) {
      const box = document.createElement('div');
      box.className = 'sdq-goals__mentor';
      const offer = options.mentor.offered() === stepId;
      if (offer) {
        const line = document.createElement('p');
        line.className = 'sdq-goals__offer';
        line.setAttribute('data-testid', 'mission-mentor-offer');
        line.textContent = t('goals.mentorOffer');
        const no = document.createElement('button');
        no.type = 'button';
        no.setAttribute('data-testid', 'mission-mentor-offer-dismiss');
        no.textContent = t('goals.mentorOfferDismiss');
        no.addEventListener('click', () => options.mentor?.dismiss());
        line.append(no);
        box.append(line);
      }
      const ask = document.createElement('button');
      ask.type = 'button';
      ask.className = 'sdq-goals__btn';
      ask.setAttribute('data-testid', 'mission-mentor-hint');
      ask.textContent = t('goals.mentorHint');
      if (offer) ask.dataset.nudge = 'static';
      const note = document.createElement('small');
      note.id = `sdq-mentor-note-${stepId}`;
      note.setAttribute('data-testid', 'mission-mentor-note');
      note.textContent = t('goals.mentorHintNote');
      ask.setAttribute('aria-describedby', note.id);
      ask.addEventListener('click', () => options.mentor?.ask());
      box.append(ask, note);
      wrap.append(box);
    }
    if (nudgeOn && level === 0) {
      const p = document.createElement('p');
      p.className = 'sdq-goals__nudge';
      p.setAttribute('data-testid', 'mission-nudge');
      p.textContent = t('goals.nudge');
      wrap.append(p);
    }
    return wrap;
  };

  const render = (snap: MissionSnapshot, fresh: readonly string[] = []): void => {
    if (last && last.evaluation.currentStepId !== snap.evaluation.currentStepId) nudgeOn = false;
    last = snap;
    const loc = locale();
    const ev = snap.evaluation;
    const parts: HTMLElement[] = [];

    const id = document.createElement('p');
    id.className = 'sdq-goals__id';
    id.setAttribute('data-testid', 'mission-identity');
    const kind = document.createElement('b');
    kind.textContent = mission.kind[loc];
    id.append(kind, document.createTextNode(` · ${mission.name[loc]}`));
    parts.push(id);

    const objective = document.createElement('p');
    objective.className = 'sdq-goals__objective';
    objective.textContent = mission.objective.text[loc];
    const gauges = document.createElement('div');
    gauges.className = 'sdq-goals__gauges';
    gauges.setAttribute('data-testid', 'mission-gauges');
    mission.objective.gauges.forEach((g, i) => {
      const st = ev.gauges[i];
      const box = document.createElement('div');
      box.className = 'sdq-goals__gauge';
      box.dataset.ok = String(st?.ok ?? false);
      box.setAttribute('data-testid', `mission-gauge-${g.metric}`);
      const label = document.createElement('span');
      label.textContent = gaugeLabel(g.metric);
      if (g.metric === 'availability') box.title = t('metrics.availabilityTip');
      const value = document.createElement('b');
      value.textContent = formatMetric(g.metric, st?.value ?? null, loc);
      const target = document.createElement('small');
      target.textContent = `${CMP_SIGN[g.cmp]} ${formatMetric(g.metric, st?.target ?? g.target, loc)}`;
      box.append(label, value, target);
      gauges.append(box);
    });
    parts.push(objective, gauges);

    const doneCount = ev.steps.filter((s) => s.done).length;
    const starCount = ev.bonuses.filter((b) => b.done).length;
    const progress = document.createElement('div');
    progress.className = 'sdq-goals__progress';
    const count = document.createElement('span');
    count.setAttribute('data-testid', 'mission-progress');
    count.textContent = tReplace('goals.progress', { n: doneCount, m: ev.steps.length });
    const stars = document.createElement('span');
    stars.className = 'sdq-goals__stars';
    stars.setAttribute('aria-label', tReplace('goals.starsAria', { n: starCount, m: ev.bonuses.length }));
    stars.append(...ev.bonuses.map((b) => starIcon(b.done)));
    progress.append(count, stars);
    parts.push(progress);

    if (ev.objectiveDone && !ev.currentStepId) {
      const ready = document.createElement('p');
      ready.className = 'sdq-goals__done-all';
      ready.setAttribute('data-testid', 'mission-ready');
      ready.textContent = t('goals.ready');
      parts.push(ready);
      if (options.tutorial) {
        const teach = document.createElement('p');
        teach.className = 'sdq-goals__teach';
        teach.setAttribute('data-testid', 'mission-teach');
        teach.dataset.teach = 'finish';
        teach.textContent = t('goals.teachFinish');
        parts.push(teach);
      }
    }

    const list = document.createElement('ol');
    list.className = 'sdq-goals__list';
    list.setAttribute('data-testid', 'mission-steps');
    current = null;
    for (const [i, step] of mission.steps.entries()) {
      const st = ev.steps.find((s) => s.id === step.id);
      const isCurrent = step.id === ev.currentStepId;
      const state = st?.done ? 'done' : isCurrent ? 'current' : 'next';
      const li = document.createElement('li');
      li.className = 'sdq-goals__step';
      li.dataset.state = state;
      li.dataset.stepId = step.id;
      li.setAttribute('data-testid', `mission-step-${step.id}`);
      const mark = document.createElement('span');
      mark.className = 'sdq-goals__mark';
      if (st?.done) {
        mark.append(uiIcon('check'));
        if (fresh.includes(step.id)) mark.dataset.fresh = 'true';
      } else mark.textContent = String(i + 1);
      mark.setAttribute('aria-hidden', 'true');
      const title = document.createElement('p');
      title.className = 'sdq-goals__title';
      title.textContent = step.title[loc];
      const sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = ` (${t(`goals.state.${state}`)})`;
      title.append(sr);
      if (isCurrent) {
        const card = document.createElement('div');
        card.className = 'sdq-goals__current';
        card.setAttribute('data-testid', 'mission-current');
        const head = document.createElement('div');
        head.className = 'sdq-goals__step';
        head.append(mark, title);
        const how = document.createElement('p');
        how.textContent = step.howToKnow[loc];
        how.style.color = 'var(--g-ash)';
        const live = document.createElement('p');
        live.className = 'sdq-goals__live';
        live.setAttribute('data-testid', 'mission-live');
        live.textContent = st?.live ?? '';
        card.append(head, how, live);
        if (options.tutorial && step.teach) {
          const teach = document.createElement('p');
          teach.className = 'sdq-goals__teach';
          teach.setAttribute('data-testid', 'mission-teach');
          teach.dataset.teach = step.id;
          teach.textContent = step.teach[loc];
          card.append(teach);
        }
        if (!options.interview) card.append(hintBlock(step.id, step.hints, snap, loc));
        else {
          const off = document.createElement('p');
          off.setAttribute('data-testid', 'mission-hints-off');
          off.style.color = 'var(--g-ash)';
          off.textContent = t('interview.noHints');
          card.append(off);
        }
        li.style.display = 'block';
        li.append(card);
        current = card;
      } else if (st?.done) {
        const how = document.createElement('p');
        how.className = 'sdq-goals__how';
        how.textContent = st.live;
        li.append(mark, title, how);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sdq-goals__summary';
        btn.setAttribute('aria-expanded', String(expanded.has(step.id)));
        btn.append(title);
        btn.addEventListener('click', () => {
          if (expanded.has(step.id)) expanded.delete(step.id);
          else expanded.add(step.id);
          if (last) render(last);
        });
        li.append(mark, btn);
        if (expanded.has(step.id)) {
          const how = document.createElement('p');
          how.className = 'sdq-goals__how';
          how.textContent = `${step.howToKnow[loc]} ${st?.live ? `· ${st.live}` : ''}`.trim();
          li.append(how);
        }
      }
      list.append(li);
    }
    parts.push(list);

    const bonusWrap = document.createElement('div');
    const bonusTitle = document.createElement('h4');
    bonusTitle.textContent = t('goals.bonus');
    const bonusList = document.createElement('ul');
    bonusList.className = 'sdq-goals__bonus';
    bonusList.setAttribute('data-testid', 'mission-bonuses');
    for (const b of mission.bonuses) {
      const done = ev.bonuses.find((x) => x.id === b.id)?.done ?? false;
      const li = document.createElement('li');
      li.dataset.done = String(done);
      const star = document.createElement('span');
      star.append(starIcon(done));
      const text = document.createElement('span');
      text.textContent = b.title[loc];
      const sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = ` (${t(done ? 'goals.bonusDone' : 'goals.bonusOpen')})`;
      text.append(sr);
      li.append(star, text);
      bonusList.append(li);
    }
    bonusWrap.append(bonusTitle, bonusList);
    parts.push(bonusWrap);

    const ref = document.createElement('div');
    ref.className = 'sdq-goals__ref';
    ref.setAttribute('data-testid', 'mission-reference');
    const refTitle = document.createElement('h4');
    refTitle.textContent = t('goals.reference');
    ref.append(refTitle);
    if (options.hasSubmitted?.()) {
      for (const r of mission.references) {
        const p = document.createElement('p');
        const b = document.createElement('b');
        b.textContent = `${t(`goals.ref.${r.level}`)}: `;
        p.append(b, document.createTextNode(r.why[loc]));
        ref.append(p);
      }
    } else {
      const p = document.createElement('p');
      p.textContent = t('goals.referenceLocked');
      ref.append(p);
    }
    parts.push(ref);

    const prevCurrent = root.querySelector<HTMLElement>('[data-testid="mission-current"]')?.parentElement?.dataset.stepId ?? null;
    root.replaceChildren(...parts);
    publishHints();
    if (current && prevCurrent !== ev.currentStepId) current.scrollIntoView?.({ block: 'nearest' });
  };

  armNudge();

  return {
    root,
    render,
    currentCard: () => current,
    noteActivity() {
      const had = nudgeOn;
      nudgeOn = false;
      armNudge();
      if (had && last) render(last);
    },
    destroy: () => {
      if (nudgeHandle != null) clock.clearTimeout(nudgeHandle);
      root.remove();
    },
  };
}
