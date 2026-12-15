import { describe, expect, it } from 'vitest';
import { mentionsRealBrand, SANDBOX_PROBLEM_ID, type ArchitectureGraph } from '@sdq/shared';
import { pickVideoMime, videoContent } from './video-export';

const graph = (rps: number): ArchitectureGraph => ({
  nodes: [
    { id: 'c', type: 'client_web', label: 'Usuários', position: { x: 0, y: 0 } },
    { id: 'app', type: 'app_server', label: 'API', position: { x: 300, y: 0 } },
    { id: 'db', type: 'sql_db', label: 'Postgres de pedidos', position: { x: 600, y: 0 } },
  ],
  edges: [
    { id: 'e1', from: 'c', to: 'app', direction: 'forward' },
    { id: 'e2', from: 'app', to: 'db', direction: 'forward' },
  ],
  simulation: { running: false, speed: 1, traffic: 1, readRatio: 80, rps },
});

describe('vídeo vertical: formato e conteúdo (AD-175)', () => {
  it('MP4 só com H.264; sem ele, WebM; sem nenhum, null', () => {
    expect(pickVideoMime((m) => m.startsWith('video/mp4;codecs=avc1') || m.startsWith('video/webm'))).toBe('video/mp4;codecs=avc1.42E01E');
    expect(pickVideoMime((m) => m === 'video/mp4' || m.startsWith('video/webm'))).toBe('video/webm;codecs=vp9');
    expect(pickVideoMime((m) => m === 'video/mp4')).toBe('video/mp4');
    expect(pickVideoMime(() => false)).toBeNull();
  });

  it('com folga, o mais fraco é "primeiro a apertar" e não pulsa; acima da capacidade vira gargalo e pulsa', () => {
    const calm = videoContent({ graph: graph(10), problemId: SANDBOX_PROBLEM_ID, missionTitle: null, locale: 'pt-BR', url: 'https://x.test' });
    expect(calm.texts.result.headline).toMatch(/^Primeiro a apertar: /);
    expect(calm.script.nodes.some((n) => n.bottleneck)).toBe(false);
    expect(calm.texts.result.sealed).toBeNull();
    expect(calm.texts.title).toBe('Meu desenho no Laboratório');
    const hot = videoContent({ graph: graph(500_000), problemId: SANDBOX_PROBLEM_ID, missionTitle: null, locale: 'en', url: 'https://x.test' });
    expect(hot.texts.result.headline).toMatch(/^Bottleneck: /);
    expect(hot.script.nodes.filter((n) => n.bottleneck)).toHaveLength(1);
    expect(hot.texts.end.url).toBe('x.test');
  });

  it('nome com marca real sai neutralizado no vídeo', () => {
    const { script, texts } = videoContent({ graph: graph(500_000), problemId: SANDBOX_PROBLEM_ID, missionTitle: null, locale: 'pt-BR', url: 'https://x.test' });
    expect(script.nodes.map((n) => n.label).filter(mentionsRealBrand)).toEqual([]);
    expect(mentionsRealBrand(texts.result.headline)).toBe(false);
  });

  it('numa missão o resultado traz nota, status e selo do juiz determinístico', () => {
    const { texts } = videoContent({ graph: graph(100), problemId: 'url-shortener', missionTitle: 'Encurtador', locale: 'pt-BR', url: 'https://x.test' });
    expect(texts.title).toBe('Minha solução: Encurtador');
    expect(texts.result.verdict).toMatch(/^\d+\/100 · /);
    expect(typeof texts.result.sealed).toBe('boolean');
  });
});
