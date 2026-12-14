import { normalizeGraph } from '../schema/normalize-graph';
import type { ArchitectureFinding, ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import type { FeedbackItem } from '../schema/judge';
import type {
  Locale,
  Problem,
  StructuralAntiPattern,
  StructuralConfigRule,
  StructuralDepth,
  StructuralPathRule,
} from '../schema/problem';
import type { ComponentType } from '../schema/component-types';
import { checkPredicate, withMissionWorkload } from '../missions/evaluate-mission';
import { getMission } from '../missions/fichas';
import { runeAvailableIn } from '../missions/rune-unlocks';
import type { MissionWorkload, Predicate } from '../missions/types';
import { isCoreRealismProblem } from '../problems/structural-depth';
import { componentDisplayName } from '../catalog/component-catalog';
import { evaluateCostBudget, type CostBudgetReport } from './evaluate-cost-budget';
import { analyzeDualWrites, analyzeDuplicateWrites, analyzePaths } from '../simulation/analyze-topology';
import { duplicateWritesMatterIn } from '../simulation/idempotency';
import { evaluateSimulation } from '../simulation/evaluate-simulation';
import { profileOf } from '../simulation/component-profiles';
import { componentPurpose, findingText, ruleText } from './finding-texts';
import { evaluateMissionGoals, scoreWithGoals, type MissionGoalsReport } from './mission-goals';

export interface StructuralReport {
  problemId: string;
  depth: StructuralDepth;
  scoreHint: number;
  /** scoreHint before the cost-cap penalty, for the combined score (C5). */
  scoreBeforeBudget: number;
  blockers: FeedbackItem[];
  majors: FeedbackItem[];
  strengths: FeedbackItem[];
  scaleChecklistLines: string[];
  codes: string[];
  /** Cost cap at the reference workload (AD-051); null when the quest has none. */
  budget: CostBudgetReport | null;
  /** Mission goals inside the score (AD-129); null outside the v2 missions. */
  goals: MissionGoalsReport | null;
  /** Type-checklist score alone (components, anti-patterns, config rules), before the goals. */
  checklistScore: number;
}

export interface EvaluateStructuralRubricInput {
  problem: Problem;
  graph: ArchitectureGraph;
  locale: Locale;
}

function resolveDepth(problem: Problem): StructuralDepth {
  if (problem.rubric.structuralDepth === 'deep' || isCoreRealismProblem(problem.id)) {
    return 'deep';
  }
  return 'baseline';
}

function presentTypes(graph: ArchitectureGraph): Set<string> {
  return new Set(graph.nodes.map((n) => n.type));
}

const withArticle = (name: string): string => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;

function missingComponentMessage(type: string, locale: Locale, severity: 'blocker' | 'major' = 'blocker'): FeedbackItem {
  const name = componentDisplayName(type);
  const purpose = componentPurpose(type, locale);
  if (locale === 'en') {
    return {
      title: `Missing ${name}`,
      explanation: `This mission expects ${withArticle(name)} in the design${purpose ? `: it ${purpose}` : ''}.`,
      howToImprove: `Add ${withArticle(name)} and connect it on the request path.`,
      whyItMatters: severity === 'blocker' ? 'Without it the design does not pass.' : 'Without it the score loses points; the mission goals say whether the design still holds.',
      severity,
      relatedComponents: [type],
    };
  }
  return {
    title: `Falta ${name}`,
    explanation: `Esta missão espera um ${name} no desenho${purpose ? `: ele ${purpose}` : ''}.`,
    howToImprove: `Adicione um ${name} e ligue-o no caminho da requisição.`,
    whyItMatters: severity === 'blocker' ? 'Sem ele o desenho não passa.' : 'Sem ele a nota perde pontos; as metas da missão dizem se o desenho ainda aguenta.',
    severity,
    relatedComponents: [type],
  };
}

function pathFindingItem(f: ArchitectureFinding, locale: Locale): FeedbackItem {
  const text = findingText(f.code, locale);
  return {
    title: text.title,
    explanation: locale === 'en' ? f.reasonEn : f.reasonPt,
    howToImprove: text.fix,
    whyItMatters: text.why,
    severity: f.severity === 'blocker' ? 'blocker' : 'major',
    relatedComponents: f.nodeIds,
    code: f.code,
    nodeIds: f.nodeIds,
  };
}

function presentComponentStrength(type: string, locale: Locale): FeedbackItem {
  const name = componentDisplayName(type);
  if (locale === 'en') {
    return {
      title: `Includes ${name}`,
      explanation: `The graph includes the expected ${name} component.`,
      howToImprove: 'Keep this component on the critical path as you refine scale.',
      whyItMatters: componentPurpose(type, 'en') ? `${withArticle(name).replace(/^a/, 'A')} ${componentPurpose(type, 'en')}.` : 'This mission expects it.',
      relatedComponents: [type],
    };
  }
  return {
    title: `Inclui ${name}`,
    explanation: `O grafo inclui o componente esperado ${name}.`,
    howToImprove: 'Mantenha este componente no caminho crítico ao refinar escala.',
    whyItMatters: componentPurpose(type, 'pt-BR') ? `Um ${name} ${componentPurpose(type, 'pt-BR')}.` : 'Esta missão pede essa peça.',
    relatedComponents: [type],
  };
}

function severityNote(severity: 'blocker' | 'major', locale: Locale): string {
  if (locale === 'en') return severity === 'blocker' ? 'Blocks approval until fixed.' : 'Costs points until fixed.';
  return severity === 'blocker' ? 'Bloqueia a aprovação até ser corrigido.' : 'Tira pontos da nota até ser corrigido.';
}

/** A rule of the sheet in human words (AD-133): title, why with a number, fix; never the rule id. */
function feedbackFromMessageKey(
  messageKey: string,
  severity: 'blocker' | 'major',
  related: string[],
  locale: Locale,
): FeedbackItem {
  const text = ruleText(messageKey, locale);
  if (text) {
    return { title: text.title, explanation: text.why, howToImprove: text.fix, whyItMatters: severityNote(severity, locale), severity, relatedComponents: related };
  }
  const names = related.map(componentDisplayName).join(', ');
  return locale === 'en'
    ? { title: `Mission rule not met${names ? `: ${names}` : ''}`, explanation: `The drawing breaks a rule of this mission about ${names || 'its pieces'}.`, howToImprove: 'Open the mission hints for this piece.', whyItMatters: severityNote(severity, locale), severity, relatedComponents: related }
    : { title: `Regra da missão não cumprida${names ? `: ${names}` : ''}`, explanation: `O desenho quebra uma regra desta missão sobre ${names || 'as peças'}.`, howToImprove: 'Abra as dicas da missão para esta peça.', whyItMatters: severityNote(severity, locale), severity, relatedComponents: related };
}

const typeList = (set: string | readonly string[]): ComponentType[] => (typeof set === 'string' ? [set] : [...set]) as ComponentType[];

/** Neutral load for path rules outside a mission; `flow` rules need the mission's named flows. */
const NEUTRAL_LOAD: MissionWorkload = { totalRps: 1000, readRatio: 50 };

/**
 * When a path rule applies (AD-130): a required path needs its `from` (and `through`) on the drawing — a
 * missing `to` means the path does not hold; a forbidden path needs both ends.
 */
function pathApplies(rule: StructuralPathRule, types: Set<string>, required: boolean): boolean {
  const has = (set: string | readonly string[]) => typeList(set).some((t) => types.has(t));
  return has(rule.from) && (required || has(rule.to)) && (rule.through == null || has(rule.through));
}

/** The path as a mission predicate (`reach`, or `via` when it names a node to go through). */
export function pathHolds(rule: StructuralPathRule, graph: ArchitectureGraph, workload: MissionWorkload): boolean {
  const from = typeList(rule.from);
  const to = typeList(rule.to);
  const predicate: Predicate = rule.direct
    ? { kind: 'edge', from, to }
    : rule.through
    ? { kind: 'via', from, to, through: typeList(rule.through), ...(rule.flow ? { flow: rule.flow } : {}) }
    : { kind: 'reach', from, to, ...(rule.flow ? { flow: rule.flow } : {}) };
  return checkPredicate(workload, graph, predicate).ok;
}

function antiPatternFires(
  pattern: StructuralAntiPattern,
  types: Set<string>,
  graphNonEmpty: boolean,
  graph: ArchitectureGraph,
  workload: MissionWorkload,
): boolean {
  if (pattern.unlessAnyOf?.some((t) => types.has(t))) {
    return false;
  }

  if (pattern.requiredPath) {
    return pathApplies(pattern.requiredPath, types, true) && !pathHolds(pattern.requiredPath, graph, workload);
  }
  if (pattern.forbiddenPath) {
    return pathApplies(pattern.forbiddenPath, types, false) && pathHolds(pattern.forbiddenPath, graph, workload);
  }

  if (pattern.forbiddenType && types.has(pattern.forbiddenType)) {
    return true;
  }

  if (pattern.requiredAnyOf && pattern.requiredAnyOf.length > 0) {
    if (!graphNonEmpty) {
      return false;
    }
    return !pattern.requiredAnyOf.some((t) => types.has(t));
  }

  return false;
}

function relatedForAntiPattern(pattern: StructuralAntiPattern): string[] {
  const path = pattern.requiredPath ?? pattern.forbiddenPath;
  if (path) {
    return [...new Set([...typeList(path.from), ...(path.through ? typeList(path.through) : []), ...typeList(path.to)])];
  }
  if (pattern.forbiddenType) {
    return [pattern.forbiddenType];
  }
  return pattern.requiredAnyOf ?? [];
}

function evaluateAntiPatterns(
  patterns: StructuralAntiPattern[] | undefined,
  types: Set<string>,
  graphNonEmpty: boolean,
  locale: Locale,
  graph: ArchitectureGraph,
  workload: MissionWorkload,
): { items: FeedbackItem[]; codes: string[] } {
  const items: FeedbackItem[] = [];
  const codes: string[] = [];
  if (!patterns) {
    return { items, codes };
  }

  for (const pattern of patterns) {
    if (!antiPatternFires(pattern, types, graphNonEmpty, graph, workload)) {
      continue;
    }
    codes.push(pattern.code);
    items.push({
      ...feedbackFromMessageKey(pattern.messageKey, pattern.severity, relatedForAntiPattern(pattern), locale),
      code: pattern.code,
    });
  }
  return { items, codes };
}

function nodesOfType(graph: ArchitectureGraph, componentType: string | readonly string[]): ComponentNode[] {
  const set = new Set(typeList(componentType));
  return graph.nodes.filter((n) => set.has(n.type));
}

function configRuleViolated(rule: StructuralConfigRule, node: ComponentNode): boolean {
  const config = node.config;
  if (!config) {
    return false;
  }

  if (rule.minHitRate != null) {
    if (config.kind === 'cache' || config.kind === 'cdn') {
      if (config.hitRate < rule.minHitRate) {
        return true;
      }
    }
  }

  if (rule.minShardCount != null) {
    if (config.kind === 'sql_db' || config.kind === 'nosql_db' || config.kind === 'search') {
      if (config.shardCount < rule.minShardCount) {
        return true;
      }
    }
  }

  if (rule.minTtlSeconds != null && config.kind === 'cdn') {
    if (config.ttlSeconds < rule.minTtlSeconds) {
      return true;
    }
  }

  if (rule.minPartitionCount != null) {
    if (config.kind === 'mq' || config.kind === 'kafka') {
      if (config.partitionCount < rule.minPartitionCount) {
        return true;
      }
    }
  }

  if (rule.minFanOutLimit != null && config.kind === 'ws') {
    if (config.fanOutLimit < rule.minFanOutLimit) {
      return true;
    }
  }

  if (rule.requireMqDurability != null) {
    if (config.kind === 'mq' || config.kind === 'kafka') {
      if (config.durability !== rule.requireMqDurability) {
        return true;
      }
    }
  }

  return false;
}

function evaluateConfigRules(
  rules: StructuralConfigRule[] | undefined,
  graph: ArchitectureGraph,
  locale: Locale,
): { items: FeedbackItem[]; codes: string[] } {
  const items: FeedbackItem[] = [];
  const codes: string[] = [];
  if (!rules) {
    return { items, codes };
  }

  for (const rule of rules) {
    const nodes = nodesOfType(graph, rule.componentType);
    const violated = nodes.some((n) => configRuleViolated(rule, n));
    if (!violated) {
      continue;
    }
    codes.push(rule.code);
    items.push({
      ...feedbackFromMessageKey(rule.messageKey, rule.severity, typeList(rule.componentType), locale),
      code: rule.code,
      nodeIds: nodes.filter((n) => configRuleViolated(rule, n)).map((n) => n.id),
    });
  }
  return { items, codes };
}

function deriveScaleChecklist(problem: Problem, locale: Locale): string[] {
  const explicit = problem.rubric.scaleChecklist?.[locale];
  if (explicit && explicit.length > 0) {
    return [...explicit];
  }

  const lines: string[] = [];
  const m = problem.metrics;

  if (locale === 'en') {
    if (m.readRps != null || m.writeRps != null || m.rps != null) {
      const rps = m.rps ?? Math.max(m.readRps ?? 0, m.writeRps ?? 0);
      lines.push(`Plan capacity for ~${rps.toLocaleString('en-US')} RPS (read/write split as relevant).`);
    }
    if (m.storageGb != null) {
      lines.push(`Account for ~${m.storageGb.toLocaleString('en-US')} GB storage growth and access patterns.`);
    }
    if (m.dau != null) {
      lines.push(`Design for ~${m.dau.toLocaleString('en-US')} DAU fan-out and connection/session load.`);
    }
    if (m.readWriteRatio) {
      lines.push(`Respect the read/write ratio (${m.readWriteRatio}) in caching and write path design.`);
    }
  } else {
    if (m.readRps != null || m.writeRps != null || m.rps != null) {
      const rps = m.rps ?? Math.max(m.readRps ?? 0, m.writeRps ?? 0);
      lines.push(`Planeje capacidade para ~${rps.toLocaleString('pt-BR')} RPS (separando leitura/escrita quando fizer sentido).`);
    }
    if (m.storageGb != null) {
      lines.push(`Considere ~${m.storageGb.toLocaleString('pt-BR')} GB de armazenamento e padrões de acesso.`);
    }
    if (m.dau != null) {
      lines.push(`Projete para ~${m.dau.toLocaleString('pt-BR')} DAU (fan-out e carga de sessão/conexão).`);
    }
    if (m.readWriteRatio) {
      lines.push(`Respeite a razão leitura/escrita (${m.readWriteRatio}) no cache e no caminho de escrita.`);
    }
  }

  if (lines.length === 0) {
    lines.push(
      locale === 'en'
        ? 'Call out at least one scale dimension (QPS, storage, or fan-out) for this problem.'
        : 'Cite pelo menos uma dimensão de escala (QPS, storage ou fan-out) para este problema.',
    );
  }

  const minLines =
    resolveDepth(problem) === 'deep' && problem.difficulty === 'hard' ? 2 : 1;
  while (lines.length < minLines) {
    lines.push(
      locale === 'en'
        ? "Discuss consistency, durability, or coordination trade-offs at this problem's scale."
        : 'Discuta trade-offs de consistência, durabilidade ou coordenação na escala deste problema.',
    );
  }

  return lines;
}

function scoreFromCoverage(
  presentCount: number,
  expectedCount: number,
  blockerCount: number,
  majorCount: number,
): number {
  if (expectedCount === 0) {
    return blockerCount > 0 ? 40 : majorCount > 0 ? 60 : 80;
  }
  const ratio = presentCount / expectedCount;
  let base = Math.round(ratio * 100);
  if (blockerCount > 0) {
    return Math.min(base, 55);
  }
  if (majorCount > 0) {
    base = Math.min(base, 75);
    return Math.max(55, base - majorCount * 5);
  }
  return Math.max(70, Math.min(100, base));
}

/**
 * Deterministic structural evaluation bound to a problem (Approach A / AD-027).
 * Baseline: must-have components + scale checklist.
 * Deep: anti-patterns + config adequacy rules.
 */
export function evaluateStructuralRubric(input: EvaluateStructuralRubricInput): StructuralReport {
  const graph = normalizeGraph(input.graph);
  const locale = input.locale;
  const problem = input.problem;
  const depth = resolveDepth(problem);
  const types = presentTypes(graph);
  const expected = problem.rubric.expectedComponents;
  const graphNonEmpty = graph.nodes.length > 0;
  // AD-129: on a v2 mission the goals (graph + engine) decide; the type checklist becomes the smaller part,
  // so a missing card type is a major there, never a blocker by itself.
  const goals = evaluateMissionGoals(problem.id, graph, locale);
  let missingCount = 0;

  const blockers: FeedbackItem[] = [];
  const majors: FeedbackItem[] = [];
  const strengths: FeedbackItem[] = [];
  const codes: string[] = [];

  let presentCount = 0;
  for (const entry of expected) {
    const options = entry.split('|');
    const found = options.find((option) => types.has(option));
    if (found) {
      presentCount += 1;
      strengths.push(presentComponentStrength(found, locale));
    } else {
      missingCount += 1;
      const code = `MISSING_COMPONENT:${options[0]!}`;
      if (goals) majors.push({ ...missingComponentMessage(options[0]!, locale, 'major'), code });
      else blockers.push({ ...missingComponentMessage(options[0]!, locale), code });
      if (!codes.includes('missing_component')) {
        codes.push('missing_component');
      }
    }
  }

  if (depth === 'deep') {
    const workload = getMission(problem.id)?.workload ?? NEUTRAL_LOAD;
    const anti = evaluateAntiPatterns(problem.rubric.antiPatterns, types, graphNonEmpty, locale, graph, workload);
    for (const item of anti.items) {
      if (item.severity === 'blocker') {
        blockers.push(item);
      } else {
        majors.push(item);
      }
    }
    for (const code of anti.codes) {
      if (!codes.includes(code)) {
        codes.push(code);
      }
    }

    const config = evaluateConfigRules(problem.rubric.configRules, graph, locale);
    for (const item of config.items) {
      if (item.severity === 'blocker') {
        blockers.push(item);
      } else {
        majors.push(item);
      }
    }
    for (const code of config.codes) {
      if (!codes.includes(code)) {
        codes.push(code);
      }
    }
  }

  // AD-130: arrows decide — a client that reaches no storage is a blocker, a node nobody reaches a major.
  for (const f of analyzePaths(graph)) {
    const item = pathFindingItem(f, locale);
    if (f.severity === 'blocker') blockers.push(item);
    else majors.push(item);
    if (!codes.includes(f.code)) codes.push(f.code);
  }

  // AD-138: dual write is a minor finding — named in the codes, never a point off the score.
  if (graphNonEmpty && runeAvailableIn('outbox_relay', problem.id) && graph.nodes.every((n) => profileOf(n.type))) {
    const workload = getMission(problem.id)?.workload;
    const loaded = workload ? withMissionWorkload(graph, workload) : graph;
    if (analyzeDualWrites(loaded, evaluateSimulation(loaded)).length > 0) codes.push('DUAL_WRITE');
  }
  // AD-142: duplicate writes are minor too — named in the codes only where exactly-once is asked, never a point off.
  if (graphNonEmpty && duplicateWritesMatterIn(problem.id) && graph.nodes.every((n) => profileOf(n.type))) {
    const workload = getMission(problem.id)?.workload;
    const loaded = workload ? withMissionWorkload(graph, workload) : graph;
    if (analyzeDuplicateWrites(loaded, evaluateSimulation(loaded)).length > 0) codes.push('DUPLICATE_WRITES');
  }

  const checklistBlockers = blockers.length + (goals ? missingCount : 0);
  const majorsBeforeBudget = majors.length - (goals ? missingCount : 0);
  const budget = evaluateCostBudget(problem, graph, locale);
  if (budget) {
    budget.issues.forEach((issue, i) => {
      const code = budget.codes[i]!;
      const item = { ...issue, code };
      if (item.severity === 'blocker') blockers.push(item);
      else majors.push(item);
      if (!codes.includes(code)) codes.push(code);
    });
  }

  const scaleChecklistLines = deriveScaleChecklist(problem, locale);
  const checklistScore = scoreFromCoverage(
    presentCount,
    expected.length,
    goals ? checklistBlockers : blockers.length,
    majorsBeforeBudget,
  );
  if (goals) {
    blockers.push(...goals.blockers);
    majors.push(...goals.majors);
    for (const code of goals.codes) if (!codes.includes(code)) codes.push(code);
  }
  const baseScore = goals ? scoreWithGoals(checklistScore, goals) : checklistScore;
  const scoreBeforeBudget = Math.max(0, Math.min(100, baseScore));
  const scoreHint = Math.max(0, scoreBeforeBudget - (budget?.penalty ?? 0));

  return {
    problemId: problem.id,
    depth,
    scoreHint,
    scoreBeforeBudget,
    blockers,
    majors,
    strengths,
    scaleChecklistLines,
    codes,
    budget,
    goals,
    checklistScore,
  };
}
