import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import { evaluateSimulation } from './evaluate-simulation';
import { findHeadroom } from './headroom';

const n = (id: string, type: ComponentNode['type'], extra: Partial<ComponentNode> = {}): ComponentNode =>
  ({ id, type, label: id, replicas: 1, position: { x: 0, y: 0 }, ...extra }) as ComponentNode;
const e = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });

function design(appReplicas: number): ArchitectureGraph {
  return {
    nodes: [n('client', 'client_web'), n('lb', 'load_balancer'), n('app', 'app_server', { replicas: appReplicas }), n('cache', 'cache_redis', { config: { kind: 'cache', hitRate: 90, eviction: 'lru', maxMemoryGb: 8 } })],
    edges: [e('client', 'lb'), e('lb', 'app'), e('app', 'cache')],
    simulation: { running: true, speed: 1, traffic: 1, readRatio: 100 },
  };
}

describe('headroom', () => {
  it('finds the traffic where the first node saturates and names it', () => {
    const h = findHeadroom(design(2))!;
    expect(h.bottleneckId).toBe('app');
    expect(h.maxRps).toBeGreaterThan(3_900);
    expect(h.maxRps).toBeLessThanOrEqual(4_000);
    expect(h.factor).toBeCloseTo(h.maxRps / 500, 1);
  });

  it('grows with replicas until another tier becomes the limit', () => {
    expect(findHeadroom(design(8))!.maxRps).toBeGreaterThan(findHeadroom(design(2))!.maxRps * 3);
    const wide = findHeadroom(design(60))!;
    expect(wide.bottleneckId).toBe('lb');
  });

  it('reports a factor below 1 when the design is already over capacity', () => {
    const g = design(1);
    const over = { ...g, simulation: { ...g.simulation!, traffic: 3 } };
    expect(findHeadroom(over)!.factor).toBeLessThan(1);
  });

  it('returns null for an empty canvas', () => {
    expect(findHeadroom({ nodes: [], edges: [] })).toBeNull();
  });

  it('exposes how many requests cross each connection', () => {
    const sim = evaluateSimulation(design(2));
    expect(sim.edgeRps['client-lb']).toBe(500);
    expect(sim.edgeRps['lb-app']).toBe(500);
    expect(sim.edgeRps['app-cache']).toBe(500);
  });
});

describe('headroom com sala de espera (AD-161)', () => {
  const room = (overflow: 'wait' | 'reject'): ArchitectureGraph => ({
    nodes: [
      n('mobile', 'client_mobile'),
      n('rl', 'rate_limiter', { label: 'Rate Limiter', config: { kind: 'rate_limiter', algorithm: 'token_bucket', limitPerSec: 2500, scope: 'global', overflow } }),
      n('app', 'app_server', { replicas: 2 }),
    ],
    edges: [e('mobile', 'rl'), e('rl', 'app')],
    simulation: { running: true, speed: 1, traffic: 1, rps: 5000, readRatio: 80 },
  });

  it('a capacidade é a de aceitar, e a sala de espera diz quanto deixa passar', () => {
    const h = findHeadroom(room('wait'))!;
    expect(h.maxRps).toBeGreaterThan(2500);
    expect(h.waitingRoom).toEqual({ id: 'rl', label: 'Rate Limiter', passRps: 2500 });
  });

  it('sem sala de espera (429), não há o que deixar passar à parte', () => {
    expect(findHeadroom(room('reject'))!.waitingRoom).toBeUndefined();
  });
});
