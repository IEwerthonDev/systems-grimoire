import type { ArchitectureGraph, CanvasNote } from '@sdq/shared';
import { t } from '../i18n/t';
import { showAppNotice } from '../ui/app-notice';
import { shareDesign } from './share-design';
import { publishShortLink, type PublishResult } from './short-link';

export interface ShareButtonOptions {
  /** Onde o aviso com o link aparece (a casca do canvas). */
  host: HTMLElement;
  problemId: string;
  getGraph: () => ArchitectureGraph;
  getTitle?: () => string | undefined;
  getNotes?: () => CanvasNote[] | undefined;
  publish?: (input: Parameters<typeof publishShortLink>[0]) => Promise<PublishResult>;
  copyText?: (text: string) => Promise<void>;
}

async function defaultCopy(text: string): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
  await navigator.clipboard.writeText(text);
}

function linkBody(url: string, copy: (text: string) => Promise<void>): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;align-items:center;';
  const field = document.createElement('input');
  field.type = 'text';
  field.readOnly = true;
  field.value = url;
  field.className = 'sdq-share-link-field';
  field.setAttribute('data-testid', 'share-link-field');
  field.setAttribute('aria-label', t('shareLink.field'));
  field.style.cssText = 'flex:1 1 180px;min-width:0;min-height:44px;box-sizing:border-box;font:inherit;padding:0 8px;';
  field.addEventListener('focus', () => field.select());
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sdq-btn sdq-btn--primary';
  button.setAttribute('data-testid', 'share-link-copy');
  button.textContent = t('shareLink.copy');
  button.addEventListener('click', () => {
    void copy(url).then(
      () => {
        button.textContent = t('shareLink.copied');
      },
      () => {
        field.focus();
        field.select();
      },
    );
  });
  wrap.append(field, button);
  return wrap;
}

/**
 * "Compartilhar" do canvas (AD-125): publica o desenho e mostra o link curto `/d/<slug>` (com prévia nas
 * redes) para copiar. Sem servidor ou com erro, cai no link por hash de antes (`#sdq1.…`).
 */
export function wireShareButton(button: HTMLButtonElement, options: ShareButtonOptions): void {
  const copy = options.copyText ?? defaultCopy;
  const publish = options.publish ?? publishShortLink;
  const clearNotices = (): void => {
    for (const id of ['share-link-ready', 'share-copy-failed']) options.host.querySelector(`[data-testid="${id}"]`)?.remove();
  };
  button.addEventListener('click', () => {
    if (button.getAttribute('aria-busy') === 'true') return;
    button.setAttribute('aria-busy', 'true');
    button.textContent = t('shareLink.publishing');
    void publish({ problemId: options.problemId, graph: options.getGraph(), title: options.getTitle?.(), notes: options.getNotes?.() })
      .then(async (result) => {
        clearNotices();
        if (result.ok) {
          showAppNotice(options.host, t('shareLink.ready'), { testId: 'share-link-ready', closeLabel: t('notice.close'), body: linkBody(result.url, copy) });
          return;
        }
        await shareDesign({
          problemId: options.problemId,
          graph: options.getGraph(),
          copyText: async () => {
            throw new Error('show the link instead');
          },
          onCopyFailed: (href) => {
            showAppNotice(options.host, t('shareLink.fallback'), { testId: 'share-copy-failed', closeLabel: t('notice.close'), body: linkBody(href, copy) });
          },
          onOversized: (_json, message) => {
            showAppNotice(options.host, message, { testId: 'share-oversized', closeLabel: t('notice.close'), autoHide: true });
          },
        });
      })
      .finally(() => {
        button.removeAttribute('aria-busy');
        button.textContent = t('share.cta');
      });
  });
}
