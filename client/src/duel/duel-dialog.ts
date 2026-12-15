import { duelMetricWinners, type ArchitectureGraph, type DuelEntry, type DuelSide } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { encodeShare } from '../share/codec';
import { uiIcon } from '../theme/runes';
import { answerDuel, createDuel, rememberDuelName, rememberedDuelName, type DuelAnswer } from './duel-api';

type DuelState = NonNullable<typeof window.__GAME_STATE__.duel>;

function setState(state: DuelState): void {
  if (typeof window !== 'undefined' && window.__GAME_STATE__) window.__GAME_STATE__.duel = state;
}

function injectStyles(): void {
  if (document.getElementById('sdq-duel-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-duel-styles';
  style.textContent = `
    .sdq-duel { position: fixed; inset: 0; z-index: 60; display: grid; place-items: start center; overflow-y: auto; padding: 40px 16px; background: color-mix(in srgb, var(--g-abyss) 78%, transparent); font-family: var(--g-font-body); color: var(--g-bone); }
    .sdq-duel__card { width: min(640px, 100%); box-sizing: border-box; padding: 24px; background: var(--g-crypt); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel); box-shadow: var(--g-float); display: grid; gap: 12px; }
    .sdq-duel__head { display: flex; align-items: flex-start; gap: 12px; }
    .sdq-duel__head h2 { flex: 1; margin: 0; font: 700 26px/1.15 var(--g-font-display); }
    .sdq-duel__close { width: var(--g-touch); height: var(--g-touch); display: grid; place-items: center; background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl); color: var(--g-ash); cursor: pointer; }
    .sdq-duel__close:hover { color: var(--g-bone); background: var(--g-stone); border-color: var(--g-line-iron); }
    .sdq-duel__close:focus-visible, .sdq-duel input:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    .sdq-duel__close svg { width: 20px; height: 20px; }
    .sdq-duel p { margin: 0; font-size: 14px; line-height: 1.5; color: var(--g-ash); }
    .sdq-duel label { display: grid; gap: 6px; font-size: 14px; }
    .sdq-duel input { min-height: 44px; box-sizing: border-box; padding: 0 10px; font: inherit; color: var(--g-bone); background: var(--g-abyss); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl); }
    .sdq-duel__row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .sdq-duel__row .sdq-btn, .sdq-duel__row a { min-height: 44px; }
    .sdq-duel__row input { flex: 1 1 200px; min-width: 0; }
    .sdq-duel__error { color: var(--g-hot) !important; }
    .sdq-duel__outcome { font: 700 20px/1.3 var(--g-font-display); color: var(--g-bone) !important; }
    .sdq-duel table { width: 100%; border-collapse: collapse; font-size: 14px; }
    .sdq-duel th, .sdq-duel td { padding: 8px; text-align: left; border-bottom: 1px solid var(--g-line-iron); }
    .sdq-duel td { font-family: var(--g-font-mono); }
    .sdq-duel td[data-win="true"] { color: var(--g-ok); font-weight: 700; }
    .sdq-duel td[data-win="true"]::after { content: ' ★'; }
    .sdq-duel ol { margin: 0; padding-left: 20px; display: grid; gap: 4px; font-size: 14px; }
    @media (max-width: 640px) {
      .sdq-duel { padding: 0; }
      .sdq-duel__card { min-height: 100dvh; border: 0; border-radius: 0; padding: 16px 12px 32px; }
    }
  `;
  document.head.append(style);
}

interface Shell {
  root: HTMLElement;
  body: HTMLElement;
  close(): void;
}

function mountShell(title: string, testId: string): Shell {
  injectStyles();
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const root = document.createElement('div');
  root.className = 'sdq-duel';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'sdq-duel-title');
  root.setAttribute('data-testid', testId);
  const card = document.createElement('div');
  card.className = 'sdq-duel__card';
  const head = document.createElement('div');
  head.className = 'sdq-duel__head';
  const h2 = document.createElement('h2');
  h2.id = 'sdq-duel-title';
  h2.textContent = title;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'sdq-duel__close';
  closeBtn.setAttribute('aria-label', t('duel.close'));
  closeBtn.setAttribute('data-testid', 'duel-close');
  closeBtn.append(uiIcon('close'));
  head.append(h2, closeBtn);
  const body = document.createElement('div');
  body.style.cssText = 'display:grid;gap:12px;';
  card.append(head, body);
  root.append(card);
  const close = (): void => {
    root.remove();
    document.removeEventListener('keydown', onKey, true);
    previous?.focus();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
  closeBtn.addEventListener('click', close);
  root.addEventListener('click', (e) => {
    if (e.target === root) close();
  });
  document.addEventListener('keydown', onKey, true);
  document.body.append(root);
  return { root, body, close };
}

function para(text: string, testId?: string, cls?: string): HTMLParagraphElement {
  const p = document.createElement('p');
  p.textContent = text;
  if (testId) p.setAttribute('data-testid', testId);
  if (cls) p.className = cls;
  return p;
}

function nameField(): { label: HTMLLabelElement; input: HTMLInputElement } {
  const label = document.createElement('label');
  label.textContent = t('duel.name');
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 24;
  input.placeholder = t('duel.namePlaceholder');
  input.value = rememberedDuelName();
  input.setAttribute('data-testid', 'duel-name');
  label.append(input);
  return { label, input };
}

function button(text: string, testId: string, primary = true): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = primary ? 'sdq-btn sdq-btn--primary' : 'sdq-btn';
  b.textContent = text;
  b.setAttribute('data-testid', testId);
  return b;
}

async function defaultCopy(text: string): Promise<void> {
  if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
  await navigator.clipboard.writeText(text);
}

export interface ChallengeOptions {
  problemId: string;
  graph: ArchitectureGraph;
  missionTitle: string;
}

/** "Desafiar para duelo" (AD-178): apelido opcional, o servidor calcula a nota e devolve o link `/duelo/<slug>`. */
export function openChallengeDialog(opts: ChallengeOptions): Shell {
  const shell = mountShell(t('duel.title'), 'duel-challenge');
  const { label, input } = nameField();
  const create = button(t('duel.create'), 'duel-create');
  const status = para('', 'duel-status');
  status.hidden = true;
  const row = document.createElement('div');
  row.className = 'sdq-duel__row';
  row.append(create);
  shell.body.append(para(opts.missionTitle), para(t('duel.intro')), label, row, status);
  input.focus();
  create.addEventListener('click', () => {
    if (create.disabled) return;
    create.disabled = true;
    status.hidden = false;
    status.className = '';
    status.textContent = t('duel.working');
    const name = input.value.trim();
    rememberDuelName(name);
    void createDuel(opts.problemId, opts.graph, name).then((result) => {
      if (!result.ok) {
        create.disabled = false;
        status.className = 'sdq-duel__error';
        status.textContent = t('duel.failed');
        return;
      }
      setState({ role: 'challenger', slug: result.slug, status: 'created', challenger: result.challenger });
      label.remove();
      row.replaceChildren();
      status.textContent = tReplace('duel.ready', { score: result.challenger.score });
      status.setAttribute('data-testid', 'duel-ready');
      const field = document.createElement('input');
      field.type = 'text';
      field.readOnly = true;
      field.value = result.url;
      field.setAttribute('aria-label', t('duel.field'));
      field.setAttribute('data-testid', 'duel-link');
      field.addEventListener('focus', () => field.select());
      const copy = button(t('duel.copy'), 'duel-copy');
      copy.addEventListener('click', () => {
        void defaultCopy(result.url).then(
          () => {
            copy.textContent = t('duel.copied');
          },
          () => field.select(),
        );
      });
      row.append(field, copy);
      shell.body.append(row);
    });
  });
  return shell;
}

export interface SendOptions {
  slug: string;
  problemId: string;
  graph: ArchitectureGraph;
  missionTitle: string;
  challenger: DuelEntry;
}

/** "Enviar ao duelo": o servidor recalcula a nota do desenho de agora e devolve o placar com o desenho do desafiante. */
export function openSendDialog(opts: SendOptions): Shell {
  const shell = mountShell(t('duel.send'), 'duel-send-dialog');
  const { label, input } = nameField();
  const send = button(t('duel.sendConfirm'), 'duel-send-confirm');
  const status = para('', 'duel-status');
  status.hidden = true;
  const row = document.createElement('div');
  row.className = 'sdq-duel__row';
  row.append(send);
  shell.body.append(para(t('duel.sendIntro')), label, row, status);
  input.focus();
  send.addEventListener('click', () => {
    if (send.disabled) return;
    send.disabled = true;
    status.hidden = false;
    status.className = '';
    status.textContent = t('duel.working');
    const name = input.value.trim();
    rememberDuelName(name);
    void answerDuel(opts.slug, opts.problemId, opts.graph, name).then((result) => {
      if (!result.ok) {
        const final = result.code !== undefined && result.code !== 'copied';
        send.disabled = final;
        status.className = 'sdq-duel__error';
        status.setAttribute('data-testid', 'duel-refused');
        if (result.code) status.dataset.code = result.code;
        status.textContent = result.code ? t(`duel.refused.${result.code}`) : t('duel.failed');
        return;
      }
      const a = result.answer;
      setState({ role: 'rival', slug: a.slug, status: 'answered', challenger: a.challenger, you: a.you, winner: a.winner, place: a.place, responses: a.responses });
      shell.body.replaceChildren(...scoreboard(a, opts.missionTitle));
      shell.root.querySelector('h2')!.textContent = tReplace('duel.board.title', { mission: opts.missionTitle });
    });
  });
  return shell;
}

function money(n: number): string {
  return `US$ ${new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR').format(n)}`;
}

function pct(n: number): string {
  return `${new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 2 }).format(n)}%`;
}

function scoreboard(a: DuelAnswer, missionTitle: string): HTMLElement[] {
  const challengerName = a.challenger.name || t('duel.anon');
  const outcome = a.winner === 'rival' ? t('duel.board.win') : a.winner === 'challenger' ? tReplace('duel.board.lose', { name: challengerName }) : t('duel.board.tie');
  const wins = duelMetricWinners(a.challenger, a.you);
  const table = document.createElement('table');
  table.setAttribute('data-testid', 'duel-board');
  const head = table.createTHead().insertRow();
  for (const text of [t('duel.board.metric'), t('duel.board.you'), `${t('duel.board.challenger')} (${challengerName})`]) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = text;
    head.append(th);
  }
  const tbody = table.createTBody();
  const row = (key: keyof typeof wins, label: string, fmt: (e: DuelEntry) => string): void => {
    const tr = tbody.insertRow();
    tr.setAttribute('data-metric', key);
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = label;
    tr.append(th);
    for (const [side, entry] of [['rival', a.you], ['challenger', a.challenger]] as Array<[DuelSide, DuelEntry]>) {
      const td = tr.insertCell();
      td.textContent = fmt(entry);
      td.dataset.win = String(wins[key] === side);
    }
  };
  row('score', t('duel.board.score'), (e) => `${e.score}/100${e.seal ? ` · ${t('duel.board.seal')}` : ''}`);
  row('stars', t('duel.board.stars'), (e) => `${e.stars}/${e.starsTotal}`);
  row('costUsd', t('duel.board.cost'), (e) => money(e.costUsd));
  row('p99Ms', t('duel.board.p99'), (e) => `${e.p99Ms} ms`);
  row('availabilityPct', t('duel.board.availability'), (e) => pct(e.availabilityPct));
  const out: HTMLElement[] = [para(missionTitle), para(outcome, 'duel-outcome', 'sdq-duel__outcome'), table, para(tReplace('duel.board.place', { place: a.place, count: a.responses }), 'duel-place')];
  if (a.board.length > 1) {
    out.push(para(t('duel.board.others')));
    const ol = document.createElement('ol');
    ol.setAttribute('data-testid', 'duel-top');
    for (const e of a.board) {
      const li = document.createElement('li');
      li.textContent = `${e.name || t('duel.anon')} · ${e.score}/100 · ${money(e.costUsd)} · ${e.p99Ms} ms`;
      ol.append(li);
    }
    out.push(ol);
  }
  const encoded = encodeShare({ v: 1, problemId: a.problemId, graph: a.challengerGraph });
  if (encoded.ok) {
    const link = document.createElement('a');
    link.href = `/play#${encoded.hash}`;
    link.target = '_blank';
    link.rel = 'noopener';
    link.className = 'sdq-btn';
    link.style.cssText = 'display:inline-flex;align-items:center;min-height:44px;justify-self:start;';
    link.textContent = t('duel.board.openRival');
    link.setAttribute('data-testid', 'duel-open-rival');
    out.push(link);
  }
  out.push(para(t('duel.board.rule')));
  return out;
}
