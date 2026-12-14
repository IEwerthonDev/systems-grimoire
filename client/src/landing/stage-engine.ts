import type { ArchitectureGraph } from '@sdq/shared';
/* caminhos diretos: o barrel de @sdq/shared puxaria os catálogos inteiros */
/* o núcleo do motor sem caos nem escritas duplicadas: o palco não usa */
import { evaluateSimulationWith } from '@sdq/shared/simulation/evaluate-core';
import { normalizeGraph } from '@sdq/shared/schema/normalize-graph';
import { STAGE_EDGES, STAGE_NODES, type StageNodeState, type StageState } from './stage-graph';

/**
 * O motor do palco da landing. Fica fora do chunk de entrada (AD-160): `horde-stage.ts` o carrega
 * por import dinâmico e o `index.html` já o pede em `modulepreload`, então ele baixa junto da entrada.
 */
export function stageGraph(rps: number): ArchitectureGraph {
  const readFrac = 0.8;
  return normalizeGraph({
    nodes: STAGE_NODES.map((n, i) => ({
      id: n.id,
      type: n.type,
      label: n.label,
      position: { x: i * 10, y: 0, z: 0 },
      ...(n.replicas ? { replicas: n.replicas } : {}),
    })),
    edges: STAGE_EDGES.map((e) => ({ id: e.id, from: e.from, to: e.to, direction: 'forward' as const, label: e.label })),
    simulation: {
      running: true,
      speed: 1,
      traffic: 1,
      readRatio: 80,
      rps,
      readRps: rps * readFrac,
      writeRps: rps * (1 - readFrac),
    },
  });
}

/** Runs the real engine (evaluateSimulation, without chaos or duplicate writes) on the tutorial graph at the given ingress. */
export function evaluateStage(rps: number): StageState {
  const ev = evaluateSimulationWith(stageGraph(rps), null, {});
  const nodes: Record<string, StageNodeState> = {};
  for (const n of STAGE_NODES) {
    nodes[n.id] = {
      level: ev.nodes[n.id] ?? 'ok',
      utilPct: Math.round((ev.runtime[n.id]?.utilization ?? 0) * 100),
      latencyMs: ev.latencyMs[n.id] ?? 0,
      reason: ev.reasons[n.id] ?? null,
    };
  }
  const hot = STAGE_NODES.filter((n) => nodes[n.id]!.level === 'hot').map((n) => n.id);
  const worst = [...STAGE_NODES]
    .filter((n) => nodes[n.id]!.level === 'hot')
    .sort((a, b) => nodes[b.id]!.utilPct - nodes[a.id]!.utilPct)[0];
  return {
    rps,
    nodes,
    edgeRps: ev.edgeRps,
    hot,
    bottleneck: worst
      ? { id: worst.id, label: worst.label, reason: nodes[worst.id]!.reason }
      : null,
  };
}

