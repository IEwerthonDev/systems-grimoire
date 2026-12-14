import { evaluateSimulation } from '../simulation/evaluate-simulation';
import type { ArchitectureGraph } from '../schema/architecture-graph';

/** Os números que o link mostra (prévia e página só-leitura): a mesma simulação do canvas, sem caos. */
export interface ShareStats {
  nodes: number;
  edges: number;
  loadRps: number;
  servedRps: number;
  p95LatencyMs: number;
  availabilityPct: number;
}

export function computeShareStats(graph: ArchitectureGraph): ShareStats {
  const base = { nodes: graph.nodes.length, edges: graph.edges.length };
  if (graph.nodes.length === 0) return { ...base, loadRps: 0, servedRps: 0, p95LatencyMs: 0, availabilityPct: 0 };
  const ev = evaluateSimulation(graph, null);
  const finite = (n: number): number => (Number.isFinite(n) ? n : 0);
  return {
    ...base,
    loadRps: Math.round(finite(ev.ingressRps)),
    servedRps: Math.round(finite(ev.servedRps)),
    p95LatencyMs: Math.round(finite(ev.p95LatencyMs)),
    availabilityPct: Math.round(finite(ev.availability) * 10) / 10,
  };
}

/** Recebe carga e não atende nada a tempo (ex.: espera da sala de espera acima de 30 s, AD-161): não há latência a mostrar. */
export function servesNothing(stats: ShareStats): boolean {
  return stats.nodes > 0 && stats.loadRps > 0 && stats.servedRps === 0;
}

/** 1234 → "1,2k"; 2500000 → "2,5M" (vírgula em PT, ponto em EN). */
export function formatCompactNumber(value: number, locale: 'pt-BR' | 'en'): string {
  const sep = locale === 'en' ? '.' : ',';
  const fmt = (n: number, suffix: string): string => {
    const rounded = n >= 100 ? Math.round(n).toString() : (Math.round(n * 10) / 10).toString();
    return `${rounded.replace('.', sep)}${suffix}`;
  };
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return fmt(value / 1_000_000, 'M');
  if (abs >= 1_000) return fmt(value / 1_000, 'k');
  return fmt(value, '');
}
