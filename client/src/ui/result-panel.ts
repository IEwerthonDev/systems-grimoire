import { contractScoreLine, createResultContract } from './result-contract';
import { formatUsd, type FeedbackItem, type JudgeResult, type ReqCoverageItem, type Verdict } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { getLocale } from '../i18n/locale';
import { purseScale } from './budget-purse';
import { uiIcon } from '../theme/runes';
import { runesIn } from '../runes/links';
import { readLinks } from '../runes/read-links';

export const VERDICT_LABELS: Record<Verdict, string> = {
  PASS: 'Aprovado',
  PARTIAL: 'Parcial',
  FAIL: 'Reprovado',
};

export const REQUIREMENT_STATUS_LABELS: Record<ReqCoverageItem['status'], string> = {
  covered: 'Coberto',
  partial: 'Parcial',
  missing: 'Faltando',
};

export const REQUIREMENT_TYPE_LABELS: Record<ReqCoverageItem['type'], string> = {
  functional: 'Funcional',
  nonFunctional: 'Não funcional',
};

export interface ResultPanelOptions {
  onOpenSessions?: () => void | Promise<void>;
  /** Primary action: next not-completed quest (hidden in the free lab or when unknown). */
  nextQuest?: { title: string; onSelect: () => void } | null;
  onBackToCanvas?: () => void | Promise<void>;
  onRetry?: () => void | Promise<void>;
  onOpenLibrary?: () => void | Promise<void>;
  /** Back to the canvas with an incident drill on this design (F4); absent in interview mode. */
  onIncident?: () => void | Promise<void>;
  /** Problem title shown above the verdict ("Encurtador de URL"). */
  problemTitle?: string;
}

export type ResultTab = 'summary' | 'critical' | 'improvements' | 'requirements' | 'debate';

export interface ResultPanel {
  root: HTMLElement;
  render(result: JudgeResult): void;
  isDetailsExpanded(): boolean;
  attachSection(section: HTMLElement): void;
  /** Inline save status/actions live here (no modal over the verdict). */
  saveSlot: HTMLElement;
  /** Progression box (F3); empty until the host fills it. */
  xpSlot: HTMLElement;
  /** Mission v2: seal, stars and the interviewer's questions (M-16). */
  missionSlot: HTMLElement;
  /** Right under the verdict header: one-off notices such as "level up". */
  noticeSlot: HTMLElement;
  /** Shows "Salvo nas suas Crônicas." after a successful save. */
  setSaved(saved: boolean): void;
  selectTab(tab: ResultTab): void;
}

export function getCollapsedSummary(result: JudgeResult): string {
  return result.judgeDebate.consensus || result.summary;
}

function injectResultStyles(root: HTMLElement): void {
  if (document.getElementById('sdq-result-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'sdq-result-styles';
  style.textContent = `
    .sdq-result {
      position: fixed;
      inset: 0;
      z-index: 20;
      overflow-y: auto;
      overscroll-behavior: contain;
      background: var(--g-abyss);
      color: var(--g-bone);
      font: 400 16px/1.5 var(--g-font-body);
      padding: calc(72px + env(safe-area-inset-top, 0px)) 24px 48px;
    }
    .sdq-result__wrap { max-width: 1240px; margin: 0 auto; display: grid; gap: 24px; }
    .sdq-result__heading { display: grid; gap: 2px; }
    .sdq-result__heading h1 { margin: 0; font: 700 40px/1.05 var(--g-font-display); }
    .sdq-result__heading p { margin: 0; color: var(--g-dust); font-size: 15px; }
    .sdq-result__grid { display: grid; grid-template-columns: 380px minmax(0, 1fr); gap: 32px; align-items: start; }
    .sdq-result__card {
      position: sticky;
      top: 0;
      display: grid;
      gap: 16px;
      padding: 24px;
      background: var(--g-crypt);
      border: 1px solid var(--g-line-gold);
      border-radius: var(--g-r-panel);
    }
    .sdq-result__corners { position: absolute; inset: 0; pointer-events: none; }
    .sdq-result__corners i {
      position: absolute; width: 16px; height: 16px;
      background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%23c8a15a' stroke-width='1.2'%3E%3Cpath d='M1 11V1h10'/%3E%3Cpath d='M4 4h2.5v2.5H4z' fill='%23c8a15a' transform='rotate(45 5.25 5.25)'/%3E%3C/svg%3E") center / 16px no-repeat;
    }
    .sdq-result__corners i:nth-child(1) { top: 0; left: 0; }
    .sdq-result__corners i:nth-child(2) { top: 0; right: 0; transform: scaleX(-1); }
    .sdq-result__corners i:nth-child(3) { bottom: 0; left: 0; transform: scaleY(-1); }
    .sdq-result__corners i:nth-child(4) { bottom: 0; right: 0; transform: scale(-1, -1); }
    .sdq-result__header { display: flex; align-items: center; gap: 16px; }
    .sdq-result__seal {
      width: 72px; height: 72px; flex: none; display: grid; place-items: center;
      border-radius: 50%; border: 2px solid currentColor; background: var(--g-abyss);
    }
    .sdq-result__seal svg { width: 36px; height: 36px; }
    .sdq-result__verdict { display: grid; gap: 2px; }
    .sdq-result__badge { font: 700 24px/1.1 var(--g-font-body); }
    .sdq-result__badge--pass, .sdq-result__header[data-verdict="PASS"] { color: var(--g-ok); }
    .sdq-result__badge--partial, .sdq-result__header[data-verdict="PARTIAL"] { color: var(--g-warn); }
    .sdq-result__badge--fail, .sdq-result__header[data-verdict="FAIL"] { color: var(--g-hot); }
    [data-testid="result-score"] { font: 600 40px/1 var(--g-font-mono); color: var(--g-bone); }
    .sdq-result__score-label { font-size: 18px; color: var(--g-dust); margin-left: 2px; }
    .sdq-result__judge-version { font: 400 12px/1.2 var(--g-font-mono); color: var(--g-dust); }
    .sdq-result__summary { margin: 0; font-size: 17px; line-height: 1.5; }
    .sdq-result__quote-by { margin: -10px 0 0; color: var(--g-dust); font-size: 13px; }
    .sdq-result__nav {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      grid-template-areas: "next next" "canvas retry" "links links";
    }
    .sdq-result__nav-primary, .sdq-result__nav-row { display: contents; }
    .sdq-result__nav .sdq-btn { width: 100%; white-space: normal; line-height: 1.2; text-align: center; }
    .sdq-result__nav [data-testid="result-nav-next"] { grid-area: next; min-height: 52px; font-size: 16px; }
    .sdq-result__nav [data-testid="result-nav-canvas"] { grid-area: canvas; }
    .sdq-result__nav [data-testid="result-nav-retry"] { grid-area: retry; }
    .sdq-result__links { grid-area: links; display: flex; flex-wrap: wrap; gap: 16px; }
    .sdq-result__links button {
      min-height: var(--g-touch); padding: 0; background: none; border: 0;
      color: var(--g-arcane); font: 500 15px var(--g-font-body); text-decoration: underline;
      text-underline-offset: 3px; cursor: pointer;
    }
    .sdq-result__links button:hover { color: var(--g-arcane-hi); }
    .sdq-result__saved { margin: 0; display: flex; align-items: center; gap: 8px; color: var(--g-ok); font-size: 14px; }
    .sdq-result__saved[hidden] { display: none; }
    .sdq-result__feature-slot:empty { display: none; }
    .sdq-result__notice-slot:empty { display: none; }
    .sdq-result__notice-slot { margin-top: 16px; }
    .sdq-result__feature-slot { padding-top: 16px; margin-top: 16px; border-top: 1px solid var(--g-line-iron); }
    .sdq-result__budget { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; align-items: center; gap: 4px 10px; }
    .sdq-result__budget svg { width: 18px; height: 18px; color: var(--g-unique); }
    .sdq-result__budget-bar { position: relative; height: 6px; border-radius: 3px; background: var(--g-stone-hi); }
    .sdq-result__budget-fill { position: absolute; inset: 0 auto 0 0; border-radius: 3px; background: var(--g-ok); }
    .sdq-result__budget[data-state="near"] .sdq-result__budget-fill { background: var(--g-warn); }
    .sdq-result__budget[data-state="over"] .sdq-result__budget-fill { background: var(--g-hot); }
    .sdq-result__budget-tick { position: absolute; top: -3px; bottom: -3px; width: 2px; background: var(--g-bone); }
    .sdq-result__budget-value { font: 600 14px var(--g-font-mono); color: var(--g-bone); white-space: nowrap; }
    .sdq-result__budget-note { grid-column: 2 / -1; margin: 0; font-size: 14px; color: var(--g-ash); }
    .sdq-result__budget[data-state="over"] .sdq-result__budget-note { color: var(--g-hot); }
    .sdq-result__main {
      background: var(--g-crypt);
      border: 1px solid var(--g-line-iron);
      border-radius: var(--g-r-panel);
      min-width: 0;
    }
    .sdq-result__tabs { display: flex; gap: 4px; padding: 0 12px; border-bottom: 1px solid var(--g-line-iron); overflow-x: auto; scrollbar-width: none; }
    .sdq-result__tab {
      flex: none; min-height: var(--g-touch); padding: 0 12px; background: none; border: 0;
      border-bottom: 2px solid transparent; color: var(--g-ash); font: 700 15px var(--g-font-body);
      cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
    }
    .sdq-result__tab:hover { color: var(--g-bone); }
    .sdq-result__tab[aria-selected="true"] { color: var(--g-bone); border-bottom-color: var(--g-arcane); }
    .sdq-result__count { font: 600 12px var(--g-font-mono); color: var(--g-dust); }
    .sdq-result__tab[data-tab="critical"] .sdq-result__count[data-n]:not([data-n="0"]) { color: var(--g-hot); }
    .sdq-result__details { padding: 20px 24px 24px; display: block; }
    .sdq-result__panel[hidden] { display: none; }
    .sdq-result__section { display: grid; gap: 0; margin: 0 0 20px; }
    .sdq-result__section-title { margin: 0 0 8px; padding-bottom: 8px; font: 700 17px/1.25 var(--g-font-body); border-bottom: 1px solid var(--g-line-iron); }
    .sdq-result__item { padding: 14px 0; border-bottom: 1px solid var(--g-line-iron); display: grid; gap: 4px; }
    .sdq-result__item:last-child { border-bottom: 0; }
    .sdq-result__item-title { margin: 0; font: 700 16px/1.3 var(--g-font-body); }
    .sdq-result__item-body { margin: 0; color: var(--g-ash); font-size: 15px; }
    .sdq-result__item-meta { margin: 0; color: var(--g-ash); font-size: 14px; }
    .sdq-result__empty { margin: 8px 0; color: var(--g-dust); }
    .sdq-result__next-step { display: grid; gap: 4px; margin: 0 0 20px; padding: 14px 16px; background: var(--g-stone); border-radius: var(--g-r-panel); }
    .sdq-result__next-step-label { font: 700 17px var(--g-font-body); color: var(--g-bone); }
    .sdq-result__scale { margin: 0 0 20px; display: grid; gap: 4px; }
    .sdq-result__scale-label { font: 700 17px var(--g-font-body); }
    .sdq-result__scale-body { margin: 0; color: var(--g-ash); }
    .sdq-result__coverage { width: 100%; border-collapse: collapse; font-size: 14px; }
    .sdq-result__coverage th, .sdq-result__coverage td { text-align: left; padding: 8px; border-bottom: 1px solid var(--g-line-iron); vertical-align: top; }
    .sdq-result__coverage th { color: var(--g-dust); font-weight: 500; }
    .sdq-result__debate-block { padding: 12px 0; border-bottom: 1px solid var(--g-line-iron); }
    .sdq-result__debate-label { font-weight: 700; }
    .sdq-result__details-toggle { display: none; }
    .sdq-result .sdq-findings--inline { margin: 0; }
    @media (max-width: 900px) {
      .sdq-result { padding: calc(64px + env(safe-area-inset-top, 0px)) 12px calc(96px + env(safe-area-inset-bottom, 0px)); }
      .sdq-result__heading h1 { font-size: 32px; }
      .sdq-result__grid { grid-template-columns: 1fr; gap: 16px; }
      .sdq-result__card { position: relative; padding: 18px; }
      .sdq-result__details { padding: 16px; overflow-x: auto; }
      .sdq-result__nav { grid-template-areas: "retry retry" "links links"; }
      .sdq-result__nav-primary {
        position: fixed; left: 0; right: 0; bottom: 0; z-index: 22;
        display: grid; grid-template-columns: 1fr 1.4fr; gap: 8px;
        padding: 8px 12px calc(8px + env(safe-area-inset-bottom, 0px));
        background: var(--g-crypt); border-top: 1px solid var(--g-line-iron);
      }
      .sdq-result__nav-primary > .sdq-btn { grid-area: auto !important; min-height: var(--g-touch); font-size: 15px; }
    }
  `;
  root.append(style);
}

function verdictBadgeClass(verdict: Verdict): string {
  return `sdq-result__badge sdq-result__badge--${verdict.toLowerCase()}`;
}

function createFeedbackItems(
  items: FeedbackItem[],
  sectionTestId: string,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'sdq-result__section';
  section.setAttribute('data-testid', sectionTestId);

  if (items.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'sdq-result__empty';
    empty.textContent = t('result.emptySection');
    section.append(empty);
    return section;
  }

  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'sdq-result__item';

    const title = document.createElement('h4');
    title.className = 'sdq-result__item-title';
    title.textContent = item.title;

    card.append(title);
    const norm = (v: string): string => v.trim().replace(/[.!]+$/, '').toLowerCase();
    const sameText = norm(item.explanation) === norm(item.title);
    if (item.explanation.trim() && !sameText) {
      const explanation = document.createElement('p');
      explanation.className = 'sdq-result__item-body';
      explanation.textContent = item.explanation;
      card.append(explanation);
    }

    if (item.howToImprove || item.whyItMatters) {
      if (item.howToImprove) {
        const how = document.createElement('p');
        how.className = 'sdq-result__item-meta';
        how.setAttribute('data-testid', 'result-improvement-how');
        how.textContent = tReplace('result.howToImprove', { text: item.howToImprove });
        card.append(how);
      }

      if (item.whyItMatters) {
        const why = document.createElement('p');
        why.className = 'sdq-result__item-meta';
        why.setAttribute('data-testid', 'result-improvement-why');
        why.textContent = tReplace('result.why', { text: item.whyItMatters });
        card.append(why);
      }
    }

    const read = readLinks(runesIn(item.relatedComponents), 'result-item-runes');
    if (read) card.append(read);

    section.append(card);
  }

  return section;
}

function createRequirementCoverage(items: ReqCoverageItem[]): HTMLElement {
  const section = document.createElement('section');
  section.className = 'sdq-result__section';
  section.setAttribute('data-testid', 'result-requirement-coverage');

  if (items.length === 0) {
    return section;
  }

  const title = document.createElement('h3');
  title.className = 'sdq-result__section-title';
  title.textContent = t('coverage.title');

  const table = document.createElement('table');
  table.className = 'sdq-result__coverage';

  const head = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const key of ['coverage.colRequirement', 'coverage.colType', 'coverage.colStatus', 'coverage.colExplanation']) {
    const th = document.createElement('th');
    th.textContent = t(key);
    headRow.append(th);
  }
  head.append(headRow);
  const tbody = document.createElement('tbody');
  table.append(head, tbody);

  for (const item of items) {
    const row = document.createElement('tr');

    const requirementCell = document.createElement('td');
    requirementCell.textContent = item.requirement;

    const typeCell = document.createElement('td');
    typeCell.textContent = t(`coverage.${item.type}`);

    const statusCell = document.createElement('td');
    statusCell.textContent = t(`coverage.${item.status}`);

    const explanationCell = document.createElement('td');
    explanationCell.textContent = item.explanation;

    row.append(requirementCell, typeCell, statusCell, explanationCell);
    tbody.append(row);
  }

  section.append(title, table);
  return section;
}

function createDebateSection(result: JudgeResult): HTMLElement {
  const section = document.createElement('section');
  section.className = 'sdq-result__section';
  section.setAttribute('data-testid', 'result-debate');

  const title = document.createElement('h3');
  title.className = 'sdq-result__section-title';
  title.textContent = t('result.debate');

  const blocks: Array<{ testId: string; label: string; text: string }> = [
    { testId: 'result-debate-rigorous', label: t('result.judgeRigorous'), text: result.judgeDebate.rigorous },
    { testId: 'result-debate-pragmatic', label: t('result.judgePragmatic'), text: result.judgeDebate.pragmatic },
    { testId: 'result-debate-consensus', label: t('result.consensus'), text: result.judgeDebate.consensus },
  ];

  for (const block of blocks) {
    const wrapper = document.createElement('div');
    wrapper.className = 'sdq-result__debate-block';
    wrapper.setAttribute('data-testid', block.testId);

    const label = document.createElement('span');
    label.className = 'sdq-result__debate-label';
    label.textContent = block.label;

    const body = document.createElement('p');
    body.className = 'sdq-result__item-body';
    body.textContent = block.text;

    wrapper.append(label, body);
    section.append(wrapper);
  }

  return section;
}

const SEAL_PATH: Record<Verdict, string> = {
  PASS: '<path d="M6 12.5l4 4 8-9"/>',
  PARTIAL: '<path d="M6 12h12"/>',
  FAIL: '<path d="M7 7l10 10M17 7L7 17"/>',
};

function sealIcon(verdict: Verdict): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = SEAL_PATH[verdict];
  return svg;
}

function navButton(testId: string, primary = false): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = primary ? 'sdq-btn sdq-btn--primary' : 'sdq-btn';
  btn.setAttribute('data-testid', testId);
  return btn;
}

export function mountResultPanel(
  container: HTMLElement,
  result: JudgeResult,
  options: ResultPanelOptions,
): ResultPanel {
  injectResultStyles(document.head);

  let currentResult = result;
  let selectedTab: ResultTab = 'summary';

  const panel = document.createElement('div');
  panel.className = 'sdq-result';
  panel.setAttribute('data-testid', 'judge-sidebar');
  const wrap = document.createElement('div');
  wrap.className = 'sdq-result__wrap';

  const heading = document.createElement('header');
  heading.className = 'sdq-result__heading';
  const h1 = document.createElement('h1');
  h1.setAttribute('data-testid', 'result-title');
  const sub = document.createElement('p');
  heading.append(h1, sub);

  const grid = document.createElement('div');
  grid.className = 'sdq-result__grid';

  const card = document.createElement('section');
  card.className = 'sdq-result__card';
  card.setAttribute('data-testid', 'result-panel');
  const corners = document.createElement('span');
  corners.className = 'sdq-result__corners';
  corners.setAttribute('aria-hidden', 'true');
  corners.append(...[0, 1, 2, 3].map(() => document.createElement('i')));

  const header = document.createElement('div');
  header.className = 'sdq-result__header';
  const seal = document.createElement('div');
  seal.className = 'sdq-result__seal';
  const verdictBox = document.createElement('div');
  verdictBox.className = 'sdq-result__verdict';
  const badge = document.createElement('span');
  badge.setAttribute('data-testid', 'result-verdict-badge');
  const score = document.createElement('div');
  score.setAttribute('data-testid', 'result-score');
  const judgeVersion = document.createElement('span');
  judgeVersion.className = 'sdq-result__judge-version';
  judgeVersion.setAttribute('data-testid', 'result-judge-version');
  verdictBox.append(badge, score, judgeVersion);
  header.append(seal, verdictBox);

  const summary = document.createElement('p');
  summary.className = 'sdq-result__summary';
  summary.setAttribute('data-testid', 'result-summary');
  const quoteBy = document.createElement('p');
  quoteBy.className = 'sdq-result__quote-by';

  const saveSlot = document.createElement('div');
  saveSlot.className = 'sdq-result__save';
  saveSlot.setAttribute('data-testid', 'result-save-slot');
  const saved = document.createElement('p');
  saved.className = 'sdq-result__saved';
  saved.setAttribute('data-testid', 'result-saved');
  saved.setAttribute('role', 'status');
  saved.hidden = true;

  const nav = document.createElement('nav');
  nav.className = 'sdq-result__nav';
  const navPrimary = document.createElement('div');
  navPrimary.className = 'sdq-result__nav-primary';
  const nextBtn = navButton('result-nav-next', true);
  const canvasBtn = navButton('result-nav-canvas');
  const retryBtn = navButton('result-nav-retry');
  const navRow = document.createElement('div');
  navRow.className = 'sdq-result__nav-row';
  const links = document.createElement('div');
  links.className = 'sdq-result__links';
  const libraryLink = document.createElement('button');
  libraryLink.type = 'button';
  libraryLink.setAttribute('data-testid', 'result-nav-library');
  const sessionsBtn = document.createElement('button');
  sessionsBtn.type = 'button';
  sessionsBtn.className = 'sdq-result__sessions-btn';
  sessionsBtn.setAttribute('data-testid', 'result-open-sessions');
  sessionsBtn.hidden = !options.onOpenSessions;
  sessionsBtn.addEventListener('click', () => {
    void options.onOpenSessions?.();
  });
  const incidentLink = document.createElement('button');
  incidentLink.type = 'button';
  incidentLink.setAttribute('data-testid', 'result-incident');
  incidentLink.className = libraryLink.className;
  incidentLink.hidden = !options.onIncident;
  incidentLink.addEventListener('click', () => void options.onIncident?.());
  links.append(libraryLink, sessionsBtn, incidentLink);

  if (options.nextQuest) {
    const next = options.nextQuest;
    nextBtn.addEventListener('click', () => next.onSelect());
    navPrimary.append(canvasBtn, nextBtn);
    navRow.append(retryBtn);
  } else {
    nextBtn.hidden = true;
    navPrimary.append(nextBtn);
    navRow.append(canvasBtn, retryBtn);
  }
  canvasBtn.hidden = !options.onBackToCanvas;
  retryBtn.hidden = !options.onRetry;
  libraryLink.hidden = !options.onOpenLibrary;
  canvasBtn.addEventListener('click', () => void options.onBackToCanvas?.());
  retryBtn.addEventListener('click', () => void options.onRetry?.());
  libraryLink.addEventListener('click', () => void options.onOpenLibrary?.());
  nav.append(navPrimary, navRow, links);

  /* Slots for the next features (XP, cost cap); empty until they ship. */
  const xpSlot = document.createElement('div');
  xpSlot.className = 'sdq-result__feature-slot';
  xpSlot.setAttribute('data-testid', 'result-xp');
  const budgetSlot = document.createElement('div');
  budgetSlot.className = 'sdq-result__feature-slot';
  budgetSlot.setAttribute('data-testid', 'result-budget');

  const missionSlot = document.createElement('div');
  missionSlot.className = 'sdq-result__feature-slot';
  missionSlot.setAttribute('data-testid', 'result-mission');

  const noticeSlot = document.createElement('div');
  noticeSlot.className = 'sdq-result__notice-slot';
  card.append(corners, header, noticeSlot, summary, quoteBy, saved, saveSlot, nav, xpSlot, missionSlot, budgetSlot);

  const main = document.createElement('section');
  main.className = 'sdq-result__main';
  const tablist = document.createElement('div');
  tablist.className = 'sdq-result__tabs';
  tablist.setAttribute('role', 'tablist');
  const details = document.createElement('div');
  details.className = 'sdq-result__details sdq-result__details--expanded';
  details.setAttribute('data-testid', 'result-details');
  details.setAttribute('role', 'tabpanel');
  const detailsToggle = document.createElement('button');
  detailsToggle.type = 'button';
  detailsToggle.className = 'sdq-result__details-toggle';
  detailsToggle.setAttribute('data-testid', 'result-details-toggle');
  detailsToggle.hidden = true;
  main.append(tablist, details);

  const nextStep = document.createElement('div');
  nextStep.className = 'sdq-result__next-step';
  nextStep.setAttribute('data-testid', 'result-next-step');
  const scaleBlock = document.createElement('section');
  scaleBlock.className = 'sdq-result__scale';
  scaleBlock.setAttribute('data-testid', 'result-scale');
  scaleBlock.hidden = true;

  const TABS: ResultTab[] = ['summary', 'critical', 'improvements', 'requirements', 'debate'];
  const tabButtons = new Map<ResultTab, HTMLButtonElement>();
  const panels = new Map<ResultTab, HTMLElement>();
  for (const tab of TABS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sdq-result__tab';
    btn.dataset.tab = tab;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('data-testid', `result-tab-${tab}`);
    btn.addEventListener('click', () => selectTab(tab));
    btn.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      ev.preventDefault();
      const i = TABS.indexOf(tab);
      const nextTab = TABS[(i + (ev.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length]!;
      selectTab(nextTab);
      tabButtons.get(nextTab)?.focus();
    });
    tabButtons.set(tab, btn);
    tablist.append(btn);
    const pane = document.createElement('div');
    pane.className = 'sdq-result__panel';
    pane.dataset.tab = tab;
    panels.set(tab, pane);
    details.append(pane);
  }

  grid.append(card, main);
  wrap.append(heading, grid);
  panel.append(wrap);
  container.append(panel);

  const selectTab = (tab: ResultTab): void => {
    selectedTab = tab;
    for (const [id, btn] of tabButtons) {
      btn.setAttribute('aria-selected', String(id === tab));
      btn.tabIndex = id === tab ? 0 : -1;
      panels.get(id)!.hidden = id !== tab;
    }
  };

  const applyLabels = (): void => {
    h1.textContent = t('result.title');
    sub.textContent = options.problemTitle ?? '';
    sub.hidden = !options.problemTitle;
    quoteBy.textContent = t('result.quoteBy');
    nextBtn.textContent = options.nextQuest
      ? tReplace('result.nav.next', { title: options.nextQuest.title })
      : '';
    canvasBtn.textContent = t('result.nav.canvas');
    retryBtn.textContent = t('result.nav.retry');
    libraryLink.textContent = t('result.nav.library');
    sessionsBtn.textContent = t('result.nav.sessions');
    incidentLink.textContent = t('result.incident');
    saved.textContent = t('result.saved');
    tablist.setAttribute('aria-label', t('result.title'));
  };

  const renderHeader = (): void => {
    header.dataset.verdict = currentResult.verdict;
    seal.replaceChildren(sealIcon(currentResult.verdict));
    badge.className = verdictBadgeClass(currentResult.verdict);
    badge.textContent = t(`verdict.${currentResult.verdict}`);
    const scoreValue = document.createElement('span');
    scoreValue.textContent = String(currentResult.score);
    const scoreLabel = document.createElement('span');
    scoreLabel.className = 'sdq-result__score-label';
    scoreLabel.textContent = '/100';
    score.replaceChildren(scoreValue, scoreLabel);
    // AD-129: which criterion gave this score; results saved before v2 have no version and keep their score.
    const version = currentResult.judgeVersion;
    judgeVersion.textContent = version ? tReplace('result.judgeVersion', { n: version }) : t('result.judgeVersionLegacy');
    judgeVersion.dataset.version = String(version ?? 1);
    summary.textContent = getCollapsedSummary(currentResult);
    const nextStepLabel = document.createElement('span');
    nextStepLabel.className = 'sdq-result__next-step-label';
    nextStepLabel.textContent = t('result.nextStep');
    const nextStepText = document.createElement('span');
    nextStepText.textContent = currentResult.nextStep;
    nextStep.replaceChildren(nextStepLabel, nextStepText);
    renderBudget();

    const narrative = currentResult.scaleNarrative?.trim() ?? '';
    if (narrative.length > 0) {
      scaleBlock.hidden = false;
      scaleBlock.replaceChildren();
      const scaleLabel = document.createElement('span');
      scaleLabel.className = 'sdq-result__scale-label';
      scaleLabel.textContent = t('result.scale');
      const scaleBody = document.createElement('p');
      scaleBody.className = 'sdq-result__scale-body';
      scaleBody.setAttribute('data-testid', 'result-scale-narrative');
      scaleBody.textContent = narrative;
      scaleBlock.append(scaleLabel, scaleBody);
    } else {
      scaleBlock.hidden = true;
      scaleBlock.replaceChildren();
    }
  };

  const renderBudget = (): void => {
    const b = currentResult.budget;
    budgetSlot.replaceChildren();
    if (!b) return;
    const locale = getLocale();
    const row = document.createElement('div');
    row.className = 'sdq-result__budget';
    row.dataset.state = b.status;
    row.setAttribute('data-testid', 'result-budget-line');
    const bar = document.createElement('span');
    bar.className = 'sdq-result__budget-bar';
    bar.setAttribute('aria-hidden', 'true');
    const { fillPct, tickPct } = purseScale(b);
    const fill = document.createElement('span');
    fill.className = 'sdq-result__budget-fill';
    fill.style.width = `${fillPct}%`;
    const tick = document.createElement('span');
    tick.className = 'sdq-result__budget-tick';
    tick.style.left = `${tickPct}%`;
    bar.append(fill, tick);
    const value = document.createElement('span');
    value.className = 'sdq-result__budget-value';
    value.textContent = `${formatUsd(b.costUsd, locale)} / ${formatUsd(b.capUsd, locale)}`;
    const note = document.createElement('p');
    note.className = 'sdq-result__budget-note';
    const parts = [t('budget.result.title'), t(`budget.result.${b.status}`)];
    if (b.penalty > 0) parts.push(t('budget.result.penalty').replace('{n}', String(b.penalty)));
    else if (b.status === 'over' && b.enforcement === 'hard') parts.push(t('budget.result.hard'));
    if (b.capacityOk === false) parts.push(t('budget.purse.capacity'));
    note.textContent = parts.join(' · ');
    row.append(uiIcon('coin'), bar, value, note);
    budgetSlot.append(row);
  };

  const titled = (section: HTMLElement, key: string): HTMLElement => {
    const title = document.createElement('h3');
    title.className = 'sdq-result__section-title';
    title.textContent = t(key);
    section.prepend(title);
    return section;
  };

  const renderDetails = (): void => {
    const counts: Partial<Record<ResultTab, number>> = {
      critical: currentResult.criticalIssues.length,
      improvements: currentResult.improvements.length,
    };
    const caveats = currentResult.verdict === 'PASS';
    const labels: Record<ResultTab, string> = {
      summary: t('result.tab.summary'),
      critical: t(caveats ? 'result.tab.caveats' : 'result.tab.critical'),
      improvements: t('result.tab.improvements'),
      requirements: t('result.tab.requirements'),
      debate: t('result.tab.debate'),
    };
    for (const [id, btn] of tabButtons) {
      const label = document.createElement('span');
      label.textContent = labels[id];
      btn.replaceChildren(label);
      const n = counts[id];
      if (n != null) {
        const count = document.createElement('span');
        count.className = 'sdq-result__count';
        count.dataset.n = String(n);
        count.textContent = String(n);
        btn.append(count);
      }
    }
    panels.get('summary')!.replaceChildren(
      nextStep,
      ...(currentResult.contract ? [contractScoreLine(currentResult.contract, 'result-contract-summary')] : []),
      scaleBlock,
      titled(createFeedbackItems(currentResult.strengths, 'result-strengths'), 'result.strengths'),
    );
    panels.get('critical')!.replaceChildren(
      titled(createFeedbackItems(currentResult.criticalIssues, 'result-critical-issues'), caveats ? 'result.caveats' : 'result.critical'),
    );
    panels.get('improvements')!.replaceChildren(
      titled(createFeedbackItems(currentResult.improvements, 'result-improvements'), 'result.improvements'),
    );
    const coverage = currentResult.contract ? createResultContract(currentResult.contract) : createRequirementCoverage(currentResult.requirementCoverage);
    if (!coverage.firstChild) {
      const empty = document.createElement('p');
      empty.className = 'sdq-result__empty';
      empty.textContent = t('result.emptySection');
      coverage.append(empty);
    }
    panels.get('requirements')!.replaceChildren(coverage);
    panels.get('debate')!.replaceChildren(createDebateSection(currentResult));
    selectTab(selectedTab);
  };

  applyLabels();
  renderHeader();
  renderDetails();

  return {
    root: panel,
    saveSlot,
    xpSlot,
    missionSlot,
    noticeSlot,
    render(nextResult: JudgeResult) {
      currentResult = nextResult;
      renderHeader();
      renderDetails();
    },
    isDetailsExpanded() {
      return true;
    },
    attachSection(section: HTMLElement) {
      const pane = panels.get('summary')!;
      if (section.parentElement !== pane) {
        pane.prepend(section);
      }
    },
    setSaved(value: boolean) {
      saved.hidden = !value;
    },
    selectTab,
  };
}
