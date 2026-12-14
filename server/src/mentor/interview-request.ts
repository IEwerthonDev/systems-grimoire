import {
  buildInterviewPrompt,
  buildInterviewQuestions,
  clampInterviewAiScore,
  gradeInterviewAnswer,
  INTERVIEW_ANSWER_MAX_CHARS,
  interviewFeedback,
  interviewGraph,
  isShareableProblemId,
  neutralizeRealBrands,
  type ArchitectureGraph,
  type InterviewGrade,
  type Locale,
} from '@sdq/shared';
import { createJudgeLlmClient } from '../judge/handle-judge-request';
import { shouldUseMock, type LlmClient } from '../judge/mock-llm-client';
import { logRouteError } from '../observability/route-error-log';
import { BusyError, type ConcurrencyGate } from '../platform/concurrency';
import { graphBoundsError } from '../platform/input-limits';
import { withTimeout } from '../platform/timeout';

/** Corpo da avaliação de uma resposta do entrevistador ao vivo (AD-176), no mesmo `POST /api/mentor`. */
export interface InterviewRequest {
  problemId: string;
  graph: ArchitectureGraph;
  questionId: string;
  answer: string;
  locale: Locale;
}

export interface InterviewResult {
  kind: 'interview';
  mode: 'ai' | 'rules';
  questionId: string;
  score: number;
  hit: string[];
  missed: string[];
  feedback: string[];
  followUp?: string;
}

export function isInterviewBody(body: unknown): boolean {
  return Boolean(body && typeof body === 'object' && (body as Record<string, unknown>).kind === 'interview');
}

export function parseInterviewBody(body: unknown): { ok: true; input: InterviewRequest } | { ok: false; message: string } {
  const r = (body ?? {}) as Record<string, unknown>;
  if (!isShareableProblemId(r.problemId)) return { ok: false, message: 'unknown problemId' };
  const g = r.graph as { nodes?: unknown; edges?: unknown } | undefined;
  if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.edges)) return { ok: false, message: 'graph must include nodes and edges arrays' };
  const bounds = graphBoundsError({ nodes: g.nodes, edges: g.edges });
  if (bounds) return { ok: false, message: bounds };
  if (typeof r.questionId !== 'string' || r.questionId.length === 0 || r.questionId.length > 200) return { ok: false, message: 'questionId must be a string' };
  if (typeof r.answer !== 'string' || r.answer.length > INTERVIEW_ANSWER_MAX_CHARS) {
    return { ok: false, message: `answer must be a string up to ${INTERVIEW_ANSWER_MAX_CHARS} characters` };
  }
  if (r.locale !== undefined && r.locale !== 'en' && r.locale !== 'pt-BR') return { ok: false, message: 'locale must be "en" or "pt-BR" when provided' };
  return { ok: true, input: { problemId: r.problemId, graph: r.graph as ArchitectureGraph, questionId: r.questionId, answer: r.answer, locale: (r.locale as Locale) ?? 'pt-BR' } };
}

function rulesResult(questionId: string, grade: InterviewGrade, feedback: string[]): InterviewResult {
  return { kind: 'interview', mode: 'rules', questionId, score: grade.score, hit: grade.hit, missed: grade.missed, feedback };
}

/**
 * A pergunta é refeita aqui a partir do desenho (o texto do cliente não entra no prompt); a nota por regras sai sempre
 * e a IA, com chave, só afina dentro de ±15 e escreve o retorno e a pergunta seguinte, sem marca real (AD-166).
 */
export async function handleInterviewRequest(options: {
  body: unknown;
  env: NodeJS.ProcessEnv;
  llmClient?: LlmClient;
  gate: ConcurrencyGate;
  timeoutMs?: number;
}): Promise<{ status: number; headers?: Record<string, string>; body: Record<string, unknown> }> {
  const parsed = parseInterviewBody(options.body);
  if (!parsed.ok) return { status: 400, body: { error: 'Invalid request', message: parsed.message } };
  const { problemId, graph, questionId, answer, locale } = parsed.input;
  const question = buildInterviewQuestions(problemId, graph).find((q) => q.id === questionId);
  if (!question) return { status: 409, body: { error: 'Stale question', message: 'The design no longer raises this question' } };
  const grade = gradeInterviewAnswer(question, answer, interviewGraph(problemId, graph));
  const rules = rulesResult(questionId, grade, interviewFeedback(question, grade, locale));
  if (grade.words === 0 || (shouldUseMock(options.env) && !options.llmClient)) return { status: 200, body: { ...rules } };
  const client = createJudgeLlmClient(options.env, options.llmClient);
  if (!client) return { status: 200, body: { ...rules } };
  try {
    const json = await options.gate.run(() =>
      withTimeout(
        client.completeJson<{ score?: unknown; feedback?: unknown; followUp?: unknown }>({
          role: 'pragmatic',
          graph,
          locale,
          text: buildInterviewPrompt({ question, answer, graph: interviewGraph(problemId, graph), grade, locale }),
          problemId: '__sandbox__',
        }),
        options.timeoutMs ?? 20_000,
        'AI interviewer',
      ),
    );
    const clean = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? neutralizeRealBrands(v.trim().slice(0, 800), locale) : null);
    const feedback = clean(json.feedback);
    const followUp = clean(json.followUp);
    const body: InterviewResult = {
      ...rules,
      mode: 'ai',
      score: clampInterviewAiScore(json.score, grade.score),
      feedback: feedback ? [feedback] : rules.feedback,
      ...(followUp ? { followUp } : {}),
    };
    return { status: 200, headers: { 'X-Mentor-Mode': 'ai' }, body: { ...body } };
  } catch (err) {
    if (!(err instanceof BusyError)) logRouteError('POST /api/mentor (interview AI)', err);
    return { status: 200, headers: { 'X-Mentor-Mode': 'fallback' }, body: { ...rules } };
  }
}
