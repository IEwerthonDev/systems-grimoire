import { describe, expect, it } from 'vitest';
import { buildMentorPrompt, mentorNodeNames } from './mentor-prompt';
import { analyzeTopology } from '../index';
import type { ArchitectureGraph } from '../schema/architecture-graph';

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'node-1', type: 'client_web', label: 'Web Client', position: { x: 0, y: 0, z: 0 } },
    { id: 'node-2', type: 'app_server', label: 'App Server', position: { x: 1, y: 0, z: 0 } },
    { id: 'node-3', type: 'app_server', label: 'App Server', position: { x: 2, y: 0, z: 0 } },
    { id: 'node-4', type: 'sql_db', label: '', position: { x: 3, y: 0, z: 0 } },
  ],
  edges: [
    { id: 'e1', from: 'node-1', to: 'node-2', direction: 'forward' },
    { id: 'e2', from: 'node-2', to: 'node-4', direction: 'forward' },
    { id: 'e3', from: 'node-3', to: 'node-4', direction: 'forward' },
  ],
};

describe('mentor prompt uses readable component names, never internal ids', () => {
  it('names are unique and fall back to the catalog name', () => {
    const names = mentorNodeNames(graph);
    expect(names.get('node-2')).toBe('App Server');
    expect(names.get('node-3')).toBe('App Server (2)');
    expect(names.get('node-4')).toBe('SQL Database');
  });

  it('no node id appears anywhere in the prompt sent to the provider', () => {
    const prompt = buildMentorPrompt({ action: 'bottlenecks', graph, locale: 'pt-BR' }, analyzeTopology(graph));
    expect(prompt).not.toMatch(/node-\d/);
    expect(prompt).toContain('App Server (2)');
  });
});

describe('mentor prompt with the contract (C6)', () => {
  it('lists the promised requirements and the mission goals', () => {
    const prompt = buildMentorPrompt(
      {
        action: 'hint',
        graph: { nodes: [], edges: [] },
        requirements: [{ text: 'Limit per key', status: 'missing' }],
        goals: [{ title: 'Front door', done: false }],
      },
      [],
    );
    expect(prompt).toContain('Requirements the student promised');
    expect(prompt).toContain('Limit per key');
    expect(prompt).toContain('Mission goals');
  });

  it('lists the classic pitfalls the drawing falls into', () => {
    const prompt = buildMentorPrompt({ action: 'hint', graph: { nodes: [], edges: [] }, pitfalls: ['A cache floating off the request path.'] }, []);
    expect(prompt).toContain('Classic interview pitfalls');
    expect(prompt).toContain('A cache floating off the request path.');
  });
});

describe('mentor prompt follows the game language', () => {
  const hot: ArchitectureGraph = {
    ...graph,
    nodes: graph.nodes.map((n) => (n.id === 'node-4' ? { ...n, replicas: 1 } : n)),
    simulation: { running: true, speed: 1, traffic: 1, rps: 200_000, readRatio: 80 },
  };
  const nodeReasons = (prompt: string): string[] => {
    const sim = JSON.parse(prompt.split('Simulation (deterministic engine):\n')[1]!.split('\n')[0]!) as { nodes: Record<string, { reason?: string }> };
    return Object.values(sim.nodes).flatMap((n) => (n.reason ? [n.reason] : []));
  };

  it('in English the per-component reasons of the simulation are in English, in Portuguese they are in Portuguese', () => {
    const en = nodeReasons(buildMentorPrompt({ action: 'bottlenecks', graph: hot, locale: 'en' }, analyzeTopology(hot)));
    const pt = nodeReasons(buildMentorPrompt({ action: 'bottlenecks', graph: hot, locale: 'pt-BR' }, analyzeTopology(hot)));
    expect(en.length).toBeGreaterThan(0);
    expect(en).toHaveLength(pt.length);
    for (let i = 0; i < en.length; i += 1) expect(en[i]).not.toBe(pt[i]);
    expect(en.join(' ')).not.toMatch(/\b(carga|réplicas|capacidade|perto|acima|deste|nó)\b/i);
  });
});

describe('mentor prompt forbids real brands (AD-166)', () => {
  const branded: ArchitectureGraph = {
    nodes: [
      { id: 'node-1', type: 'app_server', label: 'App Server', position: { x: 0, y: 0, z: 0 } },
      { id: 'node-2', type: 'cache_redis', label: 'Redis', position: { x: 1, y: 0, z: 0 } },
    ],
    edges: [{ id: 'e1', from: 'node-1', to: 'node-2', direction: 'forward' }],
  };

  it('carries the rule in the player language', () => {
    expect(buildMentorPrompt({ action: 'hint', graph: branded, locale: 'pt-BR' }, [])).toContain('Nunca cite marcas, empresas ou produtos reais');
    expect(buildMentorPrompt({ action: 'hint', graph: branded, locale: 'en' }, [])).toContain('Never name real brands, companies or products');
  });

  it('a label that names a brand gives way to the generic piece name', () => {
    expect(mentorNodeNames(branded).get('node-2')).toBe('Cache');
    const graphJson = buildMentorPrompt({ action: 'hint', graph: branded, locale: 'en' }, []).split('Graph:\n')[1]!;
    expect(graphJson).not.toContain('"Redis"');
  });
});
