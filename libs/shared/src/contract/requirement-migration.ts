import { localizeProblem } from '../i18n/localize-problem';
import { getMission } from '../missions/fichas';
import { getProblem } from '../problems';
import { requirementKey, type RequirementKind } from './requirement-contract';

export interface RequirementLists {
  functional: readonly string[];
  nonFunctional: readonly string[];
}

/**
 * A session saved before a suggested chip changed its text (F1 before AD-159: "p99 ≤ 80 ms" without the Mobile App
 * target) keeps that chip: the old text, in either language, becomes the current text in the same language, so the
 * contract proves it and the promised SLO reads the current target (AD-162). Anything else stays as written.
 */
export function migrateRequirements(problemId: string, requirements: RequirementLists): { functional: string[]; nonFunctional: string[] } {
  const renamed = getMission(problemId)?.contract.renamed ?? [];
  const problem = renamed.length > 0 ? getProblem(problemId) : undefined;
  const current = new Map<string, string>();
  if (problem) {
    for (const r of renamed) {
      for (const locale of ['pt-BR', 'en'] as const) {
        const text = localizeProblem(problem, locale).suggestedRequirements[r.type][r.index];
        if (text) current.set(`${r.type}:${requirementKey(r.was[locale])}`, text);
      }
    }
  }
  const fix = (type: RequirementKind) => requirements[type].map((text) => current.get(`${type}:${requirementKey(text)}`) ?? text);
  return { functional: fix('functional'), nonFunctional: fix('nonFunctional') };
}
