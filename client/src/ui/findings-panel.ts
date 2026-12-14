import type { ArchitectureFinding } from '@sdq/shared';
import { findingText } from '@sdq/shared/judge/finding-texts';
import { getLocale } from '../i18n/locale';
import { t } from '../i18n/t';
import { runeForFinding } from '../runes/links';
import { readLinks } from '../runes/read-links';

export interface FindingsPanel {
  root: HTMLElement;
  sync(findings: ArchitectureFinding[]): void;
  setVisible(visible: boolean): void;
  /** In the canvas side panel the tab always exists, so an empty list says so instead of hiding. */
  setShowEmpty(show: boolean): void;
  destroy(): void;
}

export interface FindingsPanelOptions {
  /** "Mostrar no canvas": centres and selects the first node of the finding. */
  onShow?(nodeId: string): void;
  /** Component type of a node, so a finding can point to the rune sheet that fixes it. */
  typeOf?(nodeId: string): string | null | undefined;
}

function injectStyles(): void {
  if (document.getElementById('sdq-findings-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-findings-styles';
  style.textContent = `
    .sdq-findings {
      position: absolute;
      right: 12px;
      top: 72px;
      z-index: 22;
      width: min(320px, calc(100vw - 24px));
      max-height: min(40vh, 360px);
      overflow: auto;
      background: var(--sdq-bg-elevated);
      border: 1px solid var(--sdq-border);
      border-radius: 12px;
      padding: 10px 12px;
      box-shadow: var(--sdq-shadow);
      font-family: var(--g-font-body);
      font-size: 15px;
      color: var(--sdq-text);
    }
    .sdq-findings[hidden] { display: none !important; }
    .sdq-findings--inline {
      position: static;
      width: auto;
      max-height: none;
      margin: 12px 0;
      box-shadow: none;
    }
    .sdq-findings__title {
      font-weight: 700;
      margin: 0 0 8px;
      letter-spacing: 0;
      font-size: 12px;
      color: var(--sdq-text-subtle);
    }
    .sdq-findings__item {
      margin: 0;
      padding: 10px 0;
      border-bottom: 1px solid var(--g-line-iron);
      line-height: 1.4;
      list-style: none;
    }
    .sdq-findings__code {
      display: inline-block;
      font: 700 14px var(--g-font-body);
      color: var(--g-bone);
      margin-right: 8px;
    }
    .sdq-findings__item[data-severity="blocker"] .sdq-findings__code { color: var(--g-hot); }
    .sdq-findings__item[data-severity="major"] .sdq-findings__code { color: var(--g-warn); }
    .sdq-findings__sev { font: 600 12px var(--g-font-body); margin-left: 6px; color: var(--g-dust); }
    .sdq-findings__item[data-severity="blocker"] .sdq-findings__sev { color: var(--g-hot); }
    .sdq-findings__item[data-severity="major"] .sdq-findings__sev { color: var(--g-warn); }
    .sdq-findings__reason { display: block; margin-top: 4px; color: var(--g-ash); }
    .sdq-findings__show {
      margin-top: 8px; min-height: 36px; padding: 0 12px; background: var(--g-stone); color: var(--g-bone);
      border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); font: 600 14px var(--g-font-body); cursor: pointer;
    }
    .sdq-findings__show:hover { border-color: var(--g-arcane-hi); }
    .sdq-findings__empty { margin: 0; color: var(--g-ash); line-height: 1.45; }
  `;
  document.head.append(style);
}

export function mountFindingsPanel(container: HTMLElement, options: FindingsPanelOptions = {}): FindingsPanel {
  injectStyles();
  const root = document.createElement('aside');
  root.className = 'sdq-findings';
  root.setAttribute('data-testid', 'findings-panel');
  root.hidden = true;

  const title = document.createElement('h2');
  title.className = 'sdq-findings__title';
  title.textContent = t('findings.title');

  const list = document.createElement('div');
  list.setAttribute('data-testid', 'findings-list');
  const empty = document.createElement('p');
  empty.className = 'sdq-findings__empty';
  empty.setAttribute('data-testid', 'findings-empty');
  empty.hidden = true;

  root.append(title, list, empty);
  container.append(root);

  let visible = false;
  let hasFindings = false;
  let showEmpty = false;
  const applyVisibility = (): void => {
    root.hidden = !visible || (!hasFindings && !showEmpty);
    empty.hidden = hasFindings || !showEmpty;
  };

  return {
    root,
    setVisible(next) {
      visible = next;
      applyVisibility();
    },
    setShowEmpty(next) {
      showEmpty = next;
      applyVisibility();
    },
    sync(findings) {
      title.textContent = t('findings.title');
      empty.textContent = t('findings.empty');
      const locale = getLocale();
      list.replaceChildren();
      hasFindings = findings.length > 0;
      applyVisibility();
      for (const f of findings) {
        const item = document.createElement('div');
        item.className = 'sdq-findings__item';
        item.dataset.severity = f.severity;
        item.setAttribute('data-testid', `finding-${f.code}`);
        const code = document.createElement('span');
        code.className = 'sdq-findings__code';
        code.setAttribute('data-testid', `finding-title-${f.code}`);
        code.textContent = findingText(f.code, locale === 'en' ? 'en' : 'pt-BR').title;
        const sev = document.createElement('span');
        sev.className = 'sdq-findings__sev';
        sev.textContent = t(`findings.severity.${f.severity}`);
        const reason = document.createElement('span');
        reason.className = 'sdq-findings__reason';
        reason.textContent = locale === 'en' ? f.reasonEn : f.reasonPt;
        item.append(code, sev, reason);
        const target = f.nodeIds[0];
        const rune = runeForFinding(f.code, target ? options.typeOf?.(target) : null);
        const read = rune ? readLinks([rune], `finding-rune-${f.code}`) : null;
        if (read) item.append(read);
        if (options.onShow && target) {
          const show = document.createElement('button');
          show.type = 'button';
          show.className = 'sdq-findings__show';
          show.setAttribute('data-testid', `finding-show-${f.code}`);
          show.textContent = t('findings.show');
          show.addEventListener('click', () => options.onShow?.(target));
          item.append(show);
        }
        list.append(item);
      }
    },
    destroy() {
      root.remove();
    },
  };
}
