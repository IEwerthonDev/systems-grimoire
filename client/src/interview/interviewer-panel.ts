import {
  buildInterviewPrompt,
  buildInterviewQuestions,
  gradeInterviewAnswer,
  INTERVIEW_ANSWER_MAX_CHARS,
  INTERVIEW_MAX_QUESTIONS,
  interviewBand,
  interviewFeedback,
  interviewGraph,
  mergeInterviewAi,
  nextInterviewQuestion,
  tallyInterview,
  type ArchitectureGraph,
  type InterviewQuestion,
  type InterviewTally,
} from '@sdq/shared';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { parseJsonReply } from '../mentor/byok/own-model-mentor';
import { mountVault, type VaultClient } from '../mentor/byok/vault-client';
import { speechSupported, startDictation, type Dictation } from './speech';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface InterviewAnswerResult {
  mode: 'ai' | 'rules';
  score: number;
  hit: string[];
  missed: string[];
  feedback: string[];
  followUp?: string;
  /** Quem afinou a nota: a IA do jogo (servidor) ou a do jogador ("Minha IA", AD-183). */
  source?: 'server' | 'own';
}

/** A IA do jogador já destravada no cofre: o prompt vai pelo cofre, a chave nunca passa por aqui. */
export interface OwnModel {
  ask(prompt: string): Promise<string>;
  model: string | null;
}

interface Asked {
  question: InterviewQuestion;
  answer: string;
  result: InterviewAnswerResult | null;
}

export interface InterviewerPanel {
  root: HTMLElement;
  /** O desenho mudou: o entrevistador decide se é a hora de perguntar (com uma pequena pausa). */
  graphChanged(graph: ArchitectureGraph): void;
  tally(): InterviewTally;
  isActive(): boolean;
  start(): void;
  destroy(): void;
}

export interface InterviewerPanelOptions {
  problemId: string;
  getGraph(): ArchitectureGraph;
  /** Chegou pergunta: a aba ganha um aviso quando o painel não está à vista. */
  onQuestion?(): void;
  fetchImpl?: FetchLike;
  /** Pausa antes de perguntar depois de uma mudança (o jogador termina o gesto). */
  settleMs?: number;
  /** Onde há Mentor, o cofre é o dele (um cofre só por tela): o entrevistador usa a IA destravada lá. */
  ownModel?: () => OwnModel | null;
  /** Cofre próprio do entrevistador ("Usar a minha IA"), montado só quando o jogador abre a seção. */
  mountVaultFn?: typeof mountVault;
}

function injectStyles(): void {
  if (document.getElementById('sdq-live-interview-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-live-interview-styles';
  style.textContent = `
    .sdq-li { display: grid; gap: 12px; padding: 12px; font-family: var(--g-font-body); color: var(--g-bone); font-size: 14px; line-height: 1.5; }
    .sdq-li h3 { margin: 0; font: 700 17px/1.25 var(--g-font-display); }
    .sdq-li p { margin: 0; color: var(--g-ash); }
    .sdq-li__summary { color: var(--g-bone) !important; font-family: var(--g-font-mono); font-size: 13px; }
    .sdq-li__q { display: grid; gap: 8px; padding: 12px; background: var(--g-stone); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel); }
    .sdq-li__q small { color: var(--g-dust); font: 500 12px var(--g-font-mono); }
    .sdq-li__q strong { font-size: 15px; color: var(--g-bone); }
    .sdq-li textarea { width: 100%; min-height: 96px; box-sizing: border-box; resize: vertical; padding: 8px 10px; font: inherit; color: var(--g-bone); background: var(--g-abyss); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl); }
    .sdq-li textarea:focus-visible, .sdq-li button:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    .sdq-li__row { display: flex; flex-wrap: wrap; gap: 8px; }
    .sdq-li__row .sdq-btn { min-height: 44px; }
    .sdq-li__mic[aria-pressed="true"] { border-color: var(--g-hot); color: var(--g-hot); }
    .sdq-li__score { font: 700 20px var(--g-font-mono); color: var(--g-bone); }
    .sdq-li__fb { margin: 0; padding-left: 18px; display: grid; gap: 4px; }
    .sdq-li__hist { margin: 0; padding-left: 18px; display: grid; gap: 6px; color: var(--g-ash); }
    .sdq-li__note { font-size: 13px; }
    .sdq-li__body { display: grid; gap: 12px; }
    .sdq-li__own { border-top: 1px solid var(--g-line-iron); padding-top: 10px; display: grid; gap: 8px; }
    .sdq-li__own summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; color: var(--g-bone); font-weight: 600; }
    .sdq-li__own summary:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
  `;
  document.head.append(style);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, testId?: string, cls?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (testId) node.setAttribute('data-testid', testId);
  if (cls) node.className = cls;
  return node;
}

function btn(text: string, testId: string, primary = false): HTMLButtonElement {
  const b = el('button', text, testId, primary ? 'sdq-btn sdq-btn--primary' : 'sdq-btn');
  b.type = 'button';
  return b;
}

/** Avalia por regras, aqui mesmo: o caminho sem IA e sem rede (e o dos testes). */
export function gradeLocally(problemId: string, graph: ArchitectureGraph, question: InterviewQuestion, answer: string): InterviewAnswerResult {
  const grade = gradeInterviewAnswer(question, answer, interviewGraph(problemId, graph));
  return { mode: 'rules', score: grade.score, hit: grade.hit, missed: grade.missed, feedback: interviewFeedback(question, grade, getLocale()) };
}

function parseServer(data: unknown, questionId: string): InterviewAnswerResult | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d.kind !== 'interview' || d.questionId !== questionId || typeof d.score !== 'number' || !Array.isArray(d.feedback)) return null;
  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 10) : []);
  return {
    mode: d.mode === 'ai' ? 'ai' : 'rules',
    score: Math.max(0, Math.min(100, Math.round(d.score))),
    hit: strings(d.hit),
    missed: strings(d.missed),
    feedback: strings(d.feedback),
    ...(typeof d.followUp === 'string' && d.followUp.trim() ? { followUp: d.followUp.slice(0, 800) } : {}),
    ...(d.mode === 'ai' ? { source: 'server' as const } : {}),
  };
}

/**
 * Pergunta ao servidor (IA com chave; regras sem). Sem servidor, sem resposta válida ou com a pergunta já velha, a
 * avaliação por regras daqui vale: o entrevistador nunca trava por falta de IA (AD-176).
 */
export async function gradeAnswer(
  opts: { problemId: string; graph: ArchitectureGraph; question: InterviewQuestion; answer: string },
  fetchImpl: FetchLike = fetch,
): Promise<InterviewAnswerResult> {
  const local = gradeLocally(opts.problemId, opts.graph, opts.question, opts.answer);
  if (!opts.answer.trim()) return local;
  const ctrl = typeof AbortController === 'undefined' ? null : new AbortController();
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 15_000) : null;
  try {
    const res = await fetchImpl('/api/mentor', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'interview', problemId: opts.problemId, graph: opts.graph, questionId: opts.question.id, answer: opts.answer, locale: getLocale() }),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    if (!res.ok) return local;
    return parseServer(await res.json(), opts.question.id) ?? local;
  } catch {
    return local;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * "Minha IA" no entrevistador (AD-183): o mesmo prompt do servidor vai para o modelo do jogador pelo cofre, e a resposta
 * passa pelas mesmas regras (`mergeInterviewAi`: ±15 da nota por regras, sem marca real). Resposta vazia, erro, demora
 * ou JSON fora do formato: vale a nota por regras.
 */
export async function gradeWithOwnModel(
  opts: { problemId: string; graph: ArchitectureGraph; question: InterviewQuestion; answer: string },
  ask: (prompt: string) => Promise<string>,
): Promise<InterviewAnswerResult> {
  const locale = getLocale();
  const graph = interviewGraph(opts.problemId, opts.graph);
  const grade = gradeInterviewAnswer(opts.question, opts.answer, graph);
  const local: InterviewAnswerResult = { mode: 'rules', score: grade.score, hit: grade.hit, missed: grade.missed, feedback: interviewFeedback(opts.question, grade, locale) };
  if (grade.words === 0) return local;
  try {
    const reply = parseJsonReply(await ask(buildInterviewPrompt({ question: opts.question, answer: opts.answer, graph, grade, locale })));
    if (!reply) return local;
    return { ...local, mode: 'ai', source: 'own', ...mergeInterviewAi(reply, local, locale) };
  } catch {
    return local;
  }
}

/**
 * Aba Entrevistador (AD-176): o entrevistador observa o desenho e pergunta no momento certo (peça nova, gargalo ou
 * ponto único novo); o jogador responde por texto ou falando (AD-177). A nota de comunicação nunca entra na nota técnica.
 */
export function mountInterviewerPanel(host: HTMLElement, opts: InterviewerPanelOptions): InterviewerPanel {
  injectStyles();
  const root = el('section', undefined, 'live-interview', 'sdq-li');
  root.setAttribute('aria-labelledby', 'sdq-li-title');
  host.append(root);
  const body = el('div');
  body.className = 'sdq-li__body';
  const own = el('details', undefined, 'live-interview-own', 'sdq-li__own');
  const ownSummary = el('summary');
  const ownNote = el('p', undefined, undefined, 'sdq-li__note');
  const vaultHost = el('div');
  const ownStatus = el('p', undefined, 'live-interview-own-status', 'sdq-li__note');
  ownStatus.setAttribute('role', 'status');
  own.append(ownSummary, ownNote, vaultHost, ownStatus);
  root.append(body, own);
  let vault: VaultClient | null = null;
  const vaultModel = (): OwnModel | null => {
    const v = vault;
    return v && v.state().active ? { ask: (prompt) => v.ask(prompt), model: v.state().model } : null;
  };
  const activeOwnModel = (): OwnModel | null => opts.ownModel?.() ?? vaultModel();
  const renderOwn = (): void => {
    ownSummary.textContent = t('liveInterview.own.title');
    ownNote.textContent = t(opts.ownModel ? 'liveInterview.own.viaMentor' : 'liveInterview.own.note');
    const m = activeOwnModel();
    ownStatus.dataset.active = String(Boolean(m));
    ownStatus.textContent = m ? `${t('mentor.own.active')}: ${m.model ?? ''}` : vault?.state().locked ? t('mentor.own.locked') : t('liveInterview.own.inactive');
    publish();
  };
  own.addEventListener('toggle', () => {
    if (!own.open || vault || opts.ownModel) return;
    vault = (opts.mountVaultFn ?? mountVault)(vaultHost, { locale: getLocale() === 'en' ? 'en' : 'pt-BR' });
    vault.onState(renderOwn);
    renderOwn();
  });
  const fetchImpl = opts.fetchImpl ?? ((input: string, init?: RequestInit) => fetch(input, init));
  const voiceOk = speechSupported();
  let active = false;
  let current: InterviewQuestion | null = null;
  let grading = false;
  let lastResult: Asked | null = null;
  let notice: string | null = null;
  let listening = false;
  let dictation: Dictation | null = null;
  let draft = '';
  const asked: Asked[] = [];
  let prevNodeIds = new Set<string>();
  let prevQuestionIds = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const askedIds = (): Set<string> => new Set(asked.map((a) => a.question.id));

  const tally = (): InterviewTally => tallyInterview(asked.filter((a) => a.result).map((a) => ({ score: a.result!.score })));

  const publish = (): void => {
    if (typeof window === 'undefined' || !window.__GAME_STATE__) return;
    window.__GAME_STATE__.liveInterview = {
      active,
      current: current?.id ?? null,
      asked: asked.map((a) => ({ id: a.question.id, topic: a.question.topic, score: a.result?.score ?? null, mode: a.result?.mode ?? null, ...(a.result?.source ? { source: a.result.source } : {}) })),
      ownModel: activeOwnModel() !== null,
      communication: tally().score,
      voice: !voiceOk ? 'unsupported' : listening ? 'listening' : 'idle',
    };
  };

  const snapshot = (graph: ArchitectureGraph): InterviewQuestion[] => {
    const qs = buildInterviewQuestions(opts.problemId, graph);
    prevNodeIds = new Set(graph.nodes.map((n) => n.id));
    prevQuestionIds = new Set(qs.map((q) => q.id));
    return qs;
  };

  const ask = (q: InterviewQuestion): void => {
    current = q;
    lastResult = null;
    notice = null;
    draft = '';
    asked.push({ question: q, answer: '', result: null });
    opts.onQuestion?.();
    render();
  };

  const stopListening = (): void => {
    dictation?.stop();
    dictation = null;
    listening = false;
  };

  const forceNext = (): void => {
    const q = nextInterviewQuestion(snapshot(opts.getGraph()), { asked: askedIds(), forced: true });
    if (q) ask(q);
    else render();
  };

  const submit = (answer: string): void => {
    if (!current || grading) return;
    stopListening();
    const q = current;
    const entry = asked[asked.length - 1]!;
    entry.answer = answer.slice(0, INTERVIEW_ANSWER_MAX_CHARS);
    grading = true;
    render();
    const input = { problemId: opts.problemId, graph: opts.getGraph(), question: q, answer: entry.answer };
    const mine = activeOwnModel();
    void (mine ? gradeWithOwnModel(input, (prompt) => mine.ask(prompt)) : gradeAnswer(input, fetchImpl)).then((result) => {
      grading = false;
      entry.result = result;
      current = null;
      lastResult = entry;
      render();
    });
  };

  const evaluate = (): void => {
    timer = null;
    if (!active || grading) return;
    const graph = opts.getGraph();
    const previous = prevQuestionIds;
    const before = prevNodeIds;
    const qs = snapshot(graph);
    if (current && !qs.some((q) => q.id === current!.id)) {
      asked.pop();
      current = null;
      notice = t('liveInterview.stale');
      stopListening();
      render();
    }
    if (current) return;
    const added = graph.nodes.map((n) => n.id).filter((id) => !before.has(id));
    const q = nextInterviewQuestion(qs, { asked: askedIds(), addedNodeIds: added, previousIds: previous });
    if (q) ask(q);
    else publish();
  };

  function render(): void {
    const locale = getLocale();
    body.replaceChildren();
    const root = body;
    const title = el('h3', t('liveInterview.title'));
    title.id = 'sdq-li-title';
    root.append(title);
    if (!active && asked.length === 0) root.append(el('p', t('liveInterview.intro')));
    const sum = tally();
    root.append(
      el(
        'p',
        sum.score === null
          ? t('liveInterview.summaryEmpty')
          : tReplace('liveInterview.summary', { score: sum.score, band: t(`liveInterview.band.${interviewBand(sum.score)}`), answered: sum.answered, asked: sum.asked }),
        'live-interview-summary',
        'sdq-li__summary',
      ),
    );
    const controls = el('div', undefined, undefined, 'sdq-li__row');
    const toggle = btn(t(active ? 'liveInterview.stop' : 'liveInterview.start'), active ? 'live-interview-stop' : 'live-interview-start', !active);
    toggle.addEventListener('click', () => (active ? stop() : start()));
    controls.append(toggle);
    root.append(controls);
    if (notice) root.append(el('p', notice, 'live-interview-notice', 'sdq-li__note'));

    if (active && current) {
      const box = el('div', undefined, 'live-interview-question', 'sdq-li__q');
      box.dataset.questionId = current.id;
      box.append(el('small', tReplace('liveInterview.questionN', { n: asked.length, max: INTERVIEW_MAX_QUESTIONS })), el('strong', current.text[locale], 'live-interview-text'));
      const area = el('textarea', undefined, 'live-interview-answer');
      area.setAttribute('aria-label', t('liveInterview.answerLabel'));
      area.placeholder = t('liveInterview.placeholder');
      area.maxLength = INTERVIEW_ANSWER_MAX_CHARS;
      area.value = draft;
      area.disabled = grading;
      area.addEventListener('input', () => {
        draft = area.value;
      });
      const row = el('div', undefined, undefined, 'sdq-li__row');
      const send = btn(t(grading ? 'liveInterview.grading' : 'liveInterview.send'), 'live-interview-send', true);
      send.disabled = grading;
      send.addEventListener('click', () => submit(area.value));
      const skip = btn(t('liveInterview.skip'), 'live-interview-skip');
      skip.disabled = grading;
      skip.addEventListener('click', () => submit(''));
      row.append(send);
      if (voiceOk) {
        const mic = btn(t(listening ? 'liveInterview.micStop' : 'liveInterview.mic'), 'live-interview-mic', false);
        mic.classList.add('sdq-li__mic');
        mic.setAttribute('aria-pressed', String(listening));
        mic.disabled = grading;
        mic.addEventListener('click', () => {
          if (listening) {
            stopListening();
            render();
            return;
          }
          const base = area.value.trim();
          dictation = startDictation({
            locale,
            onText: (text) => {
              draft = `${base} ${text}`.trim();
              const live = root.querySelector<HTMLTextAreaElement>('[data-testid="live-interview-answer"]');
              if (live) live.value = draft;
            },
            onEnd: (reason) => {
              dictation = null;
              listening = false;
              if (reason === 'denied') notice = t('liveInterview.micDenied');
              render();
            },
          });
          listening = dictation !== null;
          if (!listening) notice = t('liveInterview.micDenied');
          render();
        });
        row.append(mic);
      }
      row.append(skip);
      box.append(area, row);
      if (listening) box.append(el('p', t('liveInterview.listening'), 'live-interview-listening', 'sdq-li__note'));
      else if (!voiceOk) box.append(el('p', t('liveInterview.micUnsupported'), 'live-interview-no-voice', 'sdq-li__note'));
      root.append(box);
    } else if (active) {
      if (lastResult?.result) root.append(feedbackBox(lastResult));
      const more = nextInterviewQuestion(buildInterviewQuestions(opts.problemId, opts.getGraph()), { asked: askedIds(), forced: true });
      if (asked.length >= INTERVIEW_MAX_QUESTIONS) root.append(el('p', tReplace('liveInterview.done', { max: INTERVIEW_MAX_QUESTIONS }), 'live-interview-done'));
      else if (opts.getGraph().nodes.length === 0) root.append(el('p', t('liveInterview.empty'), 'live-interview-waiting'));
      else root.append(el('p', t('liveInterview.waiting'), 'live-interview-waiting'));
      if (more) {
        const row = el('div', undefined, undefined, 'sdq-li__row');
        const next = btn(t('liveInterview.next'), 'live-interview-next');
        next.addEventListener('click', forceNext);
        row.append(next);
        root.append(row);
      }
    } else if (lastResult?.result) {
      root.append(feedbackBox(lastResult));
    }

    const done = asked.filter((a) => a.result && a !== lastResult);
    if (done.length > 0) {
      root.append(el('p', t('liveInterview.history')));
      const list = el('ol', undefined, 'live-interview-history', 'sdq-li__hist');
      for (const a of done) list.append(el('li', `${a.question.text[locale]} · ${a.result!.score > 0 ? tReplace('liveInterview.score', { score: a.result!.score }) : t('liveInterview.skipped')}`));
      root.append(list);
    }
    publish();
  }

  function feedbackBox(a: Asked): HTMLElement {
    const r = a.result!;
    const locale = getLocale();
    const box = el('div', undefined, 'live-interview-feedback', 'sdq-li__q');
    box.dataset.mode = r.mode;
    box.append(el('small', a.question.text[locale]), el('span', tReplace('liveInterview.score', { score: r.score }), 'live-interview-score', 'sdq-li__score'));
    const labels = a.question.concepts.filter((c) => r.hit.includes(c.id)).map((c) => c.label[locale]);
    if (labels.length) box.append(el('p', tReplace('liveInterview.hit', { list: labels.join(', ') })));
    const fb = el('ul', undefined, undefined, 'sdq-li__fb');
    for (const line of r.feedback) fb.append(el('li', line));
    box.append(fb);
    if (r.followUp) box.append(el('p', tReplace('liveInterview.followUp', { q: r.followUp }), 'live-interview-followup'));
    box.append(el('p', t(r.mode === 'ai' ? (r.source === 'own' ? 'liveInterview.mode.own' : 'liveInterview.mode.ai') : 'liveInterview.mode.rules'), 'live-interview-mode', 'sdq-li__note'));
    return box;
  }

  function start(): void {
    if (active) return;
    active = true;
    notice = null;
    lastResult = null;
    snapshot(opts.getGraph());
    forceNext();
  }

  function stop(): void {
    active = false;
    stopListening();
    if (current) {
      asked.pop();
      current = null;
    }
    render();
  }

  const onLocale = (): void => {
    vault?.setLocale(getLocale() === 'en' ? 'en' : 'pt-BR');
    renderOwn();
    render();
  };
  window.addEventListener(LOCALE_CHANGE_EVENT, onLocale);
  render();
  renderOwn();

  return {
    root,
    graphChanged: () => {
      if (!active) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(evaluate, opts.settleMs ?? 900);
    },
    tally,
    isActive: () => active,
    start,
    destroy: () => {
      if (timer) clearTimeout(timer);
      stopListening();
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocale);
      vault?.destroy();
      root.remove();
      if (typeof window !== 'undefined' && window.__GAME_STATE__) window.__GAME_STATE__.liveInterview = null;
    },
  };
}
