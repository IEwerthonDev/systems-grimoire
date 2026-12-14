import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { MOBILE_RADIO_RTT_MS } from '../simulation/component-profiles';
import { checkPredicate, evaluateMission } from './evaluate-mission';
import { MISSION_FIXTURES, MISSIONS } from './fichas';
import { F1_TARGETS } from './fichas/f1-url-shortener';

/** AD-159: a meta de p99 da F1 soma o trecho de rádio quando o desenho tem Mobile App. */
const f1 = MISSIONS.find((m) => m.id === 'url-shortener')!;
const great = MISSION_FIXTURES['url-shortener/great']!;
const mobile = (g: ArchitectureGraph): ArchitectureGraph => ({ ...g, nodes: g.nodes.map((n) => (n.type === 'client_web' ? { ...n, type: 'client_mobile' } : n)) });
const p99Gauge = (g: ArchitectureGraph) => evaluateMission(f1, g, 'pt-BR').gauges.find((x) => x.metric === 'p99')!;
const p99Proof = f1.contract.nonFunctional[2]!;

describe('F1: p99 de 80 ms no navegador, 80 + rádio saindo do Mobile App', () => {
  it('a referência great com Mobile App cumpre a meta, o passo "hold" e a cláusula de p99 do contrato', () => {
    const g = mobile(great);
    const ev = evaluateMission(f1, g, 'pt-BR');
    expect(ev.objectiveDone).toBe(true);
    expect(ev.steps.find((s) => s.id === 'hold')!.done).toBe(true);
    expect(p99Gauge(g).target).toBe(F1_TARGETS.p99 + MOBILE_RADIO_RTT_MS);
    expect('check' in p99Proof && checkPredicate(f1.workload, g, p99Proof.check).ok).toBe(true);
  });
  it('só com cliente web nada muda: a meta continua 80 ms', () => {
    expect(p99Gauge(great).target).toBe(F1_TARGETS.p99);
    expect(evaluateMission(f1, great, 'pt-BR').objectiveDone).toBe(true);
  });
  it('os textos da meta e do contrato explicam o trecho de rádio em PT e EN', () => {
    expect(f1.objective.text['pt-BR']).toContain(`${F1_TARGETS.p99 + MOBILE_RADIO_RTT_MS} ms`);
    expect(f1.objective.text.en).toContain(`${F1_TARGETS.p99 + MOBILE_RADIO_RTT_MS} ms`);
    expect(f1.objective.text['pt-BR']).toContain(`${MOBILE_RADIO_RTT_MS} ms`);
  });
});
