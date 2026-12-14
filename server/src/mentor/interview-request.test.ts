import { describe, expect, it } from 'vitest';
import { buildInterviewQuestions, MISSION_FIXTURES } from '@sdq/shared';
import { handleMentorRequest } from './handle-mentor-request';
import type { LlmClient } from '../judge/mock-llm-client';

const graph = MISSION_FIXTURES['url-shortener/great']!;
const cacheQ = buildInterviewQuestions('url-shortener', graph).find((q) => q.topic === 'cache')!;
const good = 'Se o cache cair, todas as leituras vão pro banco, que fica sobrecarregado, e a latência p99 sobe de 20 ms para segundos, porque cada miss vira consulta.';
const body = (extra: Record<string, unknown> = {}) => ({ kind: 'interview', problemId: 'url-shortener', graph, questionId: cacheQ.id, answer: good, locale: 'pt-BR', ...extra });
const keyed = { LLM_API_KEY: 'k' } as NodeJS.ProcessEnv;

function fakeAi(reply: unknown, seen: string[] = []): LlmClient {
  return {
    async completeJson<T>(prompt: { text?: string }): Promise<T> {
      seen.push(prompt.text ?? '');
      if (reply instanceof Error) throw reply;
      return reply as T;
    },
  };
}

describe('POST /api/mentor kind=interview (AD-176)', () => {
  it('sem chave de IA, avalia por regras e diz o que faltou', async () => {
    const res = await handleMentorRequest({ body: body({ answer: 'cai tudo' }), ip: '1', env: {} });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ kind: 'interview', mode: 'rules', questionId: cacheQ.id });
    expect((res.body as { score: number }).score).toBeLessThanOrEqual(30);
    expect((res.body as { feedback: string[] }).feedback.join(' ')).toMatch(/Faltou falar de/);
  });

  it('com IA, a nota fica a no máximo 15 pontos da nota por regras e a marca real some do retorno', async () => {
    const seen: string[] = [];
    const res = await handleMentorRequest({ body: body(), ip: '1', env: keyed, llmClient: fakeAi({ score: 0, feedback: 'Bom, mas cite o Redis.', followUp: 'E se o Redis demorar?' }, seen) });
    const out = res.body as { mode: string; score: number; feedback: string[]; followUp: string };
    expect(out.mode).toBe('ai');
    expect(out.score).toBeGreaterThanOrEqual(75);
    expect(out.feedback[0]).not.toMatch(/Redis/);
    expect(out.followUp).not.toMatch(/Redis/);
    expect(seen[0]).toContain('<PLAYER_DATA>');
    expect(seen[0]).toContain(cacheQ.text['pt-BR']);
  });

  it('IA que falha cai nas regras', async () => {
    const res = await handleMentorRequest({ body: body(), ip: '1', env: keyed, llmClient: fakeAi(new Error('boom')) });
    expect(res.body).toMatchObject({ mode: 'rules' });
    expect(res.headers?.['X-Mentor-Mode']).toBe('fallback');
  });

  it('pergunta que o desenho não faz mais é 409; corpo ruim é 400', async () => {
    expect((await handleMentorRequest({ body: body({ questionId: 'queue:nada' }), ip: '1', env: {} })).status).toBe(409);
    expect((await handleMentorRequest({ body: body({ answer: 'x'.repeat(2001) }), ip: '1', env: {} })).status).toBe(400);
    expect((await handleMentorRequest({ body: body({ problemId: 'nope' }), ip: '1', env: {} })).status).toBe(400);
  });
});
