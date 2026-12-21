import type { Locale } from '../i18n/locale';
import { t } from '../i18n/t';
import { closeOnEscape } from './teaching-card';

const STYLE_ID = 'sdq-ult-intro-styles';
export const ULTIMATO_INTRO_COUNT_KEY = 'sdq-ultimato-intro-count';
/** The notice only greets the first few fresh runs; after that the player knows the way. */
export const ULTIMATO_INTRO_MAX_SHOWS = 3;

type CountStorage = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): CountStorage | null {
  return typeof localStorage === 'undefined' ? null : localStorage;
}

/**
 * True while the notice is still owed (fewer than `ULTIMATO_INTRO_MAX_SHOWS` shown) and counts this
 * showing. Closing it early still counts. Without storage it always shows.
 */
export function claimUltimatoIntro(storage: CountStorage | null = defaultStorage()): boolean {
  if (!storage) return true;
  try {
    const shown = Number.parseInt(storage.getItem(ULTIMATO_INTRO_COUNT_KEY) ?? '0', 10);
    const count = Number.isFinite(shown) && shown > 0 ? shown : 0;
    if (count >= ULTIMATO_INTRO_MAX_SHOWS) return false;
    storage.setItem(ULTIMATO_INTRO_COUNT_KEY, String(count + 1));
    return true;
  } catch {
    return true;
  }
}

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .sdq-ult-intro {
      position: fixed; z-index: 70; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom, 0px));
      width: min(460px, calc(100vw - 24px)); transform: translateX(-50%);
      display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 10px; align-items: start;
      padding: 14px 8px 12px 16px; border: 1px solid var(--g-line-gold); border-radius: var(--g-r-panel, 6px);
      background: var(--g-crypt); color: var(--g-bone); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
      font: 500 15px/1.45 var(--g-font-body, system-ui, sans-serif);
      animation: sdq-ult-intro-in 220ms ease-out both;
    }
    .sdq-ult-intro[data-leaving="true"] { animation: sdq-ult-intro-out 180ms ease-in both; }
    .sdq-ult-intro p { margin: 0; }
    .sdq-ult-intro__go {
      grid-column: 1; justify-self: start; min-height: 44px; padding: 0 14px; cursor: pointer;
      background: var(--g-stone); color: var(--g-bone); border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-ctl, 4px); font: 700 14px var(--g-font-body, system-ui, sans-serif);
    }
    .sdq-ult-intro__go:hover { border-color: var(--g-ash); }
    .sdq-ult-intro__close {
      grid-column: 2; grid-row: 1; width: 44px; height: 44px; margin-top: -8px; display: inline-grid; place-items: center;
      background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl, 4px); color: var(--g-ash); font-size: 20px; cursor: pointer;
    }
    .sdq-ult-intro__close:hover { color: var(--g-bone); border-color: var(--g-line-iron); }
    .sdq-ult-intro button:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    @keyframes sdq-ult-intro-in { from { opacity: 0; transform: translate(-50%, 12px); } to { opacity: 1; transform: translate(-50%, 0); } }
    @keyframes sdq-ult-intro-out { to { opacity: 0; transform: translate(-50%, 12px); } }
    @media (max-width: 600px) and (min-height: 501px) {
      .sdq-ult-intro { bottom: auto; top: calc(12px + env(safe-area-inset-top, 0px)); }
    }
    @media (prefers-reduced-motion: reduce) {
      .sdq-ult-intro, .sdq-ult-intro[data-leaving="true"] { animation: none; }
    }
  `;
  document.head.append(style);
}

export interface UltimatoIntroOptions {
  locale: Locale;
  /** "Treinar nas Missões": back to the board (the run stays saved). */
  onMissions(): void;
  /** Injectable timers (tests): only the exit animation uses them. */
  setTimer?: (fn: () => void, ms: number) => number;
}

export interface UltimatoIntro {
  root: HTMLElement;
  dismiss(): void;
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Entering the Ultimato (AD-067): a notice that never blocks the run and points beginners to the Missions. It is a
 * recado, so it stays until × or Esc (AD-190).
 */
export function showUltimatoIntro(host: HTMLElement, options: UltimatoIntroOptions): UltimatoIntro {
  ensureStyles();
  host.querySelector('[data-testid="ultimato-intro"]')?.remove();
  const setTimer = options.setTimer ?? ((fn, ms) => window.setTimeout(fn, ms));
  const { locale } = options;

  const root = document.createElement('div');
  root.className = 'sdq-ult-intro';
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  root.setAttribute('data-testid', 'ultimato-intro');
  const text = document.createElement('p');
  text.textContent = t('ultIntro.text', locale);
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'sdq-ult-intro__go';
  go.setAttribute('data-testid', 'ultimato-intro-missions');
  go.textContent = t('ultIntro.missions', locale);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'sdq-ult-intro__close';
  close.setAttribute('data-testid', 'ultimato-intro-close');
  close.setAttribute('aria-label', t('ultIntro.close', locale));
  close.textContent = '×';
  root.append(text, close, go);

  let gone = false;
  let release: () => void = () => undefined;
  const remove = (): void => {
    if (gone) return;
    gone = true;
    release();
    if (reducedMotion() || !root.isConnected) {
      root.remove();
      return;
    }
    root.dataset.leaving = 'true';
    root.addEventListener('animationend', () => root.remove(), { once: true });
    setTimer(() => root.remove(), 300);
  };

  close.addEventListener('click', remove);
  go.addEventListener('click', () => {
    remove();
    options.onMissions();
  });

  host.append(root);
  release = closeOnEscape(root, remove);
  return { root, dismiss: remove };
}
