import type { ArchitectureGraph, ComponentType, PressureLevel } from '@sdq/shared';

/**
 * Roteiro do vídeo vertical do desenho (AD-175): quadro a quadro, puro e determinístico, para o desenho no canvas 2D
 * e para o teste. Quatro atos: a arquitetura aparece (peça a peça ao longo do fluxo, depois as setas), a horda passa
 * (camada a camada, cada peça ganha a cor da pressão e o gargalo pulsa), o resultado e o fim com a URL do jogo.
 */
export const VIDEO_WIDTH = 1080;
export const VIDEO_HEIGHT = 1920;
export const VIDEO_FPS = 30;

export const PHASES = {
  build: { start: 0, end: 3600 },
  horde: { start: 3600, end: 7600 },
  result: { start: 7600, end: 10600 },
  end: { start: 10600, end: 12000 },
} as const;
export const VIDEO_DURATION_MS = PHASES.end.end;
export type VideoPhase = keyof typeof PHASES;

/** Onde o desenho cabe no quadro: abaixo do título e da legenda, acima do cartão do resultado. */
export const ARCH_AREA = { x: 60, y: 400, w: 960, h: 1020 } as const;

export interface VideoFacts {
  graph: ArchitectureGraph;
  /** Pressão de cada peça na carga do desenho (a mesma simulação do canvas). */
  pressures: Record<string, PressureLevel>;
  /** Requisições por segundo em cada seta. */
  edgeRps: Record<string, number>;
  bottleneckId: string | null;
}

export interface ScriptNode {
  id: string;
  type: ComponentType;
  label: string;
  replicas: number;
  x: number;
  y: number;
  appearAt: number;
  /** Quando a horda chega nesta peça. */
  reachedAt: number;
  pressure: PressureLevel;
  bottleneck: boolean;
}

export interface ScriptEdge {
  id: string;
  from: string;
  to: string;
  drawAt: number;
  drawMs: number;
  /** Partículas da horda nesta seta (0 sem tráfego). */
  particles: number;
}

export interface VideoScript {
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  frameCount: number;
  /** O desenho corre da esquerda para a direita no canvas; no vídeo em pé ele desce de cima para baixo. */
  rotated: boolean;
  card: { w: number; h: number };
  nodes: ScriptNode[];
  edges: ScriptEdge[];
}

export interface FrameNode {
  id: string;
  alpha: number;
  scale: number;
  tint: 'idle' | PressureLevel;
  /** 0..1, só no gargalo depois que a horda chega. */
  pulse: number;
}

export interface VideoFrame {
  t: number;
  phase: VideoPhase;
  nodes: FrameNode[];
  edges: Array<{ id: string; progress: number }>;
  particles: Array<{ edgeId: string; at: number }>;
  resultAlpha: number;
  endAlpha: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const easeOut = (v: number): number => 1 - (1 - clamp01(v)) ** 3;

function hash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/** Profundidade de cada peça no fluxo (quem ninguém chama fica no 0); ciclos cortados na primeira volta. */
function depths(graph: ArchitectureGraph): Map<string, number> {
  const incoming = new Map<string, string[]>(graph.nodes.map((n) => [n.id, []]));
  for (const e of graph.edges) incoming.get(e.to)?.push(e.from);
  const out = new Map<string, number>();
  const visiting = new Set<string>();
  const depth = (id: string): number => {
    const known = out.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const parents = (incoming.get(id) ?? []).filter((p) => incoming.has(p));
    const d = parents.length === 0 ? 0 : Math.max(...parents.map(depth)) + 1;
    visiting.delete(id);
    out.set(id, d);
    return d;
  };
  for (const n of graph.nodes) depth(n.id);
  return out;
}

export function buildVideoScript(facts: VideoFacts): VideoScript {
  const { graph } = facts;
  const xs = graph.nodes.map((n) => n.position.x);
  const ys = graph.nodes.map((n) => n.position.y);
  const spanX = xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  const spanY = ys.length ? Math.max(...ys) - Math.min(...ys) : 0;
  const rotated = spanX > spanY;
  const pts = graph.nodes.map((n) => (rotated ? { id: n.id, u: n.position.y, v: n.position.x } : { id: n.id, u: n.position.x, v: n.position.y }));
  const minU = Math.min(...pts.map((p) => p.u), 0);
  const maxU = Math.max(...pts.map((p) => p.u), 0);
  const minV = Math.min(...pts.map((p) => p.v), 0);
  const maxV = Math.max(...pts.map((p) => p.v), 0);
  const spanU = maxU - minU;
  const spanV = maxV - minV;
  const cardW = 250;
  const scale = Math.min(spanU > 0 ? (ARCH_AREA.w - cardW) / spanU : Infinity, spanV > 0 ? (ARCH_AREA.h - 160) / spanV : Infinity, 1.6);
  const s = Number.isFinite(scale) ? scale : 1;
  /* numa coluna só não há vizinho ao lado: o cartão cresce para ler no celular */
  const w = Math.round(Math.max(150, Math.min(360, spanU > 0 ? Math.min(s * 190, ARCH_AREA.w - spanU * s) : 360)));
  const h = Math.round(w * 0.42);
  const cx = ARCH_AREA.x + ARCH_AREA.w / 2;
  const cy = ARCH_AREA.y + ARCH_AREA.h / 2;
  const place = new Map(pts.map((p) => [p.id, { x: cx + (p.u - (minU + maxU) / 2) * s, y: cy + (p.v - (minV + maxV) / 2) * s }]));

  const depth = depths(graph);
  const maxDepth = Math.max(0, ...depth.values());
  const order = [...graph.nodes].sort((a, b) => place.get(a.id)!.y - place.get(b.id)!.y || place.get(a.id)!.x - place.get(b.id)!.x);
  const buildSpan = PHASES.build.end - PHASES.build.start;
  const step = order.length > 1 ? (buildSpan * 0.55) / (order.length - 1) : 0;
  const appear = new Map(order.map((n, i) => [n.id, Math.round(PHASES.build.start + 200 + i * step)]));
  const hordeStep = maxDepth > 0 ? Math.min(450, ((PHASES.horde.end - PHASES.horde.start) * 0.5) / maxDepth) : 0;

  const nodes: ScriptNode[] = order.map((n) => ({
    id: n.id,
    type: n.type,
    label: n.label,
    replicas: n.replicas ?? 1,
    ...place.get(n.id)!,
    appearAt: appear.get(n.id)!,
    reachedAt: Math.round(PHASES.horde.start + (depth.get(n.id) ?? 0) * hordeStep),
    pressure: facts.pressures[n.id] ?? 'ok',
    bottleneck: n.id === facts.bottleneckId,
  }));
  const known = new Set(nodes.map((n) => n.id));
  const edges: ScriptEdge[] = graph.edges
    .filter((e) => known.has(e.from) && known.has(e.to))
    .map((e) => {
      const drawMs = 380;
      const ready = Math.max(appear.get(e.from)!, appear.get(e.to)!) + 160;
      const rps = facts.edgeRps[e.id] ?? 0;
      return {
        id: e.id,
        from: e.from,
        to: e.to,
        drawAt: Math.min(ready, PHASES.build.end - drawMs - 100),
        drawMs,
        particles: rps > 0 ? Math.max(1, Math.min(6, Math.round(Math.log10(rps + 1) * 1.5))) : 0,
      };
    });
  return {
    width: VIDEO_WIDTH,
    height: VIDEO_HEIGHT,
    fps: VIDEO_FPS,
    durationMs: VIDEO_DURATION_MS,
    frameCount: Math.round((VIDEO_DURATION_MS / 1000) * VIDEO_FPS),
    rotated,
    card: { w, h },
    nodes,
    edges,
  };
}

export function phaseAt(t: number): VideoPhase {
  if (t < PHASES.horde.start) return 'build';
  if (t < PHASES.result.start) return 'horde';
  if (t < PHASES.end.start) return 'result';
  return 'end';
}

const PARTICLE_PERIOD_MS = 900;

/** O quadro do instante `t` (ms desde o começo do vídeo). */
export function frameAt(script: VideoScript, t: number): VideoFrame {
  const time = Math.max(0, Math.min(script.durationMs, t));
  const reached = new Map(script.nodes.map((n) => [n.id, n.reachedAt]));
  const nodes: FrameNode[] = script.nodes.map((n) => {
    const local = (time - n.appearAt) / 320;
    const hit = time >= n.reachedAt;
    return {
      id: n.id,
      alpha: easeOut(local),
      scale: local <= 0 ? 0.6 : local >= 1 ? 1 : 0.6 + 0.4 * easeOut(local) + Math.sin(clamp01(local) * Math.PI) * 0.08,
      tint: hit ? n.pressure : 'idle',
      pulse: hit && n.bottleneck ? 0.5 + 0.5 * Math.sin(((time - n.reachedAt) / 260) * Math.PI) : 0,
    };
  });
  const edges = script.edges.map((e) => ({ id: e.id, progress: easeOut((time - e.drawAt) / e.drawMs) }));
  const particles: VideoFrame['particles'] = [];
  if (time >= PHASES.horde.start && time < PHASES.result.start + 600) {
    for (const e of script.edges) {
      const from = reached.get(e.from) ?? Infinity;
      if (time < from || e.particles === 0) continue;
      const offset = hash(e.id);
      for (let k = 0; k < e.particles; k++) {
        const at = ((time - from) / PARTICLE_PERIOD_MS + k / e.particles + offset) % 1;
        particles.push({ edgeId: e.id, at });
      }
    }
  }
  return {
    t: time,
    phase: phaseAt(time),
    nodes,
    edges,
    particles,
    resultAlpha: easeOut((time - PHASES.result.start) / 450),
    endAlpha: easeOut((time - PHASES.end.start) / 400),
  };
}
