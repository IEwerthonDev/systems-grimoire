import { hideAfterReading } from './reading-time';
import { playGameSound } from '../audio/game-sounds';
import { t, tReplace } from '../i18n/t';
import { publishFx } from '../vfx/fx-bus';
import { motionChoice } from '../vfx/motion';
import { windowClock, type MissionClock } from '../mission/mission-tracker';

export interface GoalDone {
  index: number;
  total: number;
  title: string;
  next?: { index: number; title: string } | null;
}

export interface MissionCelebrationOptions {
  clock?: MissionClock;
  reducedMotion?(): boolean;
  /** Sound respects the player's setting (playGameSound reads it). */
  playSound?(): void;
  /** The Submit button glows once when the objective is met. */
  getSubmitButton?(): HTMLElement | null;
}

export interface MissionCelebration {
  root: HTMLElement;
  goalDone(goal: GoalDone): void;
  /** `afterGoal`: the last goal was announced in the same change; the announcement keeps both. */
  objectiveDone(afterGoal?: boolean): void;
  /** Leaving the canvas: the notice goes away at once. */
  hide(): void;
  destroy(): void;
}


function injectStyles(): void {
  if (document.getElementById('sdq-goal-toast-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-goal-toast-styles';
  style.textContent = `
    .sdq-goal-toast {
      position: fixed; z-index: 40; left: 50%; transform: translate(-50%, 0);
      top: calc(var(--cv-top, 56px) + var(--cv-hud, 0px) + 12px);
      max-width: min(420px, calc(100vw - 24px)); box-sizing: border-box; padding: 10px 16px;
      display: grid; gap: 2px; pointer-events: none;
      background: var(--g-crypt); color: var(--g-bone); border: 1px solid color-mix(in srgb, var(--g-ok) 55%, transparent);
      border-radius: var(--g-r-panel); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
      font: 600 15px/1.35 var(--g-font-body);
      animation: sdq-goal-in 200ms ease-out 1;
    }
    .sdq-goal-toast[hidden] { display: none; }
    .sdq-goal-toast b { color: var(--g-ok); font-weight: 700; }
    .sdq-goal-toast small { font: 500 13px var(--g-font-body); color: var(--g-ash); }
    @keyframes sdq-goal-in { from { opacity: 0; transform: translate(-50%, -6px); } to { opacity: 1; transform: translate(-50%, 0); } }
    /* wide screens: the top-right corner of the canvas, away from the drawing that fit-to-view centres */
    @media (min-width: 901px), (orientation: landscape) {
      html.sdq-cv-on .sdq-goal-toast { left: auto; right: calc(var(--cv-right, 0px) + 16px); transform: none; animation-name: sdq-goal-in-band; }
    }
    @media (max-width: 900px) and (orientation: portrait) {
      .sdq-goal-toast { top: calc(var(--cv-top, 52px) + 8px); left: 12px; right: 12px; max-width: none; transform: none; animation-name: sdq-goal-in-band; }
    }
    @keyframes sdq-goal-in-band { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .sdq-goal-toast { animation: none; } }
    .sdq-submit-glow { animation: sdq-submit-glow 1.2s ease-out 1; }
    @keyframes sdq-submit-glow {
      0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--g-parchment) 70%, transparent); }
      100% { box-shadow: 0 0 0 12px transparent; }
    }
    @media (prefers-reduced-motion: reduce) { .sdq-submit-glow { animation: none; outline: 2px solid var(--g-parchment); outline-offset: 2px; } }
  `;
  document.head.append(style);
}

/** Celebração de meta (MISSOES-V2 §5.2, M-14): a short notice, a soft sound and a polite announcement. */
export function mountMissionCelebration(host: HTMLElement, options: MissionCelebrationOptions = {}): MissionCelebration {
  injectStyles();
  const clock = options.clock ?? windowClock;
  const reduced = (): boolean =>
    options.reducedMotion?.() ?? motionChoice() ?? (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const sound = options.playSound ?? (() => playGameSound('goal'));

  const toast = document.createElement('div');
  toast.className = 'sdq-goal-toast';
  toast.setAttribute('data-testid', 'goal-toast');
  toast.setAttribute('aria-hidden', 'true');
  toast.hidden = true;
  const live = document.createElement('div');
  live.className = 'sr-only';
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('role', 'status');
  live.setAttribute('data-testid', 'goal-announcer');
  const root = document.createElement('div');
  root.append(toast, live);
  host.append(root);

  let hideHandle: { cancel(): void } | null = null;
  const show = (head: string, title: string, sub: string | null): void => {
    const b = document.createElement('b');
    b.textContent = head;
    const line = document.createElement('span');
    line.append(b, document.createTextNode(title ? ` · ${title}` : ''));
    const parts: HTMLElement[] = [line];
    if (sub) {
      const small = document.createElement('small');
      small.textContent = sub;
      parts.push(small);
    }
    toast.replaceChildren(...parts);
    toast.hidden = false;
    toast.dataset.reduced = String(reduced());
    hideHandle?.cancel();
    hideHandle = hideAfterReading(toast, toast.textContent ?? '', () => {
      hideHandle = null;
      toast.hidden = true;
    }, clock);
  };

  return {
    root,
    goalDone(goal) {
      show(
        t('goals.toast.done'),
        goal.title,
        goal.next ? tReplace('goals.toast.next', { n: goal.next.index, title: goal.next.title }) : null,
      );
      live.textContent = goal.next
        ? tReplace('goals.announce.next', { n: goal.index, m: goal.total, title: goal.title, next: goal.next.title })
        : tReplace('goals.announce', { n: goal.index, m: goal.total, title: goal.title });
      sound();
      publishFx({ kind: 'mission.goal.met', index: goal.index, total: goal.total, title: goal.title });
    },
    objectiveDone(afterGoal = false) {
      show(t('goals.toast.ready'), '', null);
      live.textContent = afterGoal ? `${live.textContent} ${t('goals.toast.ready')}.` : t('goals.toast.ready');
      const btn = options.getSubmitButton?.();
      if (btn) {
        btn.classList.remove('sdq-submit-glow');
        void btn.offsetWidth;
        btn.classList.add('sdq-submit-glow');
        clock.setTimeout(() => btn.classList.remove('sdq-submit-glow'), 1300);
      }
      publishFx({ kind: 'mission.objective.met' });
    },
    hide() {
      hideHandle?.cancel();
      hideHandle = null;
      toast.hidden = true;
    },
    destroy() {
      hideHandle?.cancel();
      root.remove();
    },
  };
}
