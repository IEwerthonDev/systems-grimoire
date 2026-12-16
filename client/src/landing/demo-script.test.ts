import { describe, expect, it } from 'vitest';
import { evaluateDemo } from './demo-engine';
import { canAddReplica, canRelease, DEMO_MAX_REPLICAS, DEMO_RPS, DEMO_START, demoReduce, demoStep, type DemoAction, type DemoState } from './demo-script';

/** AD-185: o roteiro da demo — horda derruba 1 App Server, réplica conserta, horda de novo aguenta. */
const run = (actions: DemoAction[], from: DemoState = DEMO_START): DemoState => actions.reduce((s, a) => demoReduce(s, a, evaluateDemo), from);

describe('roteiro da demo da landing (AD-185)', () => {
  it('passo 1: começa sem horda, só soltar a horda vale', () => {
    expect(DEMO_START).toMatchObject({ phase: 'idle', replicas: 1, reading: null });
    expect(demoStep('idle')).toBe(1);
    expect(canRelease(DEMO_START)).toBe(true);
    expect(canAddReplica(DEMO_START)).toBe(false);
    expect(run([{ type: 'addReplica' }])).toBe(DEMO_START);
  });

  it('soltar a horda com 1 App Server: o motor real o põe acima de 100 % e ele vira o gargalo', () => {
    const s = run([{ type: 'release' }]);
    expect(s.phase).toBe('down');
    expect(demoStep(s.phase)).toBe(2);
    expect(s.reading!.rps).toBe(DEMO_RPS);
    expect(s.reading!.hot).toEqual(['app']);
    expect(s.reading!.nodes.app.level).toBe('hot');
    expect(s.reading!.nodes.app.utilPct).toBeGreaterThan(100);
    expect(s.reading!.servedRps).toBeLessThan(DEMO_RPS);
    expect(s.reading!.edgeRps['users-lb']).toBe(DEMO_RPS);
    expect(canRelease(s)).toBe(false);
    expect(run([{ type: 'release' }], s)).toBe(s);
  });

  it('passo 2: + réplica conserta o desenho e pede a horda de novo', () => {
    const s = run([{ type: 'release' }, { type: 'addReplica' }]);
    expect(s).toMatchObject({ phase: 'fixed', replicas: 2, reading: null });
    expect(demoStep(s.phase)).toBe(3);
    expect(canRelease(s)).toBe(true);
  });

  it('passo 3: a horda de novo aguenta — nada vermelho, quase tudo atendido (o motor guarda a taxa de erro de base)', () => {
    const s = run([{ type: 'release' }, { type: 'addReplica' }, { type: 'release' }]);
    expect(s.phase).toBe('won');
    expect(s.releases).toBe(2);
    expect(s.reading!.holds).toBe(true);
    expect(s.reading!.hot).toEqual([]);
    expect(s.reading!.nodes.app.utilPct).toBeLessThanOrEqual(100);
    expect(s.reading!.servedRps).toBeGreaterThan(DEMO_RPS * 0.99);
    expect(canRelease(s)).toBe(false);
    expect(canAddReplica(s)).toBe(false);
  });

  it('réplicas param no limite da demo e recomeçar volta ao passo 1', () => {
    const many = run([{ type: 'release' }, ...Array.from({ length: 10 }, () => ({ type: 'addReplica' }) as const)]);
    expect(many.replicas).toBe(DEMO_MAX_REPLICAS);
    expect(canAddReplica(many)).toBe(false);
    expect(run([{ type: 'reset' }], many)).toBe(DEMO_START);
  });

  it('se o conserto não basta, a horda derruba de novo e o passo volta para consertar', () => {
    const weak = (replicas: number) => ({ ...evaluateDemo(1), replicas });
    const s = [{ type: 'release' }, { type: 'addReplica' }, { type: 'release' }].reduce(
      (acc, a) => demoReduce(acc, a as DemoAction, weak),
      DEMO_START,
    );
    expect(s.phase).toBe('down');
    expect(canAddReplica(s)).toBe(true);
  });
});
