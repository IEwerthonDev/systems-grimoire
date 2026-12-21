import { t } from '../i18n/t';
import { closeOnEscape } from './teaching-card';

function injectStyles(): void {
  if (document.getElementById('sdq-combat-intro-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-combat-intro-styles';
  style.textContent = `
    .sdq-combat-intro { position: fixed; left: 50%; bottom: max(calc(76px + env(safe-area-inset-bottom, 0px)), calc(var(--cv-tabbar, 0px) + var(--cv-dock, 0px) + 12px)); max-height: calc(100dvh - 120px); overflow: auto; transform: translateX(-50%); z-index: 60; width: min(520px, calc(100vw - 24px)); box-sizing: border-box; display: grid; gap: 8px; padding: 14px 16px; border: 1px solid var(--g-hot); border-radius: var(--g-r-panel, 6px); background: var(--g-crypt); color: var(--g-bone); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(0,0,0,0.4); font: 400 14px/1.45 var(--g-font-body); }
    .sdq-combat-intro[data-calm="true"] { border-color: var(--g-line-gold); }
    .sdq-combat-intro__title { margin: 0; font: 700 20px var(--g-font-display); color: var(--g-hot); }
    .sdq-combat-intro[data-calm="true"] .sdq-combat-intro__title { color: var(--g-parchment); }
    .sdq-combat-intro__body { margin: 0; color: var(--g-ash); }
    .sdq-combat-intro__go { justify-self: end; min-height: var(--g-touch, 44px); padding: 0 18px; border: 0; border-radius: var(--g-r-ctl, 4px); background: var(--g-parchment); color: var(--g-ink); font: 700 14px var(--g-font-body); cursor: pointer; }
    .sdq-combat-intro__go:focus-visible, .sdq-combat-intro__expand:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    .sdq-combat-intro { pointer-events: none; }
    .sdq-combat-intro button { pointer-events: auto; }
    .sdq-combat-intro__row { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 8px; }
    .sdq-combat-intro__expand { min-height: var(--g-touch, 44px); padding: 0 14px; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl, 4px); background: var(--g-stone); color: var(--g-bone); font: 600 14px var(--g-font-body); cursor: pointer; }
    .sdq-combat-intro[data-collapsed="true"] { width: auto; padding: 8px; gap: 0; }
    .sdq-combat-intro[data-collapsed="true"] .sdq-combat-intro__title, .sdq-combat-intro[data-collapsed="true"] .sdq-combat-intro__body { display: none; }
    .sdq-combat-intro:not([data-collapsed="true"]) .sdq-combat-intro__expand { display: none; }
    @media (prefers-reduced-motion: no-preference) { .sdq-combat-intro { animation: sdq-combat-in 260ms ease-out; } }
    @keyframes sdq-combat-in { from { opacity: 0; transform: translate(-50%, 12px); } to { opacity: 1; transform: translate(-50%, 0); } }
  `;
  document.head.append(style);
}

export interface CombatIntroOptions {
  /** Title in the display font; null for the calm version (empty canvas). */
  title: string | null;
  body: string;
  /** Runs once the card leaves ("Entendi", Esc or `close()`). */
  onClose?: () => void;
}

/**
 * First words of a quick mission (AD-114): what is burning and where to start. It teaches, so it stays until "Entendi"
 * or Esc (AD-190); taps pass through it, and a tap on the board folds it into "Ver dica de novo".
 */
export function showCombatIntro(host: HTMLElement, opts: CombatIntroOptions): HTMLElement {
  injectStyles();
  host.querySelector('[data-testid="combat-intro"]')?.remove();
  const root = document.createElement('section');
  root.className = 'sdq-combat-intro';
  root.setAttribute('role', 'status');
  root.setAttribute('data-testid', 'combat-intro');
  root.setAttribute('data-overlay-card', '');
  root.dataset.calm = String(opts.title == null);
  if (opts.title) {
    const title = document.createElement('h2');
    title.className = 'sdq-combat-intro__title';
    title.textContent = opts.title;
    root.append(title);
  }
  const body = document.createElement('p');
  body.className = 'sdq-combat-intro__body';
  body.textContent = opts.body;
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'sdq-combat-intro__go';
  go.setAttribute('data-testid', 'combat-intro-close');
  go.textContent = t('combat.close');
  const expand = document.createElement('button');
  expand.type = 'button';
  expand.className = 'sdq-combat-intro__expand';
  expand.setAttribute('data-testid', 'combat-intro-expand');
  expand.textContent = t('tips.reread');
  const row = document.createElement('div');
  row.className = 'sdq-combat-intro__row';
  row.append(expand, go);
  root.dataset.collapsed = 'false';
  let release: () => void = () => undefined;
  /* AD-190: a tap on the board means the player wants to act there: the card folds into "Ver dica de novo" instead of leaving */
  const onOutside = (event: Event): void => {
    if (!root.isConnected) {
      document.removeEventListener('pointerdown', onOutside, true);
      return;
    }
    const target = event.target as Node;
    if (root.contains(target)) return;
    if (target instanceof Element && target.closest('[data-overlay-card], .sdq-app-notice')) return;
    root.dataset.collapsed = 'true';
  };
  const close = (): void => {
    release();
    document.removeEventListener('pointerdown', onOutside, true);
    if (!root.isConnected) return;
    root.remove();
    opts.onClose?.();
  };
  go.addEventListener('click', close);
  expand.addEventListener('click', () => {
    root.dataset.collapsed = 'false';
  });
  root.append(body, row);
  host.append(root);
  release = closeOnEscape(root, close);
  document.addEventListener('pointerdown', onOutside, true);
  return root;
}
