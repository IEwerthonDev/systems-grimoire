import { describe, expect, it } from 'vitest';
import { sloFromRequirements } from './slo';
import { getMission } from '../missions';
import { getProblem } from '../problems';
import { requirementChips } from './requirement-contract';
import { F1_P99_MOBILE } from '../missions/fichas/f1-url-shortener';

describe('sloFromRequirements', () => {
  it('reads p99 and availability in Portuguese and English', () => {
    expect(sloFromRequirements(['Redirecionamento com p99 ≤ 80 ms', 'Disponibilidade ≥ 99,9 %'])).toEqual({ latencyP99TargetMs: 80, availabilityTarget: 99.9 });
    expect(sloFromRequirements(['Redirect with p99 ≤ 80 ms', 'Availability ≥ 99.95%'])).toEqual({ latencyP99TargetMs: 80, availabilityTarget: 99.95 });
  });
  it('leaves out what the player did not promise', () => {
    expect(sloFromRequirements(['100 milhões de links novos por dia (~1.160 escritas/s)'])).toEqual({});
  });
  it('AD-159: o SLO prometido da F1 é 80 ms só com navegador e 120 ms quando o desenho tem Mobile App (PT e EN)', () => {
    const f1 = getMission('url-shortener')!;
    for (const locale of ['pt-BR', 'en'] as const) {
      const promised = requirementChips(getProblem('url-shortener')!, f1, locale).nonFunctional;
      expect(promised.length, locale).toBeGreaterThan(0);
      expect(sloFromRequirements(promised).latencyP99TargetMs, locale).toBe(80);
      expect(sloFromRequirements(promised, { mobile: false }).latencyP99TargetMs, locale).toBe(80);
      expect(sloFromRequirements(promised, { mobile: true }).latencyP99TargetMs, locale).toBe(F1_P99_MOBILE);
    }
    expect(F1_P99_MOBILE).toBe(120);
  });
  it('uma meta sem número próprio para o celular vale também com Mobile App', () => {
    expect(sloFromRequirements(['Redirect with p99 ≤ 80 ms'], { mobile: true }).latencyP99TargetMs).toBe(80);
  });
});
