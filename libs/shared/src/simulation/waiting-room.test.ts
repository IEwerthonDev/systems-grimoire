import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode, RateLimiterConfig } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { CLIENT_TIMEOUT_MS } from './component-profiles';
import { engineReasonText } from './engine-reasons';
import { evaluateSimulation } from './evaluate-simulation';

function node(id: string, type: ComponentType, replicas = 1, config?: RateLimiterConfig): ComponentNode {
  return { id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) };
}
const edge = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });

function loginBehindLimiter(overflow: 'reject' | 'wait', rps: number): ArchitectureGraph {
  const rl: RateLimiterConfig = { kind: 'rate_limiter', algorithm: 'token_bucket', limitPerSec: 2500, scope: 'global', overflow };
  return {
    nodes: [node('mobile', 'client_mobile'), node('lb', 'load_balancer'), node('rl', 'rate_limiter', 1, rl), node('app', 'app_server', 2), node('db', 'sql_db')],
    edges: [edge('mobile', 'lb'), edge('lb', 'rl'), edge('rl', 'app'), edge('app', 'db')],
    simulation: { running: true, speed: 1, traffic: 1, rps, readRatio: 80 },
  };
}

describe('Rate Limiter global com o excesso esperando na fila (sala de espera)', () => {
  it('no pico, deixa passar só o limite e o resto espera: atrás dele ninguém passa do limite', () => {
    const ev = evaluateSimulation(loginBehindLimiter('wait', 5000));
    expect(ev.runtime.app!.servedRps).toBeLessThanOrEqual(2500);
    expect(ev.nodes.app).not.toBe('hot');
    expect(ev.nodes.rl).toBe('warn');
    expect(ev.backingUp).toContain('rl');
    expect(ev.runtime.rl!.queueLagSeconds).toBeGreaterThan(0);
    expect(ev.runtime.rl!.droppedRps).toBe(0);
    expect(ev.runtime.rl!.servedRps).toBe(2500);
    expect(ev.runtime.rl!.waitingRps).toBe(2500);
    expect(ev.reasons.rl).toContain('espera');
  });

  it('abaixo do limite não forma fila', () => {
    const ev = evaluateSimulation(loginBehindLimiter('wait', 1000));
    expect(ev.runtime.rl!.queueLagSeconds).toBe(0);
    expect(ev.nodes.rl).toBe('ok');
    expect(ev.backingUp ?? []).not.toContain('rl');
  });

  it('em modo recusa, o mesmo pico vira 429 no limitador e ele é o gargalo', () => {
    const ev = evaluateSimulation(loginBehindLimiter('reject', 5000));
    expect(ev.nodes.rl).toBe('hot');
    expect(ev.runtime.rl!.droppedRps).toBeGreaterThan(0);
  });
});

/** Dois clientes: o celular entra pela sala de espera, o navegador vai direto ao app (não espera). */
function twoEntrances(rps: number, engineRules?: 'v3'): ArchitectureGraph {
  const rl: RateLimiterConfig = { kind: 'rate_limiter', algorithm: 'token_bucket', limitPerSec: 1250, scope: 'global', overflow: 'wait' };
  return {
    nodes: [node('mobile', 'client_mobile'), node('rl', 'rate_limiter', 1, rl), node('web', 'client_web'), node('app', 'app_server', 4), node('db', 'sql_db')],
    edges: [edge('mobile', 'rl'), edge('rl', 'app'), edge('web', 'app'), edge('app', 'db')],
    simulation: { running: true, speed: 1, traffic: 1, rps, readRatio: 100, ...(engineRules ? { engineRules } : {}) },
  };
}

describe('AD-161: esperar na sala de espera é latência para quem passa por ela', () => {
  it('o tempo na fila (lag ÷ vazão) entra no p99 de quem passa pela sala de espera', () => {
    const ev = evaluateSimulation(loginBehindLimiter('wait', 3000));
    const lagMs = ev.runtime.rl!.queueLagSeconds * 1000;
    expect(lagMs).toBeGreaterThan(10_000);
    expect(ev.readLatency.p99).toBeGreaterThanOrEqual(lagMs);
    expect(ev.writeLatency.p99).toBeGreaterThanOrEqual(lagMs);
    expect(ev.p99LatencyMs).toBeGreaterThanOrEqual(lagMs);
  });

  it('sem fila (abaixo do limite) a sala de espera não acrescenta espera', () => {
    const ev = evaluateSimulation(loginBehindLimiter('wait', 1000));
    expect(ev.runtime.rl!.queueLagSeconds).toBe(0);
    expect(ev.p99LatencyMs).toBeLessThan(1_000);
  });

  it('quem não passa pela sala de espera não espera: com metade do tráfego direto, a média fica perto da metade da espera', () => {
    const ev = evaluateSimulation(twoEntrances(3000));
    const lagMs = ev.runtime.rl!.queueLagSeconds * 1000;
    expect(lagMs).toBeGreaterThan(5_000);
    expect(ev.p99LatencyMs).toBeGreaterThanOrEqual(lagMs);
    expect(ev.avgLatencyMs).toBeGreaterThan(lagMs * 0.4);
    expect(ev.avgLatencyMs).toBeLessThan(lagMs * 0.6);
  });

  it('o motivo ensina o que o motor faz: fila infinita não existe, quem esperaria mais que o timeout vira falha', () => {
    const ev = evaluateSimulation(loginBehindLimiter('wait', 5000));
    const seconds = `${CLIENT_TIMEOUT_MS / 1000}\u00a0s`;
    const pt = engineReasonText(ev.reasonCodes.rl!, 'pt-BR');
    const en = engineReasonText(ev.reasonCodes.rl!, 'en');
    expect(ev.reasonCodes.rl!.code).toBe('waiting-room');
    expect(pt).toContain(seconds);
    expect(pt).toContain('falha');
    expect(pt).not.toContain('sem erro');
    expect(en).toContain(seconds);
    expect(en).toContain('failure');
    expect(en).not.toContain('without error');
  });

  it('ruleset v3 do Ultimato não muda', () => {
    const ev = evaluateSimulation(twoEntrances(3000, 'v3'));
    expect(ev.p99LatencyMs).toBeLessThan(1_000);
  });
});
