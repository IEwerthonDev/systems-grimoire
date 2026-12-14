import {
  analyzeRequirementCoverage,
  applyVerdictRules,
  combineJudgeScore,
  evaluateRequirementContract,
  evaluateStructuralRubric,
  getMission,
  getProblem,
  goalCeiling,
  JUDGE_VERSION,
  type ContractReport,
  type Problem,
  type FeedbackItem,
  type JudgeInput,
  type JudgePartialResult,
  type JudgeResult,
  type Locale,
  type MissionWorkload,
  type ReqCoverageItem,
  type StructuralReport,
  type Verdict,
} from '@sdq/shared';
import type { LlmClient } from './mock-llm-client';
import { resolveJudgeLocale } from './locale';
import { AI_ADJUST_MAX, AI_ADJUST_MIN, buildJudgePrompt } from './prompts';
import { asPartial, parseJudgeOutput } from './llm-output';

const STATUS_RANK: Record<ReqCoverageItem['status'], number> = {
  missing: 0,
  partial: 1,
  covered: 2,
};

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

const FEEDBACK_SEVERITIES: ReadonlySet<string> = new Set(['blocker', 'major', 'minor']);

/**
 * Coerce LLM feedback lists into `FeedbackItem[]` (legacy shape, kept for tools and tests).
 * Strings carry no severity, and a "blocker" becomes "major" (AD-132): the AI can never fake an AD-016 blocker.
 */
export function coerceFeedbackItems(value: unknown): FeedbackItem[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const items: FeedbackItem[] = [];
  for (const raw of value) {
    if (typeof raw === 'string') {
      const text = raw.trim();
      if (text.length > 0) {
        items.push({ title: text, explanation: text, howToImprove: '', whyItMatters: '' });
      }
      continue;
    }
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      continue;
    }

    const record = raw as Record<string, unknown>;
    const title = typeof record.title === 'string' ? record.title.trim() : '';
    const explanation = typeof record.explanation === 'string' ? record.explanation : '';
    if (title.length === 0 && explanation.trim().length === 0) {
      continue;
    }

    const item: FeedbackItem = {
      title: title.length > 0 ? title : explanation,
      explanation,
      howToImprove: typeof record.howToImprove === 'string' ? record.howToImprove : '',
      whyItMatters: typeof record.whyItMatters === 'string' ? record.whyItMatters : '',
    };
    if (typeof record.severity === 'string' && FEEDBACK_SEVERITIES.has(record.severity)) {
      // AD-132: only the engine creates blockers; an AI "blocker" is at most a major.
      item.severity = record.severity === 'blocker' ? 'major' : (record.severity as FeedbackItem['severity']);
    }
    if (Array.isArray(record.relatedComponents)) {
      item.relatedComponents = record.relatedComponents.filter(
        (component): component is string => typeof component === 'string',
      );
    }
    if (Array.isArray(record.nodeIds)) item.nodeIds = record.nodeIds.filter((id): id is string => typeof id === 'string');
    if (typeof record.evidence === 'string') item.evidence = record.evidence;
    items.push(item);
  }
  return items;
}

/**
 * Coerce LLM JSON into a safe JudgePartialResult.
 * Live models sometimes omit arrays or return objects — that used to crash mergeConsensus.
 */
export function normalizeJudgePartialResult(raw: unknown): JudgePartialResult {
  const value =
    raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const score = typeof value.score === 'number' && Number.isFinite(value.score) ? value.score : 0;
  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    strengths: coerceFeedbackItems(value.strengths),
    criticalIssues: coerceFeedbackItems(value.criticalIssues),
    improvements: coerceFeedbackItems(value.improvements),
    requirementCoverage: asArray<ReqCoverageItem>(value.requirementCoverage),
    rationale: typeof value.rationale === 'string' ? value.rationale : '',
  };
}

function dedupeFeedbackItems(items: FeedbackItem[]): FeedbackItem[] {
  const seen = new Set<string>();
  const merged: FeedbackItem[] = [];
  for (const item of items) {
    if (seen.has(item.title)) {
      continue;
    }
    seen.add(item.title);
    merged.push(item);
  }
  return merged;
}

/** Match keys tolerant to case, accents, punctuation, and spacing (AD-036). */
function coverageKey(requirement: string): string {
  return requirement
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function mergeReqCoverageItems(items: ReqCoverageItem[]): Map<string, ReqCoverageItem> {
  const byRequirement = new Map<string, ReqCoverageItem>();
  for (const item of items) {
    if (typeof item?.requirement !== 'string' || !(item.status in STATUS_RANK)) {
      continue;
    }
    const key = coverageKey(item.requirement);
    const existing = byRequirement.get(key);
    if (!existing || STATUS_RANK[item.status] < STATUS_RANK[existing.status]) {
      byRequirement.set(key, item);
    }
  }
  return byRequirement;
}

function defaultCoverageExplanation(
  status: ReqCoverageItem['status'],
  type: ReqCoverageItem['type'],
  locale: Locale,
): string {
  if (locale === 'en') {
    if (status === 'covered') {
      return 'Declared requirement is reflected in the submitted architecture layers.';
    }
    if (status === 'partial') {
      return type === 'functional'
        ? 'Architecture hints at this behavior but lacks explicit components or paths.'
        : 'Non-functional target is partially addressed; scaling or latency gaps remain.';
    }
    return 'No clear component or data path in the graph covers this declared requirement.';
  }

  if (status === 'covered') {
    return 'O requisito declarado aparece nas camadas da arquitetura enviada.';
  }
  if (status === 'partial') {
    return type === 'functional'
      ? 'A arquitetura sugere esse comportamento, mas faltam componentes ou caminhos explícitos.'
      : 'O alvo não funcional está parcialmente coberto; ainda há lacunas de escala ou latência.';
  }
  return 'Não há componente ou caminho de dados claro cobrindo este requisito declarado.';
}

/** The mission load (AD-069) the measured clauses use; the free lab keeps the player's own load. */
function missionLoad(input: JudgeInput): { workload?: MissionWorkload } {
  const mission = input.mode === 'sandbox' ? undefined : getMission(input.problemId);
  return mission ? { workload: mission.workload } : {};
}

/**
 * Coverage for every declared requirement: graph analysis is the base (AD-036), and LLM items
 * matched by normalized text may only downgrade the status — never invent "covered" (JR-02).
 */
export function buildRequirementCoverage(
  input: JudgeInput,
  rigorous: JudgePartialResult,
  pragmatic: JudgePartialResult,
): ReqCoverageItem[] {
  const locale = resolveJudgeLocale(input);
  const fromLlm = mergeReqCoverageItems([
    ...asArray<ReqCoverageItem>(rigorous.requirementCoverage),
    ...asArray<ReqCoverageItem>(pragmatic.requirementCoverage),
  ]);
  const base = analyzeRequirementCoverage({
    requirements: input.requirements,
    graph: input.graph,
    locale,
    ...missionLoad(input),
  });

  return base.map((item) => {
    const llm = fromLlm.get(coverageKey(item.requirement));
    if (!llm || STATUS_RANK[llm.status] >= STATUS_RANK[item.status]) {
      return item;
    }
    const explanation =
      typeof llm.explanation === 'string' && llm.explanation.trim().length > 0
        ? llm.explanation
        : defaultCoverageExplanation(llm.status, item.type, locale);
    return { ...item, status: llm.status, explanation };
  });
}

/** Open goals named for the summary, so the screen never says "meets the expectations" without the seal (AD-129). */
function openGoalNames(report: StructuralReport | undefined, problemId: string, locale: Locale): string[] {
  const goals = report?.goals;
  if (!goals) return [];
  const mission = getMission(problemId);
  const names = goals.openStepIds.map((id) => mission?.steps.find((s) => s.id === id)?.title[locale] ?? id);
  if (!goals.objectiveDone) names.push(locale === 'en' ? 'the objective' : 'o objetivo');
  return names;
}

export function buildSummary(verdict: Verdict, score: number, locale: Locale, openGoals: string[] = []): string {
  const open = openGoals.join(', ');
  if (locale === 'en') {
    if (verdict === 'PASS' && openGoals.length === 0) {
      return `Your architecture scored ${score}/100 and meets every goal of this mission.`;
    }
    if (verdict === 'PASS') {
      return `Your architecture scored ${score}/100, but goals are still open for the seal: ${open}.`;
    }
    if (verdict === 'PARTIAL') {
      return openGoals.length > 0
        ? `Your design scored ${score}/100. It holds part of the mission; still open: ${open}.`
        : `Your design scored ${score}/100. It covers basics but still has gaps to close before production readiness.`;
    }
    return openGoals.length > 0
      ? `Your design scored ${score}/100 and does not pass yet. Open goals: ${open}.`
      : `Your design scored ${score}/100. Critical layering or scalability issues must be fixed before this solution is viable.`;
  }

  if (verdict === 'PASS' && openGoals.length === 0) {
    return `Sua arquitetura fez ${score}/100 e cumpre todas as metas desta missão.`;
  }
  if (verdict === 'PASS') {
    return `Sua arquitetura fez ${score}/100, mas ainda faltam metas para o selo: ${open}.`;
  }
  if (verdict === 'PARTIAL') {
    return openGoals.length > 0
      ? `Seu design fez ${score}/100. Aguenta parte da missão; ainda falta: ${open}.`
      : `Seu design fez ${score}/100. Cobre o básico, mas ainda há lacunas antes de estar pronto para produção.`;
  }
  return openGoals.length > 0
    ? `Seu design fez ${score}/100 e ainda não passa. Metas abertas: ${open}.`
    : `Seu design fez ${score}/100. Problemas críticos de layering ou escalabilidade precisam ser corrigidos antes desta solução ser viável.`;
}

function firstIssueStep(issue: FeedbackItem): string {
  const title = issue.title.trim();
  const how = issue.howToImprove?.trim() ?? '';
  return how ? `${title} — ${how}` : title;
}

function contractNextStep(contract: ContractReport | null | undefined, locale: Locale): string | null {
  if (!contract) return null;
  const broken = contract.clauses.find((c) => c.status === 'missing' || c.status === 'partial');
  if (broken) {
    return locale === 'en' ? `Keep your promise: "${broken.text}" is not on the drawing yet.` : `Cumpra o que prometeu: "${broken.text}" ainda não aparece no desenho.`;
  }
  if (contract.skipped.length > 0 || contract.decoysPicked > 0) {
    return locale === 'en'
      ? 'Review your requirements: pick what the client asked for and drop what is out of scope.'
      : 'Revise os requisitos: escolha o que o cliente pediu e tire o que está fora do escopo.';
  }
  return null;
}

function buildNextStep(verdict: Verdict, criticalIssues: FeedbackItem[], locale: Locale, contract?: ContractReport | null): string {
  const fromContract = verdict !== 'PASS' && criticalIssues.length === 0 ? contractNextStep(contract, locale) : null;
  if (fromContract) return fromContract;
  if (locale === 'en') {
    if (verdict === 'PASS') {
      return 'Review improvements for polish, then try a harder problem or add redundancy details.';
    }
    if (criticalIssues.length > 0) {
      return `Start with: ${firstIssueStep(criticalIssues[0]!)}`;
    }
    return 'Add missing tiers (cache, load balancing, or app layer) and reconnect the data flow.';
  }

  if (verdict === 'PASS') {
    return 'Revise as melhorias para polir o design e depois tente um problema mais difícil ou detalhe a redundância.';
  }
  if (criticalIssues.length > 0) {
    return `Comece por: ${firstIssueStep(criticalIssues[0]!)}`;
  }
  return 'Adicione camadas faltantes (cache, load balancing ou app) e reconecte o fluxo de dados.';
}

/** Merge dual judge partial results into consensus fields (verdict applied in judgeSubmission). */
export function mergeConsensus(
  rigorous: JudgePartialResult,
  pragmatic: JudgePartialResult,
  input: JudgeInput,
): Pick<
  JudgeResult,
  'score' | 'strengths' | 'criticalIssues' | 'improvements' | 'requirementCoverage' | 'judgeDebate'
> {
  const left = normalizeJudgePartialResult(rigorous);
  const right = normalizeJudgePartialResult(pragmatic);
  const score = Math.min(left.score, right.score);
  const locale = resolveJudgeLocale(input);
  const criticalIssues = dedupeFeedbackItems([
    ...left.criticalIssues,
    ...right.criticalIssues,
  ]);

  return {
    score,
    strengths: dedupeFeedbackItems([...left.strengths, ...right.strengths]),
    criticalIssues,
    improvements: dedupeFeedbackItems([...left.improvements, ...right.improvements]),
    requirementCoverage: buildRequirementCoverage(input, left, right),
    judgeDebate: {
      rigorous: left.rationale,
      pragmatic: right.rationale,
      consensus:
        locale === 'en'
          ? `The AI judge gave ${score}/100; it moves the engine's score by at most ${AI_ADJUST_MIN}..+${AI_ADJUST_MAX}.`
          : `A IA deu ${score}/100; ela mexe na nota do motor no máximo ${AI_ADJUST_MIN}..+${AI_ADJUST_MAX}.`,
    },
  };
}

export class UnknownProblemError extends Error {
  constructor(problemId: string) {
    super(`Unknown problem: ${problemId}`);
    this.name = 'UnknownProblemError';
  }
}

function llmConfigNote(locale: Locale): string {
  if (locale === 'en') {
    return 'Configure LLM_API_KEY for richer dual-judge narrative. This result is structural-only.';
  }
  return 'Configure LLM_API_KEY para narrativa dual-judge mais rica. Este resultado é apenas estrutural.';
}

function structuralCoverage(input: JudgeInput, locale: Locale): ReqCoverageItem[] {
  return analyzeRequirementCoverage({
    requirements: input.requirements,
    graph: input.graph,
    locale,
    ...missionLoad(input),
  });
}

/** Build a JudgeResult from StructuralReport only (no LLM / no shortener golden fixtures). */
export function buildStructuralOnlyResult(
  report: StructuralReport,
  input: JudgeInput,
): JudgeResult {
  const locale = resolveJudgeLocale(input);
  const criticalIssues = [...report.blockers, ...report.majors];
  const problem = getProblem(input.problemId);
  const contract = problem ? judgeContract(problem, input, locale) : null;
  const score = combineJudgeScore({
    structural: report.scoreBeforeBudget,
    contract: contract?.score ?? null,
    llm: null,
    budgetPenalty: report.budget?.penalty ?? 0,
    contractWeighting: input.mode === 'interview' ? 'weighted' : 'bonus',
    ceiling: goalCeiling(report.goals),
  });
  const verdict = applyVerdictRules(score, criticalIssues);
  const note = llmConfigNote(locale);
  const scaleNarrative = report.scaleChecklistLines.join('\n');
  const summary = buildSummary(verdict, score, locale, openGoalNames(report, input.problemId, locale));
  const structuralNote = locale === 'en' ? 'Structural evaluation (deterministic engine), no AI.' : 'Avaliação estrutural (motor determinístico), sem IA.';

  return {
    verdict,
    score,
    summary: `${summary} ${note}`,
    nextStep: buildNextStep(verdict, criticalIssues, locale, contract),
    strengths: report.strengths,
    criticalIssues,
    improvements: [],
    requirementCoverage: structuralCoverage(input, locale),
    judgeDebate: {
      rigorous: note,
      pragmatic: note,
      // The collapsed result shows the consensus: it says what is open, never "meets" without the seal (AD-129).
      consensus: `${summary} ${structuralNote}`,
    },
    scaleNarrative,
    structuralCodes: report.codes,
    ...budgetField(report),
    ...(contract ? { contract } : {}),
    judgeVersion: JUDGE_VERSION,
  };
}

/**
 * The requirements contract the player signed (F1). The free lab has nothing to promise, so it has none;
 * a quest without suggested requirements has none either.
 */
export function judgeContract(problem: Problem, input: JudgeInput, locale: Locale): ContractReport | null {
  if (input.mode === 'sandbox') return null;
  const report = evaluateRequirementContract({
    problem,
    mission: getMission(problem.id) ?? null,
    requirements: input.requirements,
    graph: input.graph,
    locale,
  });
  return report.applicable ? report : null;
}

/** Deterministic structural-only judgment (mock / no LLM key path). */
export function judgeStructuralOnly(input: JudgeInput): JudgeResult {
  const problem = getProblem(input.problemId);
  if (!problem) {
    throw new UnknownProblemError(input.problemId);
  }
  const locale = resolveJudgeLocale(input);
  const report = evaluateStructuralRubric({
    problem,
    graph: input.graph,
    locale,
  });
  return buildStructuralOnlyResult(report, { ...input, locale });
}

type LlmConsensus = ReturnType<typeof mergeConsensus>;

function budgetField(report: StructuralReport): Pick<JudgeResult, 'budget'> {
  const b = report.budget;
  if (!b) return {};
  return {
    budget: {
      costUsd: b.costUsd,
      capUsd: b.capUsd,
      status: b.status,
      penalty: b.penalty,
      enforcement: b.enforcement,
      capacityOk: b.capacityOk,
    },
  };
}

/**
 * Inject structural blockers/majors into LLM consensus (JR-10–JR-12).
 * LLM cannot clear structural blockers into PASS/PARTIAL.
 */
export function mergeWithStructuralHardGate(
  llmConsensus: LlmConsensus,
  report: StructuralReport,
  input: JudgeInput,
  scaleNarrative = '',
): JudgeResult {
  const locale = resolveJudgeLocale(input);
  const criticalIssues = dedupeFeedbackItems([
    ...report.blockers,
    ...report.majors,
    ...llmConsensus.criticalIssues,
  ]);
  const problem = getProblem(input.problemId);
  const contract = problem ? judgeContract(problem, input, locale) : null;
  // C5: one criterion on both paths; AD-051's soft-cap penalty still comes last.
  const score = combineJudgeScore({
    structural: report.scoreBeforeBudget,
    contract: contract?.score ?? null,
    llm: llmConsensus.score,
    budgetPenalty: report.budget?.penalty ?? 0,
    contractWeighting: input.mode === 'interview' ? 'weighted' : 'bonus',
    ceiling: goalCeiling(report.goals),
  });
  const verdict = applyVerdictRules(score, criticalIssues);

  return {
    ...llmConsensus,
    ...(contract ? { contract } : {}),
    score,
    criticalIssues,
    verdict,
    summary: buildSummary(verdict, score, locale, openGoalNames(report, input.problemId, locale)),
    nextStep: buildNextStep(verdict, criticalIssues, locale, contract),
    scaleNarrative,
    structuralCodes: report.codes,
    ...budgetField(report),
    judgeVersion: JUDGE_VERSION,
  };
}

/** Run dual-judge orchestration: structural → LLM (with findings, goals and contract) → combined score → AD-016. */
export async function judgeSubmission(input: JudgeInput, client: LlmClient): Promise<JudgeResult> {
  const problem = getProblem(input.problemId);
  if (!problem) {
    throw new UnknownProblemError(input.problemId);
  }

  const locale = resolveJudgeLocale(input);
  const normalizedInput: JudgeInput = { ...input, locale };

  const report = evaluateStructuralRubric({
    problem,
    graph: input.graph,
    locale,
  });

  // AD-132: one call, rules in system and data in user; the answer is validated (ids, evidence, no blocker)
  // and anything outside the schema throws, so the caller falls back to the deterministic judge.
  const prompt = buildJudgePrompt(problem, normalizedInput, report);
  const raw = await client.completeJson<unknown>({
    role: 'rigorous',
    graph: input.graph,
    locale,
    problemId: input.problemId,
    system: prompt.system,
    text: prompt.user,
  });
  const out = parseJudgeOutput(raw, input.graph, locale);
  const partial = asPartial(out);
  const merged = mergeConsensus(partial, partial, normalizedInput);
  const result = mergeWithStructuralHardGate(merged, report, normalizedInput, report.scaleChecklistLines.join('\n'));
  const adjust = result.score - combineJudgeScore({
    structural: report.scoreBeforeBudget,
    contract: result.contract?.score ?? null,
    llm: null,
    budgetPenalty: report.budget?.penalty ?? 0,
    contractWeighting: input.mode === 'interview' ? 'weighted' : 'bonus',
    ceiling: goalCeiling(report.goals),
  });
  const adjustText =
    locale === 'en'
      ? `The AI adjusted the engine's score by ${adjust >= 0 ? '+' : ''}${adjust} (allowed ${AI_ADJUST_MIN}..+${AI_ADJUST_MAX}).`
      : `A IA ajustou a nota do motor em ${adjust >= 0 ? '+' : ''}${adjust} (limite ${AI_ADJUST_MIN}..+${AI_ADJUST_MAX}).`;
  return {
    ...result,
    judgeDebate: { rigorous: out.rigorous, pragmatic: out.pragmatic, consensus: `${result.summary} ${adjustText}` },
  };
}
