import type { ArchitectureGraph, FeedbackItem, JudgePartialResult, Locale, ReqCoverageItem } from '@sdq/shared';
import { neutralizeRealBrands, normalizeGraph } from '@sdq/shared';

/** The AI answer is not the agreed JSON: the judge falls back to the deterministic result (AD-132). */
export class LlmSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmSchemaError';
  }
}

export const MAX_ITEMS_PER_LIST = 8;
const MAX_TITLE = 160;
const MAX_TEXT = 600;
const MAX_EVIDENCE = 300;
const MAX_RATIONALE = 1200;

/** The validated single-call answer (AD-132). */
export interface JudgeAiOutput {
  score: number;
  rigorous: string;
  pragmatic: string;
  strengths: FeedbackItem[];
  criticalIssues: FeedbackItem[];
  improvements: FeedbackItem[];
  requirementCoverage: ReqCoverageItem[];
  /** Items thrown away for missing or invalid citations, or for overflow. */
  dropped: number;
}

type Clip = (value: unknown, max: number) => string;
const rawClip: Clip = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function list(record: Record<string, unknown>, key: string): unknown[] {
  const value = record[key];
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new LlmSchemaError(`"${key}" must be an array`);
  return value;
}

/**
 * One item, or null when it does not cite the drawing: `nodeIds` must name real components or connections
 * and `evidence` must say what number or finding it rests on. A "blocker" from the AI becomes "major": only the
 * engine creates blockers (AD-132).
 */
function item(raw: unknown, ids: ReadonlySet<string>, typeById: ReadonlyMap<string, string>, clip: Clip): FeedbackItem | null {
  if (!isRecord(raw)) return null;
  const title = clip(raw.title, MAX_TITLE);
  const evidence = clip(raw.evidence, MAX_EVIDENCE);
  const nodeIds = Array.isArray(raw.nodeIds) ? raw.nodeIds.filter((x): x is string => typeof x === 'string') : [];
  if (!title || !evidence || nodeIds.length === 0 || nodeIds.some((id) => !ids.has(id))) return null;
  const severity = raw.severity === 'minor' ? 'minor' : 'major';
  const types = [...new Set(nodeIds.flatMap((id) => (typeById.has(id) ? [typeById.get(id)!] : [])))];
  return {
    title,
    explanation: clip(raw.explanation, MAX_TEXT) || title,
    howToImprove: clip(raw.howToImprove, MAX_TEXT),
    whyItMatters: evidence,
    severity,
    relatedComponents: types,
    nodeIds: [...new Set(nodeIds)],
    evidence,
  };
}

function coverage(raw: unknown[], clip: Clip): ReqCoverageItem[] {
  return raw.flatMap((x) => {
    if (!isRecord(x) || typeof x.requirement !== 'string') return [];
    if (x.status !== 'covered' && x.status !== 'partial' && x.status !== 'missing') return [];
    const type = x.type === 'functional' ? 'functional' : 'nonFunctional';
    return [{ requirement: x.requirement.slice(0, 300), type, status: x.status, explanation: clip(x.explanation, MAX_TEXT) }];
  });
}

/**
 * Validates the AI answer against the agreed schema (AD-132). Not an object, or no score in 0–100, or a list
 * that is not a list: throws `LlmSchemaError` and the caller falls back to the deterministic judge. Items that
 * do not cite the drawing are dropped, never trusted. Every narrative field goes through `neutralizeRealBrands`:
 * a real brand that slipped past the prompt becomes the generic piece (AD-166).
 */
export function parseJudgeOutput(raw: unknown, graph: ArchitectureGraph, locale: Locale = 'pt-BR'): JudgeAiOutput {
  if (!isRecord(raw)) throw new LlmSchemaError('answer is not a JSON object');
  const score = raw.score;
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100) {
    throw new LlmSchemaError('"score" must be a number from 0 to 100');
  }
  const clip: Clip = (value, max) => neutralizeRealBrands(rawClip(value, max), locale);
  const g = normalizeGraph(graph);
  const ids = new Set([...g.nodes.map((n) => n.id), ...g.edges.map((e) => e.id)]);
  const typeById = new Map(g.nodes.map((n) => [n.id, n.type as string]));
  let dropped = 0;
  const items = (key: string): FeedbackItem[] => {
    const all = list(raw, key);
    const kept = all.map((x) => item(x, ids, typeById, clip)).filter((x): x is FeedbackItem => x != null);
    dropped += all.length - Math.min(kept.length, MAX_ITEMS_PER_LIST);
    return kept.slice(0, MAX_ITEMS_PER_LIST);
  };
  return {
    score: Math.round(score),
    // Older answers carry one `rationale`; it serves both readings.
    rigorous: clip(raw.rigorous ?? raw.rationale, MAX_RATIONALE),
    pragmatic: clip(raw.pragmatic ?? raw.rationale, MAX_RATIONALE),
    strengths: items('strengths'),
    criticalIssues: items('criticalIssues'),
    improvements: items('improvements'),
    requirementCoverage: coverage(list(raw, 'requirementCoverage'), clip),
    dropped,
  };
}

/** The validated answer in the shape the merge already understands. */
export function asPartial(out: JudgeAiOutput): JudgePartialResult {
  return {
    score: out.score,
    strengths: out.strengths,
    criticalIssues: out.criticalIssues,
    improvements: out.improvements,
    requirementCoverage: out.requirementCoverage,
    rationale: [out.rigorous, out.pragmatic].filter(Boolean).join(' '),
  };
}
