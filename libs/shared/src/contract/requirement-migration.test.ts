import { describe, expect, it } from 'vitest';
import { getProblem, localizeProblem, MISSION_FIXTURES, MISSIONS, URL_SHORTENER_ID } from '../index';
import { F1_P99_MOBILE } from '../missions/fichas/f1-url-shortener';
import { evaluateRequirementContract, requirementKey } from './requirement-contract';
import { migrateRequirements } from './requirement-migration';
import { sloFromRequirements } from './slo';

const OLD = { 'pt-BR': 'Redirecionamento com p99 ≤ 80 ms', en: 'Redirect with p99 ≤ 80 ms' } as const;

describe('sessão salva com o texto antigo de um requisito (AD-162)', () => {
  const problem = getProblem(URL_SHORTENER_ID)!;
  const mission = MISSIONS.find((m) => m.id === URL_SHORTENER_ID)!;
  const withMobile = (() => {
    const g = MISSION_FIXTURES['url-shortener/great']!;
    const web = g.nodes.find((n) => n.type === 'client_web')!;
    return { ...g, nodes: [...g.nodes, { ...web, id: 'phone', type: 'client_mobile' as const, label: 'Mobile App' }], edges: [...g.edges, ...g.edges.filter((e) => e.from === web.id).map((e) => ({ ...e, id: `${e.id}-phone`, from: 'phone' }))] };
  })();

  it.each(['pt-BR', 'en'] as const)('%s: a meta antiga da F1 vira o chip atual, com a meta de 120 ms para o Mobile App', (locale) => {
    const current = localizeProblem(problem, locale).suggestedRequirements.nonFunctional[2]!;
    const migrated = migrateRequirements(URL_SHORTENER_ID, { functional: [], nonFunctional: [OLD[locale], 'Algo meu'] });
    expect(migrated.nonFunctional).toEqual([current, 'Algo meu']);
    expect(sloFromRequirements(migrated.nonFunctional, { mobile: true }).latencyP99TargetMs).toBe(F1_P99_MOBILE);
    expect(sloFromRequirements(migrated.nonFunctional).latencyP99TargetMs).toBe(80);
    const report = evaluateRequirementContract({ problem, mission, requirements: migrated, graph: withMobile, locale });
    expect(report.clauses).toEqual([expect.objectContaining({ text: current, source: 'suggested' }), expect.objectContaining({ text: 'Algo meu', source: 'custom' })]);
    expect(report.suggestedPicked).toBe(1);
  });

  it('o texto antigo não é mais um chip, e o texto atual e os de outras missões ficam como estão', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const now = localizeProblem(problem, locale).suggestedRequirements.nonFunctional.map(requirementKey);
      expect(now).not.toContain(requirementKey(OLD[locale]));
      const current = localizeProblem(problem, locale).suggestedRequirements;
      expect(migrateRequirements(URL_SHORTENER_ID, current)).toEqual(current);
    }
    expect(migrateRequirements('rate-limiter', { functional: [], nonFunctional: [OLD['pt-BR']] }).nonFunctional).toEqual([OLD['pt-BR']]);
    expect(migrateRequirements('nao-existe', { functional: [OLD.en], nonFunctional: [] })).toEqual({ functional: [OLD.en], nonFunctional: [] });
  });

  it('todo requisito renomeado aponta para um chip que existe e cujo texto mudou', () => {
    for (const m of MISSIONS) {
      for (const r of m.contract.renamed ?? []) {
        for (const locale of ['pt-BR', 'en'] as const) {
          const text = localizeProblem(getProblem(m.id)!, locale).suggestedRequirements[r.type][r.index];
          expect(text).toBeDefined();
          expect(requirementKey(text!)).not.toBe(requirementKey(r.was[locale]));
        }
      }
    }
  });
});
