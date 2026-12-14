import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import { evaluateMission } from './evaluate-mission';
import { MISSION_FIXTURES, MISSIONS } from './fichas';

/** AD-158: a estrela pede balanceador redundante ou gerenciado e nenhuma peça sozinha no caminho de leitura. */
const f1 = MISSIONS.find((m) => m.id === 'url-shortener')!;
const great = MISSION_FIXTURES['url-shortener/great']!;
const noSpof = (graph: ArchitectureGraph) => evaluateMission(f1, graph, 'pt-BR').bonuses.find((b) => b.id === 'no-spof')!.done;
const patch = (graph: ArchitectureGraph, id: string, change: Partial<ComponentNode>): ArchitectureGraph => ({
  ...graph,
  nodes: graph.nodes.map((n) => (n.id === id ? { ...n, ...change } : n)),
});

describe('F1: estrela "Balanceador redundante ou gerenciado e nenhum ponto único"', () => {
  it('vale com um Load Balancer gerenciado de uma unidade só', () => {
    expect(noSpof(patch(great, 'lb', { replicas: 1 }))).toBe(true);
  });
  it('não vale com o App Server ou o Cache sozinhos', () => {
    expect(noSpof(patch(great, 'app', { replicas: 1 }))).toBe(false);
    expect(noSpof(patch(great, 'cache', { replicas: 1 }))).toBe(false);
  });
  it('não vale com o banco sem réplica', () => {
    const g = structuredClone(great);
    g.nodes = g.nodes.map((n) => (n.config?.kind === 'sql_db' ? { ...n, config: { ...n.config, replicationFactor: 1 } } : n));
    expect(noSpof(g)).toBe(false);
  });
  it('balanceador que você roda (Reverse Proxy) precisa de 2 réplicas', () => {
    expect(noSpof(patch(great, 'lb', { type: 'reverse_proxy', replicas: 1, config: undefined }))).toBe(false);
    expect(noSpof(patch(great, 'lb', { type: 'reverse_proxy', replicas: 2, config: undefined }))).toBe(true);
  });
  it('sem balanceador na frente não vale', () => {
    const g: ArchitectureGraph = {
      ...great,
      nodes: great.nodes.filter((n) => n.id !== 'lb'),
      edges: [...great.edges.filter((e) => e.from !== 'lb' && e.to !== 'lb'), { id: 'client-app', from: 'client', to: 'app', direction: 'forward' }],
    };
    expect(noSpof(g)).toBe(false);
  });
});
