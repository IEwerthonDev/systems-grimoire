import { describe, expect, it } from 'vitest';
import { COMPONENT_PURPOSE, FINDING_TEXTS, RULE_TEXTS } from './finding-texts';
import { evaluateStructuralRubric } from './evaluate-structural-rubric';
import { listArchivedProblems, listProblems } from '../problems';
import { MISSION_FIXTURES } from '../missions/fichas';
import type { FindingCode } from '../schema/architecture-graph';
import type { Locale } from '../schema/problem';

const LOCALES: Locale[] = ['pt-BR', 'en'];
const ALL_FINDINGS: FindingCode[] = [
  'SPOF', 'MISSING_CACHE', 'MISSING_MQ', 'NO_LB', 'SINGLE_PRIMARY', 'CACHE_OFF_PATH', 'CONSISTENCY_RISK',
  'BOTTLENECK', 'OVERPROVISION', 'HOT_PARTITION', 'QUEUE_BACKLOG', 'UNREACHABLE', 'NO_SINK', 'WRITE_TO_READ_REPLICA', 'DUAL_WRITE', 'DUPLICATE_WRITES', 'GAME_SESSION_MISROUTE',
  'QUEUE_LAG', 'SYNC_THROUGH_QUEUE',
];
const problems = [...listProblems(), ...listArchivedProblems()];
const SLUG = /[a-z]+_[a-z_]+|·/;

function expectHuman(where: string, t: { title: string; why: string; fix: string }) {
  for (const [field, value] of Object.entries(t)) {
    expect(value.trim().length, `${where}.${field}`).toBeGreaterThan(10);
    expect(value, `${where}.${field} sem identificador cru`).not.toMatch(SLUG);
  }
  expect(t.why, `${where}.why traz um número`).toMatch(/\d/);
}

describe('textos dos achados em PT e EN (AD-133)', () => {
  it('todo código de achado do motor tem título, porquê com número e conserto nos dois idiomas', () => {
    expect(Object.keys(FINDING_TEXTS).sort()).toEqual([...ALL_FINDINGS].sort());
    for (const code of ALL_FINDINGS) for (const l of LOCALES) expectHuman(`${code}/${l}`, FINDING_TEXTS[code][l]);
  });

  it('toda regra (antipadrão e config) de toda ficha tem texto humano nos dois idiomas', () => {
    const keys = problems.flatMap((p) => [...(p.rubric.antiPatterns ?? []), ...(p.rubric.configRules ?? [])].map((r) => r.messageKey));
    expect(keys.length).toBeGreaterThan(30);
    for (const key of keys) {
      expect(RULE_TEXTS[key], key).toBeDefined();
      for (const l of LOCALES) expectHuman(`${key}/${l}`, RULE_TEXTS[key]![l]);
    }
  });

  it('toda peça esperada nas fichas diz para que serve, nos dois idiomas', () => {
    const types = new Set(problems.flatMap((p) => p.rubric.expectedComponents.flatMap((e) => e.split('|'))));
    for (const t of types) for (const l of LOCALES) expect(COMPONENT_PURPOSE[t]?.[l], `${t}/${l}`).toBeTruthy();
  });

  it('o juiz nunca mostra identificador de regra nem jargão interno nos itens', () => {
    // Each mission with its own references; every sheet (archive included) with the empty drawing and the F1 bad.
    const own = (id: string) => Object.entries(MISSION_FIXTURES).filter(([k]) => k.startsWith(`${id}/`)).map(([, g]) => g);
    for (const problem of problems) {
      for (const graph of [...own(problem.id), MISSION_FIXTURES['url-shortener/bad']!, { nodes: [], edges: [] }]) {
        for (const locale of LOCALES) {
          const r = evaluateStructuralRubric({ problem, graph, locale });
          for (const item of [...r.blockers, ...r.majors, ...r.strengths]) {
            const text = `${item.title} ${item.explanation} ${item.howToImprove} ${item.whyItMatters}`;
            expect(text, `${problem.id}: ${item.title}`).not.toMatch(/Baseline|gate estrutural|structural gate|regra estrutural "|Structural rule "/);
            expect(item.title, problem.id).not.toMatch(/[a-z]+_[a-z]+|·/);
          }
        }
      }
    }
  }, 30_000);
});
