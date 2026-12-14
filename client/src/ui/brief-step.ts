import type { GamePhase } from '../test-hook';
import { t, tReplace } from '../i18n/t';
import { LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { uiIcon } from '../theme/runes';

export type BriefPhase = Extract<GamePhase, 'briefing' | 'estimate' | 'requirements'>;

export interface BriefStepPart {
  phase: BriefPhase;
  root: HTMLElement;
}

export interface BriefStepOptions {
  parts: BriefStepPart[];
  /** Jump back to a part already done. */
  onGoto(phase: BriefPhase): void;
  /** Leave for the canvas now; the warning was already confirmed. */
  onSkip(): void;
}

export interface BriefStep {
  root: HTMLElement;
  sync(phase: GamePhase): void;
  destroy(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-brief-step-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-brief-step-styles';
  style.textContent = `
    .sdq-brief-step {
      position: fixed; inset: 0; z-index: 15; overflow-y: auto; -webkit-overflow-scrolling: touch;
      background: var(--sdq-bg-overlay);
      padding: max(12px, env(safe-area-inset-top)) 16px max(24px, env(safe-area-inset-bottom));
      box-sizing: border-box;
    }
    .sdq-brief-step[hidden] { display: none; }
    .sdq-brief-step__bar {
      position: sticky; top: 0; z-index: 2; width: min(760px, 100%); margin: 0 auto 12px; box-sizing: border-box;
      display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 10px 14px;
      background: var(--g-crypt); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-panel);
      color: var(--g-bone); font: 500 14px var(--g-font-body);
      box-shadow: 0 -100vh 0 100vh var(--g-abyss);
    }
    .sdq-brief-step__count { color: var(--g-dust); font-variant-numeric: tabular-nums; }
    .sdq-brief-step__steps { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; flex: 1 1 auto; }
    .sdq-brief-step__steps li { display: flex; }
    .sdq-brief-step__pill {
      min-height: var(--g-touch, 44px); display: inline-flex; align-items: center; gap: 6px; padding: 0 12px;
      border-radius: var(--g-r-ctl, 4px); border: 1px solid var(--g-line-iron); background: none;
      color: var(--g-ash); font: 600 14px var(--g-font-body);
    }
    .sdq-brief-step__pill[data-state="current"] { color: var(--g-bone); border-color: var(--g-arcane); background: var(--g-stone); }
    .sdq-brief-step__pill[data-state="done"] { color: var(--g-ok); cursor: pointer; }
    .sdq-brief-step__pill[data-state="done"]:hover { border-color: var(--g-ash); }
    .sdq-brief-step__pill b { font: 700 13px var(--g-font-mono); display: inline-flex; }
    .sdq-brief-step__pill b svg { width: 14px; height: 14px; }
    .sdq-brief-step__skip {
      min-height: var(--g-touch, 44px); background: none; border: 0; padding: 0 4px; cursor: pointer;
      color: var(--g-ash); font: 500 14px var(--g-font-body); text-decoration: underline; text-underline-offset: 3px;
    }
    .sdq-brief-step__warn {
      flex: 1 1 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 0;
      padding: 10px 12px; border-radius: var(--g-r-ctl, 4px); background: var(--g-stone); color: var(--g-bone);
    }
    .sdq-brief-step__warn[hidden] { display: none; }
    .sdq-brief-step__warn p { margin: 0; flex: 1 1 260px; }
    .sdq-brief-step__warn button {
      min-height: var(--g-touch, 44px); padding: 0 14px; border-radius: var(--g-r-ctl, 4px); cursor: pointer;
      border: 1px solid var(--g-line-iron); background: none; color: var(--g-bone); font: 600 14px var(--g-font-body);
    }
    .sdq-brief-step__body > .sdq-briefing,
    .sdq-brief-step__body > .sdq-estimate,
    .sdq-brief-step__body > .sdq-requirements {
      position: static; inset: auto; z-index: auto; background: none; padding: 0; overflow: visible; min-height: 0;
    }
    .sdq-brief-step__body > [hidden] { display: none !important; }
    @media (max-width: 900px) {
      .sdq-brief-step { padding-top: calc(68px + env(safe-area-inset-top, 0px)); }
    }
    @media (orientation: landscape) and (max-height: 500px) {
      .sdq-brief-step { padding-top: max(12px, env(safe-area-inset-top)); padding-left: calc(104px + env(safe-area-inset-left, 0px)); }
    }
  `;
  document.head.append(style);
}

/**
 * The single step before the canvas (F3): the ask, the sums and the requirements in one screen with
 * one progress bar. The parts keep their own controls; this only frames them and offers the skip.
 */
export function mountBriefStep(container: HTMLElement, options: BriefStepOptions): BriefStep {
  injectStyles();
  const root = document.createElement('section');
  root.className = 'sdq-brief-step';
  root.setAttribute('data-testid', 'brief-step');
  root.hidden = true;

  const bar = document.createElement('div');
  bar.className = 'sdq-brief-step__bar';
  const count = document.createElement('span');
  count.className = 'sdq-brief-step__count';
  count.setAttribute('data-testid', 'brief-step-count');
  count.setAttribute('aria-live', 'polite');
  const steps = document.createElement('ol');
  steps.className = 'sdq-brief-step__steps';
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'sdq-brief-step__skip';
  skip.setAttribute('data-testid', 'brief-step-skip');
  const warn = document.createElement('div');
  warn.className = 'sdq-brief-step__warn';
  warn.setAttribute('role', 'alert');
  warn.setAttribute('data-testid', 'brief-step-warn');
  warn.hidden = true;
  const warnText = document.createElement('p');
  const confirm = document.createElement('button');
  confirm.type = 'button';
  confirm.setAttribute('data-testid', 'brief-step-skip-confirm');
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.setAttribute('data-testid', 'brief-step-skip-cancel');
  warn.append(warnText, confirm, cancel);
  bar.append(count, steps, skip, warn);

  const body = document.createElement('div');
  body.className = 'sdq-brief-step__body';
  for (const part of options.parts) body.append(part.root);
  root.append(bar, body);
  container.append(root);

  const syncScrollPadding = (): void => {
    root.style.scrollPaddingTop = `${parseFloat(getComputedStyle(root).paddingTop) + bar.offsetHeight + 8}px`;
  };
  const barObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(syncScrollPadding) : null;
  barObserver?.observe(bar);
  barObserver?.observe(root);

  skip.addEventListener('click', () => {
    warn.hidden = false;
    confirm.focus();
  });
  cancel.addEventListener('click', () => {
    warn.hidden = true;
    skip.focus();
  });
  confirm.addEventListener('click', () => {
    warn.hidden = true;
    options.onSkip();
  });

  let current: GamePhase = 'briefing';
  const render = (): void => {
    const index = options.parts.findIndex((p) => p.phase === current);
    count.textContent = tReplace('brief.stepOf', { n: Math.max(1, index + 1), m: options.parts.length });
    steps.setAttribute('aria-label', t('brief.progressAria'));
    skip.textContent = t('brief.skip');
    warnText.textContent = t('brief.skipWarn');
    confirm.textContent = t('brief.skipConfirm');
    cancel.textContent = t('brief.skipCancel');
    steps.replaceChildren(
      ...options.parts.map((part, i) => {
        const state = i < index ? 'done' : i === index ? 'current' : 'todo';
        const li = document.createElement('li');
        const pill = document.createElement(state === 'done' ? 'button' : 'span');
        pill.className = 'sdq-brief-step__pill';
        pill.dataset.state = state;
        pill.setAttribute('data-testid', `brief-step-${part.phase}`);
        const n = document.createElement('b');
        if (state === 'done') n.append(uiIcon('check'));
        else n.textContent = String(i + 1);
        n.setAttribute('aria-hidden', 'true');
        const name = t(`brief.step.${part.phase}`);
        pill.append(n, document.createTextNode(name));
        if (pill instanceof HTMLButtonElement) {
          pill.type = 'button';
          pill.setAttribute('aria-label', tReplace('brief.back', { step: name }));
          pill.addEventListener('click', () => options.onGoto(part.phase));
        } else {
          pill.setAttribute('aria-label', `${name}: ${t(`brief.state.${state}`)}`);
          if (state === 'current') pill.setAttribute('aria-current', 'step');
        }
        li.append(pill);
        return li;
      }),
    );
  };

  const sync = (phase: GamePhase): void => {
    const visible = options.parts.some((p) => p.phase === phase);
    root.hidden = !visible;
    if (!visible) {
      warn.hidden = true;
      return;
    }
    if (phase !== current) root.scrollTop = 0;
    current = phase;
    render();
  };

  const onLocale = (): void => {
    if (!root.isConnected) return;
    render();
  };
  window.addEventListener(LOCALE_CHANGE_EVENT, onLocale);

  return {
    root,
    sync,
    destroy: () => {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocale);
      barObserver?.disconnect();
      root.remove();
    },
  };
}
