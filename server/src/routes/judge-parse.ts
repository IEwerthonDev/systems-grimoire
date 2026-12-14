import {
  getProblem,
  isArchivedProblemId,
  migrateRequirements,
  parseGameMode,
  validateGraph,
  type ArchitectureGraph,
  type JudgeInput,
  type Locale,
} from '@sdq/shared';
import { graphBoundsError, INPUT_LIMITS, textListError } from '../platform/input-limits';

type ParseResult =
  | { ok: true; input: JudgeInput }
  | { ok: false; message: string; code?: 'ARCHIVED_PROBLEM' };

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'pt-BR';
}

function isArchitectureGraph(value: unknown): value is ArchitectureGraph {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const graph = value as ArchitectureGraph;
  return Array.isArray(graph.nodes) && Array.isArray(graph.edges);
}

export function parseJudgeRequestBody(body: unknown): ParseResult {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Request body must be a JSON object' };
  }

  const record = body as Record<string, unknown>;
  const problemId = record.problemId;
  const requirements = record.requirements;
  const graph = record.graph;
  const mode = parseGameMode(record.mode);
  const localeRaw = record.locale;

  if (typeof problemId !== 'string' || problemId.trim() === '' || problemId.length > INPUT_LIMITS.maxIdChars) {
    return { ok: false, message: 'problemId must be a non-empty string' };
  }

  if (isArchivedProblemId(problemId)) {
    return { ok: false, code: 'ARCHIVED_PROBLEM', message: `Mission ${problemId} is in the Archive and no longer accepts submissions` };
  }

  if (!getProblem(problemId)) {
    return { ok: false, message: `Unknown problemId: ${problemId}` };
  }

  if (!requirements || typeof requirements !== 'object') {
    return { ok: false, message: 'requirements must be an object with functional and nonFunctional arrays' };
  }

  const req = requirements as Record<string, unknown>;
  if (!isStringArray(req.functional) || !isStringArray(req.nonFunctional)) {
    return { ok: false, message: 'requirements.functional and requirements.nonFunctional must be string arrays' };
  }

  const listError = textListError('requirements.functional', req.functional) ?? textListError('requirements.nonFunctional', req.nonFunctional);
  if (listError) {
    return { ok: false, message: listError };
  }

  if (!isArchitectureGraph(graph)) {
    return { ok: false, message: 'graph must include nodes and edges arrays' };
  }

  const boundsError = graphBoundsError(graph);
  if (boundsError) {
    return { ok: false, message: boundsError };
  }

  const graphValidation = validateGraph(graph);
  if (!graphValidation.valid) {
    return { ok: false, message: graphValidation.errors[0]?.message ?? 'Invalid architecture graph' };
  }

  if (!mode) {
    return { ok: false, message: 'mode must be "study", "interview", or "sandbox"' };
  }

  if (localeRaw !== undefined && !isLocale(localeRaw)) {
    return { ok: false, message: 'locale must be "en" or "pt-BR" when provided' };
  }

  return {
    ok: true,
    input: {
      problemId,
      requirements: migrateRequirements(problemId, { functional: req.functional, nonFunctional: req.nonFunctional }),
      graph,
      mode,
      locale: isLocale(localeRaw) ? localeRaw : 'pt-BR',
    },
  };
}
