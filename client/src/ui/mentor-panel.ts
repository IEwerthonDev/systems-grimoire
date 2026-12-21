import type { ComponentType } from '@sdq/shared';
import { runeForFinding } from '../runes/links';
import { readLinks } from '../runes/read-links';
import type { ArchitectureFinding, MentorAction, MentorInput, MentorResult } from '@sdq/shared';
import { MENTOR_ACTIONS } from '@sdq/shared';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { classifyMentorError, describeMentorError, renderMentorError } from '../mentor/mentor-error';
import { PROVIDERS } from '../mentor/byok/providers';
import { t } from '../i18n/t';
import { askMentor } from '../mentor/mentor-api';
import { askOwnModel } from '../mentor/byok/own-model-mentor';
import { mountVault } from '../mentor/byok/vault-client';
import { renderLightMarkdown } from './light-markdown';
import { getGraph } from '../session/session-store';

export interface MentorPanel {
  root: HTMLElement;
  fab: HTMLButtonElement;
  backdrop: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  setVisible(visible: boolean): void;
  /** Same route as the action buttons: the player's own model when the vault is active (AD-042). */
  ask(input: MentorInput): Promise<MentorResult>;
  /** O modelo do jogador quando o cofre está destravado (o entrevistador usa o mesmo, AD-183). */
  ownModel(): { ask(prompt: string): Promise<string>; model: string | null } | null;
  /** AD-191: opens and asks the hint action, the same as its button. Only runs when the player asks. */
  askHint(): void;
  destroy(): void;
}

export interface MountMentorPanelOptions {
  getFindings(): ArchitectureFinding[];
  askMentorFn?: typeof askMentor;
  onOpen?: () => void;
  mountVaultFn?: typeof mountVault;
  getProblemBrief?: () => string | undefined;
  getBudget?: () => MentorInput['budget'] | undefined;
  /** Requirements contract and mission goals sent with each request (C6). */
  getContext?: () => Pick<MentorInput, 'requirements' | 'goals' | 'pitfalls'>;
  /** The player asked the mentor: it counts as a hint (blocks the `unaided` achievement). */
  onAsk?: () => void;
  /** AD-191: the hint from the game's own rules, shown when the AI fails or hits the limit. */
  ruleHint?: () => string | null;
}

const ACTION_KEYS: Record<MentorAction, string> = {
  evaluate: 'mentor.evaluate',
  hint: 'mentor.hint',
  bottlenecks: 'mentor.bottlenecks',
  improve: 'mentor.improve',
  missing: 'mentor.missing',
  postmortem: 'postmortem.review',
};

function injectStyles(): void {
  if (document.getElementById('sdq-mentor-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-mentor-styles';
  style.textContent = `
    .sdq-mentor-backdrop {
      display: none;
      position: fixed;
      inset: 0;
      z-index: 21;
      background: color-mix(in srgb, var(--g-abyss) 45%, transparent);
    }
    .sdq-mentor-backdrop.is-open {
      display: block;
    }
    .sdq-mentor-fab {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      position: fixed;
      right: var(--sdq-fab-stack-inset, 12px);
      bottom: calc(
        var(--sdq-fab-stack-base, calc(16px + env(safe-area-inset-bottom, 0px))) +
          1 * (var(--sdq-fab-stack-size, 44px) + var(--sdq-fab-stack-gap, 8px))
      );
      z-index: 22;
      min-height: var(--sdq-fab-stack-size, 44px);
      min-width: var(--sdq-fab-stack-width, 96px);
      justify-content: center;
      padding: 10px 14px;
      border-radius: var(--sdq-radius, 10px);
      border: 1px solid var(--sdq-accent-border);
      background: var(--sdq-bg-elevated);
      color: var(--sdq-accent);
      font: 600 12px var(--sdq-font);
      letter-spacing: 0.06em;
      cursor: pointer;
      touch-action: manipulation;
      box-shadow: var(--sdq-shadow);
    }
    .sdq-mentor-fab[hidden] { display: none !important; }
    .sdq-mentor {
      position: absolute;
      right: var(--sdq-drawer-right, 12px);
      bottom: calc(72px + env(safe-area-inset-bottom, 0px));
      z-index: 22;
      width: min(360px, calc(100vw - 24px));
      max-height: min(55vh, 480px);
      overflow: auto;
      overscroll-behavior: contain;
      background: var(--sdq-bg-elevated);
      border: 1px solid var(--sdq-border);
      border-radius: 12px;
      padding: 10px 12px;
      box-shadow: var(--sdq-shadow);
      font-family: var(--sdq-font);
      font-size: 12px;
      color: var(--sdq-text);
    }
    .sdq-mentor[hidden] { display: none !important; }
    .sdq-mentor--collapsed {
      visibility: hidden;
      pointer-events: none;
      transform: translateY(8px);
    }
    .sdq-mentor__header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
    }
    .sdq-mentor__title {
      font-weight: 700;
      margin: 0;
      font-size: 13px;
      letter-spacing: 0;
      color: var(--sdq-text-subtle);
    }
    .sdq-mentor__collapse {
      border: 1px solid var(--sdq-border);
      background: var(--sdq-bg);
      color: var(--sdq-text);
      border-radius: 6px;
      min-width: 44px;
      min-height: 44px;
      cursor: pointer;
      touch-action: manipulation;
      font: inherit;
    }
    @media (prefers-reduced-motion: reduce) {
      .sdq-mentor-backdrop { backdrop-filter: none; }
      .sdq-mentor--collapsed { transform: none; }
    }
    .sdq-mentor__actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 8px;
    }
    .sdq-mentor__btn {
      min-height: var(--g-touch);
      background: var(--g-stone);
      color: var(--g-bone);
      border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-ctl);
      padding: 0 12px;
      font: 700 14px var(--g-font-body);
      cursor: pointer;
    }
    .sdq-mentor__btn:hover:not(:disabled) { border-color: var(--g-arcane-hi); background: var(--g-stone-hi); }
    .sdq-mentor__btn:disabled {
      opacity: 0.5;
      cursor: wait;
    }
    .sdq-mentor__result {
      white-space: pre-wrap;
      line-height: 1.5;
      margin: 0;
      padding: 10px 12px;
      border-radius: var(--g-r-panel);
      background: var(--g-stone);
      border: 1px solid var(--g-line-iron);
      font: 400 15px/1.5 var(--g-font-body);
      color: var(--g-bone);
    }
    .sdq-mentor__err { margin: 0; white-space: normal; }
    .sdq-mentor__err-detail { margin-top: 8px; white-space: normal; color: var(--g-dust); font-size: 13px; }
    .sdq-mentor__err-detail summary { cursor: pointer; min-height: var(--g-touch); display: flex; align-items: center; color: var(--g-ash); }
    .sdq-mentor__err-detail code { display: block; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.4 var(--g-font-mono); }
    .sdq-mentor__ask {
      display: grid;
      gap: 6px;
      margin: 10px 0;
    }
    .sdq-mentor__ask textarea,
    .sdq-mentor__own input,
    .sdq-mentor__own select {
      width: 100%;
      background: var(--sdq-bg);
      color: var(--sdq-text);
      border: 1px solid var(--sdq-border-strong);
      border-radius: var(--sdq-radius-sm);
      padding: 8px;
      font: 400 13px/1.4 var(--sdq-font);
    }
    .sdq-mentor__ask textarea { min-height: 64px; resize: vertical; }
    .sdq-mentor__own {
      margin: 10px 0;
      border-top: 1px solid var(--sdq-border);
      padding-top: 10px;
    }
    .sdq-mentor__own summary {
      cursor: pointer;
      font: 600 13px var(--sdq-font);
      color: var(--sdq-text);
    }
    .sdq-mentor__own-form { display: grid; gap: 8px; margin-top: 10px; }
    .sdq-mentor__own-form label { display: grid; gap: 4px; font: 500 12px var(--sdq-font); color: var(--sdq-text-muted); }
    .sdq-mentor__own-form .sdq-mentor__check { display: flex; gap: 8px; align-items: center; }
    .sdq-mentor__own-form .sdq-mentor__check input { width: auto; }
    .sdq-mentor__own-note, .sdq-mentor__status { font: 400 12px/1.45 var(--sdq-font); color: var(--sdq-text-subtle); margin: 6px 0 0; }
    .sdq-mentor__status[data-active='true'] { color: var(--sdq-success); }
    .sdq-mentor__own-row { display: flex; gap: 8px; }
    .sdq-mentor__result-title {
      font-weight: 700;
      margin: 0 0 6px;
      color: var(--sdq-accent);
    }
  `;
  document.head.append(style);
}

export function mountMentorPanel(
  container: HTMLElement,
  options: MountMentorPanelOptions,
): MentorPanel {
  injectStyles();
  const serverAsk = options.askMentorFn ?? askMentor;

  const backdrop = document.createElement('div');
  backdrop.className = 'sdq-mentor-backdrop';
  backdrop.setAttribute('data-testid', 'mentor-backdrop');

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'sdq-mentor-fab';
  fab.setAttribute('data-testid', 'mentor-fab');

  const root = document.createElement('aside');
  root.className = 'sdq-mentor sdq-mentor--collapsed';
  root.setAttribute('data-testid', 'mentor-panel');

  const header = document.createElement('div');
  header.className = 'sdq-mentor__header';

  const title = document.createElement('h2');
  title.className = 'sdq-mentor__title';

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'sdq-mentor__collapse';
  collapseBtn.setAttribute('data-testid', 'mentor-collapse');
  collapseBtn.textContent = '«';

  header.append(title, collapseBtn);

  const actions = document.createElement('div');
  actions.className = 'sdq-mentor__actions';

  const resultTitle = document.createElement('p');
  resultTitle.className = 'sdq-mentor__result-title';
  resultTitle.setAttribute('data-testid', 'mentor-result-title');
  resultTitle.hidden = true;

  const resultBody = document.createElement('div');
  resultBody.className = 'sdq-mentor__result';
  resultBody.setAttribute('data-testid', 'mentor-result-body');
  resultBody.hidden = true;

  let busy = false;
  const buttons: HTMLButtonElement[] = [];

  const setBusy = (value: boolean): void => {
    busy = value;
    for (const btn of buttons) {
      btn.disabled = value;
    }
  };

  const showResult = (result: MentorResult): void => {
    resultTitle.hidden = false;
    resultBody.hidden = false;
    resultTitle.textContent = result.title;
    renderLightMarkdown(resultBody, result.body);
    const graph = getGraph();
    const findings = options.getFindings() ?? [];
    const runes: ComponentType[] = [];
    for (const code of result.relatedFindings ?? []) {
      const nodeId = findings.find((f) => f.code === code)?.nodeIds[0];
      const rune = runeForFinding(code, graph.nodes.find((n) => n.id === nodeId)?.type);
      if (rune && !runes.includes(rune)) runes.push(rune);
    }
    const read = readLinks(runes, 'mentor-runes');
    if (read) resultBody.append(read);
  };

  const runAction = (action: MentorAction): void => {
    if (busy) return;
    setBusy(true);
    options.onAsk?.();
    void run({
      action,
      graph: getGraph(),
      findings: options.getFindings(),
      locale: getLocale(),
      problemBrief: options.getProblemBrief?.(),
      budget: options.getBudget?.(),
      ...options.getContext?.(),
    })
      .then(showResult)
      .catch((err: unknown) => (action === 'hint' ? showRuleHint(err) : showError(err)))
      .finally(() => setBusy(false));
  };

  for (const action of MENTOR_ACTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sdq-mentor__btn';
    btn.setAttribute('data-testid', `mentor-action-${action}`);
    btn.addEventListener('click', () => runAction(action));
    buttons.push(btn);
    actions.append(btn);
  }

  const askBox = document.createElement('div');
  askBox.className = 'sdq-mentor__ask';
  const question = document.createElement('textarea');
  question.setAttribute('data-testid', 'mentor-question');
  question.maxLength = 1_000;
  const askBtn = document.createElement('button');
  askBtn.type = 'button';
  askBtn.className = 'sdq-mentor__btn';
  askBtn.setAttribute('data-testid', 'mentor-ask');
  askBox.append(question, askBtn);
  buttons.push(askBtn);

  const own = document.createElement('details');
  own.className = 'sdq-mentor__own';
  own.setAttribute('data-testid', 'mentor-own');
  const ownSummary = document.createElement('summary');
  const ownNote = document.createElement('p');
  ownNote.className = 'sdq-mentor__own-note';
  const vaultHost = document.createElement('div');
  const status = document.createElement('p');
  status.className = 'sdq-mentor__status';
  status.setAttribute('data-testid', 'mentor-own-status');
  status.setAttribute('role', 'status');
  own.append(ownSummary, ownNote, vaultHost, status);

  const vault = (options.mountVaultFn ?? mountVault)(vaultHost, { locale: getLocale() === 'en' ? 'en' : 'pt-BR' });
  const ownActive = (): boolean => vault.state().active;

  const renderStatus = (message?: string): void => {
    const state = vault.state();
    status.dataset.active = state.active ? 'true' : 'false';
    status.textContent =
      message ?? (state.active ? `${t('mentor.own.active')}: ${state.model ?? ''}` : state.locked ? t('mentor.own.locked') : t('mentor.own.inactive'));
  };
  vault.onState(() => renderStatus());

  function showError(err: unknown): void {
    const raw = err instanceof Error ? err.message : String(err);
    const state = vault.state();
    const label = ownActive() && state.provider ? (PROVIDERS.find((p) => p.id === state.provider)?.label ?? null) : null;
    const view = describeMentorError(raw, label);
    resultTitle.hidden = false;
    resultBody.hidden = false;
    resultTitle.textContent = view.title;
    renderMentorError(resultBody, view);
  }

  /** The AI did not answer: the hint comes from the game's rules, saying why (AD-191). */
  function showRuleHint(err: unknown): void {
    const rule = options.ruleHint?.() ?? null;
    if (!rule) {
      showError(err);
      return;
    }
    const raw = err instanceof Error ? err.message : String(err);
    const code = (err as { code?: string } | null)?.code;
    const kind = code === 'rate_limit' ? 'limit' : classifyMentorError(raw) === 'limit' ? 'limit' : 'down';
    resultTitle.hidden = false;
    resultBody.hidden = false;
    resultTitle.textContent = t('mentor.rule.title');
    const why = document.createElement('p');
    why.className = 'sdq-mentor__err';
    why.setAttribute('data-testid', 'mentor-rule-why');
    why.textContent = t(kind === 'limit' ? 'mentor.rule.limit' : 'mentor.rule.down');
    const tip = document.createElement('p');
    tip.setAttribute('data-testid', 'mentor-rule-hint');
    tip.textContent = rule;
    resultBody.replaceChildren(why, tip);
  }

  function run(input: Parameters<typeof serverAsk>[0]): Promise<MentorResult> {
    if (ownActive()) {
      return askOwnModel(input, (prompt) => vault.ask(prompt), t('mentor.title'));
    }
    return serverAsk(input);
  }

  askBtn.addEventListener('click', () => {
    if (busy || !question.value.trim()) return;
    if (!ownActive()) {
      own.open = true;
      renderStatus(t('mentor.ask.needsOwn'));
      return;
    }
    setBusy(true);
    options.onAsk?.();
    void run({
      action: 'evaluate',
      graph: getGraph(),
      findings: options.getFindings(),
      locale: getLocale(),
      question: question.value,
      problemBrief: options.getProblemBrief?.(),
      budget: options.getBudget?.(),
      ...options.getContext?.(),
    })
      .then(showResult)
      .catch(showError)
      .finally(() => setBusy(false));
  });

  root.append(header, actions, askBox, resultTitle, resultBody, own);

  const applyOpen = (open: boolean): void => {
    root.classList.toggle('sdq-mentor--collapsed', !open);
    backdrop.classList.toggle('is-open', open);
    fab.hidden = open;
    collapseBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  const open = (): void => {
    if (!root.classList.contains('sdq-mentor--collapsed') && !root.hidden) {
      return;
    }
    options.onOpen?.();
    applyOpen(true);
  };

  const close = (): void => {
    applyOpen(false);
  };

  fab.addEventListener('click', open);
  collapseBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);

  const refreshChrome = (): void => {
    title.textContent = t('mentor.title');
    fab.textContent = t('mentor.fab');
    fab.setAttribute('aria-label', t('mentor.fab'));
    collapseBtn.setAttribute('aria-label', t('mentor.collapse'));
    collapseBtn.title = t('mentor.collapse');
    for (let i = 0; i < MENTOR_ACTIONS.length; i++) {
      const action = MENTOR_ACTIONS[i]!;
      buttons[i]!.textContent = t(ACTION_KEYS[action] as Parameters<typeof t>[0]);
    }
    question.placeholder = t('mentor.ask.placeholder');
    askBtn.textContent = t('mentor.ask.send');
    ownSummary.textContent = t('mentor.own.title');
    ownNote.textContent = t('mentor.own.note');
    vault.setLocale(getLocale() === 'en' ? 'en' : 'pt-BR');
    renderStatus();
  };
  refreshChrome();

  const onLocaleChange = (): void => {
    refreshChrome();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
  }

  container.append(backdrop, fab, root);

  return {
    root,
    fab,
    backdrop,
    open,
    close,
    isOpen: () => !root.classList.contains('sdq-mentor--collapsed') && !root.hidden,
    ask: (input) => run(input),
    ownModel: () => (ownActive() ? { ask: (prompt: string) => vault.ask(prompt), model: vault.state().model } : null),
    askHint() {
      open();
      runAction('hint');
    },
    setVisible(visible: boolean) {
      root.hidden = !visible;
      fab.hidden = !visible || !root.classList.contains('sdq-mentor--collapsed');
      backdrop.hidden = !visible;
      if (!visible) {
        close();
        fab.hidden = true;
      }
    },
    destroy() {
      if (typeof window !== 'undefined') {
        window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleChange);
      }
      vault.destroy();
      backdrop.remove();
      fab.remove();
      root.remove();
    },
  };
}
