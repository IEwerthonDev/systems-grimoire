import { hideAfterReading } from './reading-time';
import { closeOnEscape, rememberTip, tipClosed } from './teaching-card';

const STYLE_ID = 'sdq-app-notice-styles';

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) {
    return;
  }
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .sdq-app-notice {
      position: fixed;
      top: calc(16px + env(safe-area-inset-top, 0px));
      left: 50%;
      transform: translateX(-50%);
      z-index: 60;
      display: flex;
      gap: 12px;
      align-items: flex-start;
      max-width: min(480px, calc(100vw - 24px));
      padding: 12px 16px;
      border-radius: var(--sdq-radius-sm, 6px);
      background: var(--sdq-bg-elevated);
      border: 1px solid var(--sdq-border);
      color: var(--sdq-text);
      font: 500 13px var(--sdq-font, system-ui, sans-serif);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    }
    html.sdq-cv-on .sdq-app-notice[data-teach="true"]:not(.sdq-app-notice--canvas) {
      top: calc(var(--cv-top, 0px) + var(--cv-hud, 0px) + 12px);
    }
    .sdq-app-notice__body { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .sdq-app-notice__close {
      background: none; border: 0; color: inherit; cursor: pointer;
      font-size: 16px; line-height: 1; min-width: 32px; min-height: 32px;
    }
  `;
  document.head.append(style);
}

export interface AppNoticeOptions {
  testId?: string;
  closeLabel?: string;
  /** A notice that does not teach ("Link copiado"): leaves after time to read it, paused under pointer or focus (AD-190). */
  autoHide?: boolean;
  /** A notice that teaches (a recado): stays until closed, closes on Esc and can be read again (AD-190). */
  teach?: boolean;
  body?: HTMLElement;
}

export function showAppNotice(
  host: HTMLElement,
  message: string,
  options: AppNoticeOptions = {},
): HTMLElement {
  ensureStyles();
  const notice = document.createElement('div');
  notice.className = 'sdq-app-notice';
  notice.setAttribute('role', 'status');
  notice.setAttribute('data-testid', options.testId ?? 'app-notice');
  const body = document.createElement('div');
  body.className = 'sdq-app-notice__body';
  body.textContent = message;
  if (options.body) {
    body.append(options.body);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'sdq-app-notice__close';
  close.textContent = '×';
  close.setAttribute('aria-label', options.closeLabel ?? 'Close');
  let release: () => void = () => undefined;
  const testId = options.testId ?? 'app-notice';
  close.addEventListener('click', () => {
    release();
    notice.remove();
    if (options.teach) tipClosed(testId);
  });
  notice.append(body, close);
  host.append(notice);
  if (options.teach) {
    notice.dataset.teach = 'true';
    /* two teaching cards never cover each other on a short screen: the one already open folds into its button */
    const mine = notice.getBoundingClientRect();
    for (const card of document.querySelectorAll<HTMLElement>('[data-overlay-card][data-collapsed="false"]')) {
      const r = card.getBoundingClientRect();
      if (r.width > 0 && mine.width > 0 && r.left < mine.right && mine.left < r.right && r.top < mine.bottom && mine.top < r.bottom) card.dataset.collapsed = 'true';
    }
    release = closeOnEscape(notice, () => close.click());
    rememberTip(testId, notice, () => (host.isConnected ? showAppNotice(host, message, options) : null));
  } else if (options.autoHide) {
    hideAfterReading(notice, `${message} ${options.body?.textContent ?? ''}`);
  }
  return notice;
}
