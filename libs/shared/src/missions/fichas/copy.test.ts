import { describe, expect, it } from 'vitest';
import type { Locale } from '../../schema/problem';
import type { Mission } from '../types';
import { MISSION_FIXTURES, MISSIONS } from './index';
import { MISSION_PROBLEM_COPY_EN } from './problem-copy';
import { mentionsRealBrand } from '../../i18n/real-brands';

/** Every player-facing or judge-facing text of a sheet: bilingual texts, problem copy, rubric prose and node labels. */
function missionStrings(m: Mission): string[] {
  const out: string[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== 'object') return;
    const rec = value as Record<string, unknown>;
    if (typeof rec['pt-BR'] === 'string' && typeof rec.en === 'string') out.push(rec['pt-BR'], rec.en);
    else Object.entries(rec).forEach(([k, v]) => k !== 'problem' && walk(v));
  };
  walk(m);
  const p = m.problem;
  out.push(p.company, p.title, p.description, ...p.constraints, ...p.suggestedRequirements.functional, ...p.suggestedRequirements.nonFunctional);
  out.push(...p.rubric.criticalPatterns, ...p.rubric.commonMistakes, ...(p.rubric.scaleChecklist?.en ?? []), ...(p.rubric.scaleChecklist?.['pt-BR'] ?? []));
  const en = MISSION_PROBLEM_COPY_EN[m.id];
  out.push(en.company ?? '', en.title, en.description, ...en.constraints, ...en.suggestedRequirements.functional, ...en.suggestedRequirements.nonFunctional);
  for (const level of ['bad', 'ok', 'great']) {
    for (const node of MISSION_FIXTURES[`${m.id}/${level}`]!.nodes) out.push(node.label);
  }
  return out;
}

describe('copy das fichas sem marca real (M-06)', () => {
  it.each(MISSIONS.map((m) => [m.tier, m] as const))('%s: nenhuma string mostra marca da lista negra', (_tier, mission) => {
    const hits = missionStrings(mission).filter((s) => mentionsRealBrand(s));
    expect(hits).toEqual([]);
  });

  it('a lista negra pega marca no meio de uma frase e ignora palavras parecidas', () => {
    expect(mentionsRealBrand('guarde no S3 da conta')).toBe(true);
    expect(mentionsRealBrand('como o iFood faz')).toBe(true);
    expect(mentionsRealBrand('Fila (Kafka)')).toBe(true);
    expect(mentionsRealBrand('Superman')).toBe(false);
    expect(mentionsRealBrand('zoomed')).toBe(false);
  });

  it.each(MISSIONS.map((m) => [m.tier, m] as const))('%s: todo texto existe em PT e EN, sem vazio', (_tier, mission) => {
    const texts: Record<Locale, string>[] = [];
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) return value.forEach(walk);
      if (value && typeof value === 'object') {
        const rec = value as Record<string, unknown>;
        if (typeof rec['pt-BR'] === 'string' && typeof rec.en === 'string') texts.push(rec as Record<Locale, string>);
        else Object.values(rec).forEach(walk);
      }
    };
    const { problem: _problem, ...rest } = mission;
    walk(rest);
    expect(texts.length).toBeGreaterThan(60);
    for (const text of texts) {
      expect(text['pt-BR'].trim().length).toBeGreaterThan(0);
      expect(text.en.trim().length).toBeGreaterThan(0);
    }
  });

  it('pedido em até 280 caracteres e ~75 dicas por idioma nas cinco fichas', () => {
    for (const m of MISSIONS) {
      expect(m.request['pt-BR'].length, m.id).toBeLessThanOrEqual(280);
      expect(m.request.en.length, m.id).toBeLessThanOrEqual(280);
    }
    const hintCount = MISSIONS.reduce((s, m) => s + m.steps.length * 3, 0);
    expect(hintCount).toBeGreaterThanOrEqual(75);
  });

  it('a cópia EN do problema bate com o tipo real e o pedido da ficha', () => {
    for (const m of MISSIONS) {
      expect(MISSION_PROBLEM_COPY_EN[m.id].title).toBe(m.kind.en);
      expect(MISSION_PROBLEM_COPY_EN[m.id].description).toBe(m.request.en);
      expect(m.problem.title).toBe(m.kind['pt-BR']);
      expect(m.problem.description).toBe(m.request['pt-BR']);
    }
  });
});
