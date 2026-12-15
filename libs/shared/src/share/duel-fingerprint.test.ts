import { describe, expect, it } from 'vitest';
import { MISSION_FIXTURES } from '../missions/fichas';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import { duelGraphFingerprint, sameDuelDesign } from './duel-fingerprint';

const great = MISSION_FIXTURES['url-shortener/great']!;

function disguise(g: ArchitectureGraph): ArchitectureGraph {
  const ids = new Map(g.nodes.map((n, i) => [n.id, `z${i}`]));
  return {
    ...g,
    nodes: [...g.nodes].reverse().map((n) => ({ ...n, id: ids.get(n.id)!, label: 'x', note: 'copiei', position: { x: -n.position.x, y: n.position.y + 77 } })),
    edges: [...g.edges].reverse().map((e, i) => ({ ...e, id: `e${i}`, label: 'seta', from: ids.get(e.from)!, to: ids.get(e.to)! })),
  };
}

describe('impressão digital do desenho do duelo (AD-181)', () => {
  it('ids, rótulos, notas, posições e ordem não mudam a impressão digital', () => {
    expect(duelGraphFingerprint(disguise(great))).toBe(duelGraphFingerprint(great));
    expect(sameDuelDesign(great, disguise(great))).toBe(true);
  });

  it('réplicas, configuração ou uma seta a mais são outro desenho', () => {
    const scaled = { ...great, nodes: great.nodes.map((n, i) => (i === 1 ? { ...n, replicas: (n.replicas ?? 1) + 1 } : n)) };
    expect(sameDuelDesign(great, scaled)).toBe(false);
    const [a, b] = great.nodes;
    const extra = { ...great, edges: [...great.edges, { id: 'extra', from: b!.id, to: a!.id, direction: 'forward' as const }] };
    expect(sameDuelDesign(great, extra)).toBe(false);
    const turned = { ...great, edges: great.edges.map((e, i) => (i === 0 ? { ...e, from: e.to, to: e.from } : e)) };
    expect(sameDuelDesign(great, turned)).toBe(false);
  });

  it('as fichas de cada missão têm impressões digitais diferentes entre si', () => {
    const prints = Object.values(MISSION_FIXTURES).map(duelGraphFingerprint);
    const graphs = Object.values(MISSION_FIXTURES).map((g) => JSON.stringify(g));
    expect(new Set(prints).size).toBe(new Set(graphs).size);
  });
});
