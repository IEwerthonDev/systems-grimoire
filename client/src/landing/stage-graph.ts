import type { ComponentType, PressureLevel } from '@sdq/shared';
/*
 * Só dados e tipos do palco: o motor fica em `stage-engine.ts`, carregado por import dinâmico.
 * O chunk de entrada da landing tem orçamento (AD-061) e o motor cresce a cada regra nova (AD-160).
 */

/** The tutorial graph (URL shortener): Web → LB → App ×3 → Cache / Banco SQL / Fila. */
export const STAGE_NODES: ReadonlyArray<{ id: string; type: ComponentType; label: string; replicas?: number }> = [
  { id: 'web', type: 'client_web', label: 'Web' },
  { id: 'lb', type: 'load_balancer', label: 'Load Balancer' },
  { id: 'app', type: 'app_server', label: 'App Server', replicas: 3 },
  { id: 'redis', type: 'cache_redis', label: 'Cache' },
  { id: 'db', type: 'sql_db', label: 'Banco SQL' },
  { id: 'mq', type: 'message_queue', label: 'Fila' },
];

export const STAGE_EDGES: ReadonlyArray<{ id: string; from: string; to: string; label?: string }> = [
  { id: 'e1', from: 'web', to: 'lb' },
  { id: 'e2', from: 'lb', to: 'app' },
  { id: 'e3', from: 'app', to: 'redis', label: 'READ' },
  { id: 'e4', from: 'app', to: 'db', label: 'WRITE' },
  { id: 'e5', from: 'app', to: 'mq', label: 'ASYNC' },
];

export const STAGE_MIN_RPS = 500;
export const STAGE_MAX_RPS = 80_000;

/** Slider position 0..1000 ↔ RPS on a log scale (500 → 80.000). */
export function sliderToRps(value: number): number {
  const t = Math.min(1, Math.max(0, value / 1000));
  const rps = STAGE_MIN_RPS * (STAGE_MAX_RPS / STAGE_MIN_RPS) ** t;
  return rps < 1000 ? Math.round(rps / 10) * 10 : Math.round(rps / 100) * 100;
}

export function rpsToSlider(rps: number): number {
  const clamped = Math.min(STAGE_MAX_RPS, Math.max(STAGE_MIN_RPS, rps));
  return Math.round((Math.log(clamped / STAGE_MIN_RPS) / Math.log(STAGE_MAX_RPS / STAGE_MIN_RPS)) * 1000);
}

export interface StageNodeState {
  level: PressureLevel;
  utilPct: number;
  latencyMs: number;
  reason: string | null;
}

export interface StageState {
  rps: number;
  nodes: Record<string, StageNodeState>;
  edgeRps: Record<string, number>;
  hot: string[];
  bottleneck: { id: string; label: string; reason: string | null } | null;
}
