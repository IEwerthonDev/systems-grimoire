import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '@sdq/shared';
import { ARCH_AREA, buildVideoScript, frameAt, PHASES, phaseAt, VIDEO_FPS, type VideoFacts } from './video-script';

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'db', type: 'sql_db', label: 'Pedidos', position: { x: 900, y: 0 } },
    { id: 'client', type: 'client_web', label: 'Usuários', position: { x: 0, y: 0 } },
    { id: 'lb', type: 'load_balancer', label: 'LB', position: { x: 300, y: 0 } },
    { id: 'app', type: 'app_server', label: 'API', position: { x: 600, y: 0 }, replicas: 3 },
    { id: 'cache', type: 'cache_redis', label: 'Cache', position: { x: 900, y: 200 } },
  ],
  edges: [
    { id: 'e1', from: 'client', to: 'lb', direction: 'forward' },
    { id: 'e2', from: 'lb', to: 'app', direction: 'forward' },
    { id: 'e3', from: 'app', to: 'db', direction: 'forward' },
    { id: 'e4', from: 'app', to: 'cache', direction: 'forward' },
  ],
};

const facts: VideoFacts = {
  graph,
  pressures: { client: 'ok', lb: 'ok', app: 'warn', db: 'hot', cache: 'ok' },
  edgeRps: { e1: 5000, e2: 5000, e3: 1200, e4: 0 },
  bottleneckId: 'db',
};

describe('roteiro do vídeo vertical (AD-175)', () => {
  const script = buildVideoScript(facts);

  it('9:16 em 1080×1920, entre 8 e 15 s, um quadro por 1/30 s', () => {
    expect([script.width, script.height]).toEqual([1080, 1920]);
    expect(script.durationMs).toBeGreaterThanOrEqual(8000);
    expect(script.durationMs).toBeLessThanOrEqual(15000);
    expect(script.frameCount).toBe((script.durationMs / 1000) * VIDEO_FPS);
  });

  it('atos em ordem: arquitetura, horda, resultado, fim com a URL', () => {
    expect([phaseAt(0), phaseAt(PHASES.horde.start), phaseAt(PHASES.result.start), phaseAt(script.durationMs)]).toEqual(['build', 'horde', 'result', 'end']);
    expect(PHASES.build.end).toBe(PHASES.horde.start);
    expect(PHASES.horde.end).toBe(PHASES.result.start);
    expect(PHASES.result.end).toBe(PHASES.end.start);
  });

  it('a arquitetura aparece peça a peça ao longo do fluxo e fica inteira, com as setas, antes da horda', () => {
    const order = [...script.nodes].sort((a, b) => a.appearAt - b.appearAt).map((n) => n.id);
    expect(order.indexOf('client')).toBeLessThan(order.indexOf('lb'));
    expect(order.indexOf('lb')).toBeLessThan(order.indexOf('app'));
    expect(order.indexOf('app')).toBeLessThan(order.indexOf('db'));
    const start = frameAt(script, 0);
    expect(start.nodes.every((n) => n.alpha === 0)).toBe(true);
    const middle = frameAt(script, 1200);
    expect(middle.nodes.some((n) => n.alpha === 1) && middle.nodes.some((n) => n.alpha === 0)).toBe(true);
    const ready = frameAt(script, PHASES.horde.start - 1);
    expect(ready.nodes.every((n) => n.alpha === 1 && n.scale === 1)).toBe(true);
    expect(ready.edges.every((e) => e.progress === 1)).toBe(true);
    expect(ready.particles).toEqual([]);
    expect(ready.nodes.every((n) => n.tint === 'idle')).toBe(true);
  });

  it('a horda passa camada a camada: partícula só em seta com tráfego, peça ganha a cor da pressão ao ser alcançada, gargalo pulsa', () => {
    const early = frameAt(script, PHASES.horde.start + 10);
    expect(early.nodes.find((n) => n.id === 'client')!.tint).toBe('ok');
    expect(early.nodes.find((n) => n.id === 'db')!.tint).toBe('idle');
    expect(early.particles.every((p) => p.edgeId === 'e1')).toBe(true);
    const late = frameAt(script, PHASES.horde.end - 100);
    expect(late.nodes.find((n) => n.id === 'db')).toMatchObject({ tint: 'hot' });
    expect(late.nodes.find((n) => n.id === 'app')).toMatchObject({ tint: 'warn', pulse: 0 });
    expect(new Set(late.particles.map((p) => p.edgeId))).toEqual(new Set(['e1', 'e2', 'e3']));
    expect(late.particles.every((p) => p.at >= 0 && p.at < 1)).toBe(true);
    const pulses = [0, 130, 260, 390].map((d) => frameAt(script, PHASES.horde.end - 1000 + d).nodes.find((n) => n.id === 'db')!.pulse);
    expect(Math.max(...pulses) - Math.min(...pulses)).toBeGreaterThan(0.3);
  });

  it('o resultado entra depois da horda e o fim com a URL só no último ato, inteiro no último quadro', () => {
    expect(frameAt(script, PHASES.result.start - 1).resultAlpha).toBe(0);
    expect(frameAt(script, PHASES.result.start + 600).resultAlpha).toBe(1);
    expect(frameAt(script, PHASES.end.start - 1).endAlpha).toBe(0);
    expect(frameAt(script, script.durationMs).endAlpha).toBe(1);
    expect(frameAt(script, PHASES.end.end + 5000).t).toBe(script.durationMs);
  });

  it('desenho largo vira de pé: o fluxo desce e tudo cabe na área do desenho', () => {
    expect(script.rotated).toBe(true);
    const y = (id: string) => script.nodes.find((n) => n.id === id)!.y;
    expect(y('client')).toBeLessThan(y('lb'));
    expect(y('app')).toBeLessThan(y('db'));
    for (const n of script.nodes) {
      expect(n.x - script.card.w / 2).toBeGreaterThanOrEqual(ARCH_AREA.x - 1);
      expect(n.x + script.card.w / 2).toBeLessThanOrEqual(ARCH_AREA.x + ARCH_AREA.w + 1);
      expect(n.y - script.card.h / 2).toBeGreaterThanOrEqual(ARCH_AREA.y - 1);
      expect(n.y + script.card.h / 2).toBeLessThanOrEqual(ARCH_AREA.y + ARCH_AREA.h + 1);
    }
  });

  it('determinístico e com uma peça só', () => {
    expect(frameAt(buildVideoScript(facts), 5000)).toEqual(frameAt(buildVideoScript(facts), 5000));
    const one = buildVideoScript({ graph: { nodes: [graph.nodes[0]!], edges: [] }, pressures: {}, edgeRps: {}, bottleneckId: null });
    expect(one.nodes).toHaveLength(1);
    expect(frameAt(one, PHASES.horde.start).nodes[0]!.alpha).toBe(1);
  });
});
