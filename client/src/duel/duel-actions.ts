import type { ArchitectureGraph, DuelEntry } from '@sdq/shared';
import { t } from '../i18n/t';
import { showAppNotice } from '../ui/app-notice';

/** Duelo aceito por link: quem desafiou, sem o desenho (só volta depois de enviar). */
export interface DuelInvite {
  slug: string;
  challenger: DuelEntry;
  /** Melhores respostas até agora (sem desenhos) e quantas são. */
  board?: DuelEntry[];
  responses?: number;
}

export interface DuelActionOptions {
  host: HTMLElement;
  problemId: string;
  getGraph(): ArchitectureGraph;
  getMissionTitle(): string;
  beforeOpen?(): void;
}

function emptyNotice(host: HTMLElement): void {
  host.querySelector('[data-testid="duel-empty"]')?.remove();
  showAppNotice(host, t('duel.empty'), { testId: 'duel-empty', closeLabel: t('notice.close'), timeoutMs: 6000 }).classList.add('sdq-app-notice--canvas');
}

/** "Desafiar para duelo" (AD-178): a janela vem por import dinâmico, a entrada do /play não paga por ela. */
export function openDuelChallenge(opts: DuelActionOptions): void {
  const graph = opts.getGraph();
  if (graph.nodes.length === 0) return emptyNotice(opts.host);
  opts.beforeOpen?.();
  void import('./duel-dialog').then(({ openChallengeDialog }) => openChallengeDialog({ problemId: opts.problemId, graph, missionTitle: opts.getMissionTitle() }));
}

export function openDuelSend(opts: DuelActionOptions & { invite: DuelInvite }): void {
  const graph = opts.getGraph();
  if (graph.nodes.length === 0) return emptyNotice(opts.host);
  opts.beforeOpen?.();
  void import('./duel-dialog').then(({ openSendDialog }) =>
    openSendDialog({ slug: opts.invite.slug, problemId: opts.problemId, graph, missionTitle: opts.getMissionTitle(), challenger: opts.invite.challenger }),
  );
}

function menuButton(testId: string, key: string, run: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('data-testid', testId);
  button.dataset.labelKey = key;
  button.textContent = t(key);
  button.addEventListener('click', run);
  return button;
}

export function createDuelButton(opts: DuelActionOptions): HTMLButtonElement {
  return menuButton('duel-challenge-open', 'duel.challenge', () => openDuelChallenge(opts));
}

export function createDuelSendButton(opts: DuelActionOptions & { invite: DuelInvite }): HTMLButtonElement {
  return menuButton('duel-send', 'duel.send', () => openDuelSend(opts));
}
