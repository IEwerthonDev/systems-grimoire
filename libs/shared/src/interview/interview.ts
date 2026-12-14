import { mentorNodeNames } from '../mentor/mentor-prompt';
import { componentDisplayName } from '../catalog/component-catalog';
import { getMission } from '../missions/fichas';
import { withMissionWorkload } from '../missions/mission-load';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import { normalizeGraph, SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';
import type { Locale } from '../schema/problem';
import { analyzeTopology } from '../simulation/analyze-topology';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { CONCEPTS, foldText, hasAnyTerm, hasTerm, JUSTIFICATION_MARKERS, type InterviewConcept } from './concepts';

export type InterviewTopic = 'bottleneck' | 'spof' | 'queue' | 'cache' | 'cost' | 'database' | 'replica' | 'balancer' | 'cdn' | 'limiter' | 'tradeoff';

/** Uma pergunta do entrevistador ao vivo (AD-176), tirada do desenho e do motor: nunca da IA. */
export interface InterviewQuestion {
  /** `<tópico>:<id da peça>` (ou `*`): a mesma pergunta não volta para a mesma peça. */
  id: string;
  topic: InterviewTopic;
  nodeIds: string[];
  text: Record<Locale, string>;
  concepts: InterviewConcept[];
  /** Quantas ideias a resposta precisa tocar para a parte de conteúdo valer inteira. */
  need: number;
  /** Número que o motor deu e que a resposta deveria chegar perto (pergunta de custo). */
  expect?: { value: number; unit: 'usd' };
  priority: number;
}

export interface InterviewGrade {
  /** 0–100: conteúdo 60, porquê 20, número 10, peça nomeada 10; resposta curta para em 30. */
  score: number;
  hit: string[];
  missed: string[];
  justified: boolean;
  quantified: boolean;
  specific: boolean;
  words: number;
}

/** Quantas perguntas uma entrevista faz: uma entrevista de verdade tem tempo para poucas. */
export const INTERVIEW_MAX_QUESTIONS = 6;
export const INTERVIEW_ANSWER_MAX_CHARS = 2_000;
const SHORT_ANSWER_WORDS = 5;
const SHORT_ANSWER_CAP = 30;

const QUEUES = new Set(['message_queue', 'kafka', 'pub_sub']);
const BALANCERS = new Set(['load_balancer', 'api_gateway', 'reverse_proxy']);
const COMPUTE = new Set(['app_server', 'microservice', 'worker', 'serverless', 'websocket_gateway', 'game_server', 'auth_service']);

function nf(locale: Locale, n: number): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 0 }).format(n);
}

function both(pt: string, en: string): Record<Locale, string> {
  return { 'pt-BR': pt, en };
}

/** O desenho na carga em que ele é avaliado: a da ficha na missão, a do próprio desenho no Laboratório. */
export function interviewGraph(problemId: string, graph: ArchitectureGraph): ArchitectureGraph {
  const g = normalizeGraph(graph);
  const mission = problemId === SANDBOX_PROBLEM_ID ? undefined : getMission(problemId);
  return mission ? withMissionWorkload(g, mission.workload) : g;
}

/**
 * Todas as perguntas que o desenho permite agora, da mais urgente à menos: gargalo e ponto único primeiro (o motor
 * acusou), depois o porquê de cada peça que muda o comportamento (fila, cache, banco, réplica, balanceador, CDN,
 * limitador), o custo no pico e, por fim, o trade-off geral.
 */
export function buildInterviewQuestions(problemId: string, rawGraph: ArchitectureGraph): InterviewQuestion[] {
  const graph = interviewGraph(problemId, rawGraph);
  if (graph.nodes.length === 0) return [];
  const names = mentorNodeNames(graph);
  const name = (id: string): string => names.get(id) ?? id;
  const ev = evaluateSimulation(graph, null);
  const findings = analyzeTopology(graph);
  const out: InterviewQuestion[] = [];
  const seen = new Set<string>();
  const push = (q: InterviewQuestion): void => {
    if (seen.has(q.id)) return;
    seen.add(q.id);
    out.push(q);
  };
  const first = (code: string): string | undefined => findings.find((f) => f.code === code)?.nodeIds[0];
  const byType = (pred: (n: ComponentNode) => boolean): ComponentNode | undefined => graph.nodes.find(pred);

  const hot = first('BOTTLENECK');
  if (hot) {
    const pct = Math.round((ev.runtime[hot]?.utilization ?? 1) * 100);
    push({
      id: `bottleneck:${hot}`,
      topic: 'bottleneck',
      nodeIds: [hot],
      text: both(
        `A peça “${name(hot)}” está em ${pct}% de uso nessa carga. O que você faz e por quê?`,
        `${name(hot)} is at ${pct}% utilization at this load. What do you do, and why?`,
      ),
      concepts: [CONCEPTS.scale, CONCEPTS.cache, CONCEPTS.queue, CONCEPTS.shard, CONCEPTS.readReplica],
      need: 2,
      priority: 100,
    });
  }
  const spof = first('SPOF');
  if (spof) {
    push({
      id: `spof:${spof}`,
      topic: 'spof',
      nodeIds: [spof],
      text: both(
        `Se a peça “${name(spof)}” cair agora, o que o usuário sente? Como você evita isso?`,
        `If ${name(spof)} dies right now, what does the user feel? How do you avoid it?`,
      ),
      concepts: [CONCEPTS.outage, CONCEPTS.redundancy],
      need: 2,
      priority: 90,
    });
  }
  const queue = byType((n) => QUEUES.has(n.type));
  if (queue) {
    push({
      id: `queue:${queue.id}`,
      topic: 'queue',
      nodeIds: [queue.id],
      text: both(
        `Por que essa fila (“${name(queue.id)}”) aqui? O que ela resolve e o que ela custa?`,
        `Why this queue (${name(queue.id)}) here? What does it solve, and what does it cost?`,
      ),
      concepts: [CONCEPTS.spike, CONCEPTS.decouple, CONCEPTS.durability, CONCEPTS.latency],
      need: 2,
      priority: 80,
    });
  }
  const cache = byType((n) => n.type === 'cache_redis');
  if (cache) {
    push({
      id: `cache:${cache.id}`,
      topic: 'cache',
      nodeIds: [cache.id],
      text: both(
        `O que acontece se a peça “${name(cache.id)}” cair no meio do pico?`,
        `What happens if ${name(cache.id)} goes down in the middle of the peak?`,
      ),
      concepts: [CONCEPTS.originLoad, CONCEPTS.latency, CONCEPTS.mitigation],
      need: 2,
      priority: 75,
    });
  }
  const computeCount = graph.nodes.filter((n) => COMPUTE.has(n.type)).length;
  if (graph.nodes.length >= 3 && computeCount > 0 && ev.monthlyCostUsd > 0) {
    const cost = Math.round(ev.monthlyCostUsd);
    push({
      id: 'cost:*',
      topic: 'cost',
      nodeIds: [],
      text: both(
        'Quanto custa esse desenho por mês nessa carga, e qual peça pesa mais na conta?',
        'How much does this design cost per month at this load, and which piece weighs most on the bill?',
      ),
      concepts: [CONCEPTS.money, CONCEPTS.costDriver],
      need: 2,
      expect: { value: cost, unit: 'usd' },
      priority: 60,
    });
  }
  const db = byType((n) => n.type === 'sql_db' || n.type === 'nosql_db');
  if (db) {
    const kind = db.type === 'sql_db' ? 'SQL' : 'NoSQL';
    push({
      id: `database:${db.id}`,
      topic: 'database',
      nodeIds: [db.id],
      text: both(`Por que ${kind} na peça “${name(db.id)}”? O que você ganha e do que abre mão?`, `Why ${kind} for ${name(db.id)}? What do you gain and what do you give up?`),
      concepts: [CONCEPTS.consistency, CONCEPTS.dataScale, CONCEPTS.access],
      need: 2,
      priority: 55,
    });
  }
  const replicated = byType((n) => (n.type === 'sql_db' || n.type === 'nosql_db') && (n.replicas ?? 1) >= 2);
  if (replicated) {
    push({
      id: `replica:${replicated.id}`,
      topic: 'replica',
      nodeIds: [replicated.id],
      text: both(
        `A peça “${name(replicated.id)}” tem réplicas. Uma leitura pode voltar velha? Isso importa aqui?`,
        `${name(replicated.id)} has replicas. Can a read come back stale? Does it matter here?`,
      ),
      concepts: [CONCEPTS.staleness, CONCEPTS.readYourWrites],
      need: 2,
      priority: 50,
    });
  }
  const lb = byType((n) => BALANCERS.has(n.type));
  if (lb) {
    push({
      id: `balancer:${lb.id}`,
      topic: 'balancer',
      nodeIds: [lb.id],
      text: both(`Para que serve a peça “${name(lb.id)}” nesse desenho?`, `What is ${name(lb.id)} for in this design?`),
      concepts: [CONCEPTS.distribute, CONCEPTS.redundancy, CONCEPTS.scale],
      need: 2,
      priority: 45,
    });
  }
  const cdn = byType((n) => n.type === 'cdn');
  if (cdn) {
    push({
      id: `cdn:${cdn.id}`,
      topic: 'cdn',
      nodeIds: [cdn.id],
      text: both(`O que a peça “${name(cdn.id)}” tira do resto do sistema?`, `What does ${name(cdn.id)} take off the rest of the system?`),
      concepts: [CONCEPTS.edge, CONCEPTS.latency, CONCEPTS.originLoad],
      need: 2,
      priority: 40,
    });
  }
  const limiter = byType((n) => n.type === 'rate_limiter');
  if (limiter) {
    push({
      id: `limiter:${limiter.id}`,
      topic: 'limiter',
      nodeIds: [limiter.id],
      text: both(
        `A peça “${name(limiter.id)}” recusa ou segura requisições. Quem você protege e o que o cliente recebe?`,
        `${name(limiter.id)} rejects or holds requests. Who are you protecting, and what does the client get?`,
      ),
      concepts: [CONCEPTS.protect, CONCEPTS.outage, CONCEPTS.queue],
      need: 2,
      priority: 40,
    });
  }
  if (graph.nodes.length >= 2) {
    push({
      id: 'tradeoff:*',
      topic: 'tradeoff',
      nodeIds: [],
      text: both('Qual o maior trade-off desse desenho? O que você ganhou e o que pagou por isso?', 'What is the biggest trade-off in this design? What did you gain and what did you pay for it?'),
      concepts: [CONCEPTS.tradeoff, CONCEPTS.money, CONCEPTS.latency, CONCEPTS.consistency],
      need: 2,
      priority: 10,
    });
  }
  return out.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
}

/**
 * Qual pergunta fazer agora, no momento certo: a que fala de uma peça que o jogador acabou de pôr, ou um gargalo ou
 * ponto único que acabou de aparecer. Sem nada novo, o entrevistador espera (null); "Próxima pergunta" usa `forced`.
 */
export function nextInterviewQuestion(
  questions: readonly InterviewQuestion[],
  opts: { asked: ReadonlySet<string>; addedNodeIds?: readonly string[]; previousIds?: ReadonlySet<string>; forced?: boolean },
): InterviewQuestion | null {
  if (opts.asked.size >= INTERVIEW_MAX_QUESTIONS) return null;
  const open = questions.filter((q) => !opts.asked.has(q.id));
  if (opts.forced) return open[0] ?? null;
  const added = new Set(opts.addedNodeIds ?? []);
  const fresh = open.filter(
    (q) => q.nodeIds.some((id) => added.has(id)) || ((q.topic === 'bottleneck' || q.topic === 'spof') && !(opts.previousIds?.has(q.id) ?? false)),
  );
  return fresh[0] ?? null;
}

function words(folded: string): number {
  return folded.trim() ? folded.trim().split(' ').length : 0;
}

/** Números da resposta, com "k", "mil", "M": "16 mil" = 16000, "US$ 16.372" = 16372, "2,5k" = 2500. */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  const re = /(\d[\d.,]*)\s*(k|mil|m|mi|milh)?(?![\p{L}])/giu;
  for (const m of text.matchAll(re)) {
    let raw = m[1]!.replace(/[.,]$/, '');
    if (/^\d{1,3}([.,]\d{3})+$/.test(raw)) raw = raw.replace(/[.,]/g, '');
    else raw = raw.replace(',', '.');
    let n = Number(raw);
    if (!Number.isFinite(n)) continue;
    const unit = (m[2] ?? '').toLowerCase();
    if (unit === 'k' || unit === 'mil') n *= 1_000;
    else if (unit === 'm' || unit === 'mi' || unit === 'milh') n *= 1_000_000;
    out.push(n);
  }
  return out;
}

/** Termos que nomeiam as peças da pergunta: o nome no desenho e o nome da runa. */
function pieceTerms(question: InterviewQuestion, graph: ArchitectureGraph | null): string[] {
  const terms: string[] = [];
  for (const id of question.nodeIds) {
    const node = graph?.nodes.find((n) => n.id === id);
    if (!node) continue;
    if (node.label?.trim()) terms.push(foldText(node.label).trim());
    terms.push(foldText(componentDisplayName(node.type)).trim());
    const short = foldText(componentDisplayName(node.type)).trim().split(' ')[0];
    if (short && short.length >= 3) terms.push(short);
  }
  return terms.filter(Boolean);
}

/**
 * Nota da resposta sem IA: ideias tocadas (60, cheia com `need`), porquê (20), número (10; no custo, só se ficar entre
 * metade e o dobro do que o motor diz) e peça nomeada (10; perguntas sem peça dão esses 10 a quem tocou em `need` ideias).
 */
export function gradeInterviewAnswer(question: InterviewQuestion, answer: string, graph: ArchitectureGraph | null = null): InterviewGrade {
  const folded = foldText(answer.slice(0, INTERVIEW_ANSWER_MAX_CHARS));
  const count = words(folded);
  if (count === 0) return { score: 0, hit: [], missed: question.concepts.map((c) => c.id), justified: false, quantified: false, specific: false, words: 0 };
  const hit = question.concepts.filter((c) => hasAnyTerm(folded, c.terms)).map((c) => c.id);
  const missed = question.concepts.map((c) => c.id).filter((id) => !hit.includes(id));
  const justified = JUSTIFICATION_MARKERS.some((m) => hasTerm(folded, m));
  const nums = numbersIn(answer);
  const quantified = question.expect ? nums.some((n) => n >= question.expect!.value / 2 && n <= question.expect!.value * 2) : nums.length > 0;
  const terms = pieceTerms(question, graph);
  const specific = terms.length > 0 ? terms.some((t) => hasTerm(folded, t)) : hit.length >= question.need;
  let score = Math.round((60 * Math.min(hit.length, question.need)) / question.need) + (justified ? 20 : 0) + (quantified ? 10 : 0) + (specific ? 10 : 0);
  if (count < SHORT_ANSWER_WORDS) score = Math.min(score, SHORT_ANSWER_CAP);
  return { score: Math.min(100, score), hit, missed, justified, quantified, specific, words: count };
}

/** O que dizer depois da resposta, sem IA: o que faltou e como melhorar, no idioma do jogador. */
export function interviewFeedback(question: InterviewQuestion, grade: InterviewGrade, locale: Locale): string[] {
  const en = locale === 'en';
  if (grade.words === 0) return [en ? 'Skipped. In a real interview, silence counts against you: say at least what you would check.' : 'Pulou. Numa entrevista de verdade, silêncio pesa contra: diga ao menos o que você iria olhar.'];
  const lines: string[] = [];
  const lacking = question.need - Math.min(grade.hit.length, question.need);
  if (lacking > 0) {
    const labels = question.concepts.filter((c) => grade.missed.includes(c.id)).slice(0, lacking + 1).map((c) => c.label[locale]);
    lines.push(en ? `Missing: ${labels.join(', ')}.` : `Faltou falar de: ${labels.join(', ')}.`);
  }
  if (!grade.justified) lines.push(en ? 'Say the why: tie the decision to a consequence ("because…", "otherwise…").' : 'Diga o porquê: ligue a decisão a uma consequência ("porque…", "senão…").');
  if (question.expect && !grade.quantified) {
    lines.push(en ? `Put a number on it: the engine says about US$ ${nf(locale, question.expect.value)}/month.` : `Coloque um número: o motor diz cerca de US$ ${nf(locale, question.expect.value)}/mês.`);
  } else if (!grade.quantified) {
    lines.push(en ? 'A number (%, ms, req/s, US$) makes the answer convincing.' : 'Um número (%, ms, req/s, US$) deixa a resposta convincente.');
  }
  if (!grade.specific && question.nodeIds.length > 0) lines.push(en ? 'Name the piece you are talking about.' : 'Diga de qual peça você está falando.');
  if (grade.words < SHORT_ANSWER_WORDS) lines.push(en ? 'Too short: an interviewer wants two or three sentences.' : 'Curta demais: o entrevistador quer duas ou três frases.');
  if (lines.length === 0) lines.push(en ? 'Convincing: idea, reason and number. That is what the interview grades.' : 'Convincente: ideia, motivo e número. É isso que a entrevista avalia.');
  return lines;
}

export interface InterviewTally {
  /** 0–100 ou null sem pergunta feita; pergunta pulada conta 0. */
  score: number | null;
  asked: number;
  answered: number;
}

/** Nota de comunicação: média das perguntas feitas (pulada = 0). Fica ao lado da nota técnica, nunca dentro dela. */
export function tallyInterview(entries: ReadonlyArray<{ score: number | null }>): InterviewTally {
  if (entries.length === 0) return { score: null, asked: 0, answered: 0 };
  const answered = entries.filter((e) => e.score != null && e.score > 0).length;
  const sum = entries.reduce((s, e) => s + (e.score ?? 0), 0);
  return { score: Math.round(sum / entries.length), asked: entries.length, answered };
}

/** Faixa da nota de comunicação, para o rótulo ("Convincente" etc.). */
export function interviewBand(score: number): 'convincing' | 'good' | 'vague' | 'silent' {
  if (score >= 80) return 'convincing';
  if (score >= 60) return 'good';
  if (score >= 35) return 'vague';
  return 'silent';
}
