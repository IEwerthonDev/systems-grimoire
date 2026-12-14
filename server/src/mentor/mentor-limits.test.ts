import { describe, expect, it } from 'vitest';
import { handleMentorRequest } from './handle-mentor-request';
import { parseMentorRequestBody } from './mentor-service';
import { createConcurrencyGate } from '../platform/concurrency';

const graph = { nodes: [], edges: [] };

describe('mentor sob carga', () => {
  it('IA que não responde no prazo: devolve a orientação local, marcada como fallback', async () => {
    const res = await handleMentorRequest({
      body: { action: 'evaluate', graph, locale: 'en' },
      ip: '10.0.0.1',
      env: {},
      timeoutMs: 10,
      llmClient: { completeJson: () => new Promise(() => undefined) },
    });
    expect(res.status).toBe(200);
    expect(res.headers?.['X-Mentor-Mode']).toBe('fallback');
    expect(res.body).toMatchObject({ action: 'evaluate' });
  });

  it('fila cheia: orientação local na hora, sem 5xx', async () => {
    const gate = createConcurrencyGate({ maxConcurrent: 1, maxQueue: 0, queueTimeoutMs: 10 });
    let release!: () => void;
    const hold = gate.run(() => new Promise<void>((r) => (release = r)));
    const res = await handleMentorRequest({
      body: { action: 'hint', graph },
      ip: '10.0.0.2',
      env: {},
      gate,
      llmClient: { completeJson: async () => ({ title: 't', body: 'b' }) as never },
    });
    release();
    await hold;
    expect(res.status).toBe(200);
    expect(res.headers?.['X-Mentor-Mode']).toBe('fallback');
  });

  it('recusa grafo acima do teto do link de compartilhamento e achados demais', () => {
    const big = { nodes: Array.from({ length: 201 }, (_, i) => ({ id: `n${i}` })), edges: [] };
    expect(parseMentorRequestBody({ action: 'evaluate', graph: big }).ok).toBe(false);
    const findings = Array.from({ length: 121 }, () => ({ code: 'SPOF' }));
    expect(parseMentorRequestBody({ action: 'evaluate', graph, findings }).ok).toBe(false);
  });
});

describe('mentor sem marca real (AD-166)', () => {
  it('marca que escapa na resposta da IA vira a peça genérica, na língua do jogador', async () => {
    const res = await handleMentorRequest({
      body: { action: 'hint', graph, locale: 'pt-BR' },
      ip: '10.0.0.3',
      env: {},
      llmClient: { completeJson: async () => ({ title: 'Ponha um Redis', body: 'Como o iFood faz: Kafka entre o app e o Postgres.' }) as never },
    });
    expect(res.headers?.['X-Mentor-Mode']).toBe('ai');
    expect(res.body).toMatchObject({ title: 'Ponha um Cache', body: 'Como o app de delivery faz: Event Log entre o app e o SQL Database.' });
  });
});
