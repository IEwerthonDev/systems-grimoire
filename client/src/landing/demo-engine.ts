import type { ArchitectureGraph } from '@sdq/shared';
import { evaluateSimulationWith } from '@sdq/shared/simulation/evaluate-core';
import { normalizeGraph } from '@sdq/shared/schema/normalize-graph';
import { DEMO_NODES, DEMO_RPS, type DemoLevel, type DemoReading } from './demo-script';

/**
 * O motor real na demo da landing (AD-185): Usuários → Load Balancer → App Server ×N → Banco SQL,
 * 90 % leitura como a missão 1. Mesmo núcleo do palco (`stage-engine.ts`), carregado sob demanda.
 */
const READ_FRAC = 0.9;

export function demoGraph(replicas: number, rps: number = DEMO_RPS): ArchitectureGraph {
  const nodes = [
    { id: 'users', type: 'client_web', label: 'Usuários' },
    { id: 'lb', type: 'load_balancer', label: 'Load Balancer' },
    { id: 'app', type: 'app_server', label: 'App Server', replicas },
    { id: 'db', type: 'sql_db', label: 'Banco SQL' },
  ] as const;
  return normalizeGraph({
    nodes: nodes.map((n, i) => ({ ...n, position: { x: i * 10, y: 0, z: 0 } })),
    edges: [
      { id: 'users-lb', from: 'users', to: 'lb', direction: 'forward' as const },
      { id: 'lb-app', from: 'lb', to: 'app', direction: 'forward' as const },
      { id: 'app-db', from: 'app', to: 'db', direction: 'forward' as const },
    ],
    simulation: {
      running: true,
      speed: 1,
      traffic: 1,
      readRatio: READ_FRAC * 100,
      rps,
      readRps: rps * READ_FRAC,
      writeRps: rps * (1 - READ_FRAC),
    },
  });
}

export function evaluateDemo(replicas: number, rps: number = DEMO_RPS): DemoReading {
  const ev = evaluateSimulationWith(demoGraph(replicas, rps), null, {});
  const node = (id: 'lb' | 'app' | 'db'): { level: DemoLevel; utilPct: number } => ({
    level: (ev.nodes[id] ?? 'ok') as DemoLevel,
    utilPct: Math.round((ev.runtime[id]?.utilization ?? 0) * 100),
  });
  const nodes = { lb: node('lb'), app: node('app'), db: node('db') };
  const hot = DEMO_NODES.filter((id) => id !== 'users' && nodes[id].level === 'hot');
  return {
    rps,
    servedRps: Math.round(ev.servedRps ?? rps),
    replicas,
    nodes,
    edgeRps: {
      'users-lb': Math.round(ev.edgeRps['users-lb'] ?? 0),
      'lb-app': Math.round(ev.edgeRps['lb-app'] ?? 0),
      'app-db': Math.round(ev.edgeRps['app-db'] ?? 0),
    },
    hot,
    holds: hot.length === 0,
  };
}
