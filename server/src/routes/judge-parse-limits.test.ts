import { describe, expect, it } from 'vitest';
import { getGoldenGraph, URL_SHORTENER_ID } from '@sdq/shared';
import { parseJudgeRequestBody } from './judge-parse';

const base = () => ({
  problemId: URL_SHORTENER_ID,
  requirements: { functional: ['Encurtar URL'], nonFunctional: [] as string[] },
  graph: getGoldenGraph('good'),
  mode: 'study',
});

describe('entrada do juiz', () => {
  it('aceita a submissão normal', () => {
    expect(parseJudgeRequestBody(base()).ok).toBe(true);
  });

  it('recusa requisito gigante ou lista de requisitos sem fim', () => {
    const long = base();
    long.requirements.functional = ['x'.repeat(501)];
    expect(parseJudgeRequestBody(long)).toMatchObject({ ok: false });
    const many = base();
    many.requirements.nonFunctional = Array.from({ length: 41 }, (_, i) => `r${i}`);
    expect(parseJudgeRequestBody(many)).toMatchObject({ ok: false });
  });

  it('recusa grafo acima de 200 nós antes de validar o resto', () => {
    const body = base();
    const nodes = Array.from({ length: 201 }, (_, i) => ({ ...body.graph.nodes[0]!, id: `n${i}` }));
    const parsed = parseJudgeRequestBody({ ...body, graph: { ...body.graph, nodes, edges: [] } });
    expect(parsed).toMatchObject({ ok: false, message: expect.stringContaining('200') });
  });

  it('recusa problemId absurdo', () => {
    expect(parseJudgeRequestBody({ ...base(), problemId: 'p'.repeat(500) }).ok).toBe(false);
  });

  it('aceita o modo entrevista e recusa o speedrun aposentado (AD-066)', () => {
    expect(parseJudgeRequestBody({ ...base(), mode: 'interview' })).toMatchObject({ ok: true, input: { mode: 'interview' } });
    expect(parseJudgeRequestBody({ ...base(), mode: 'speedrun' })).toMatchObject({ ok: false });
    expect(parseJudgeRequestBody({ ...base(), mode: 'rogue' })).toMatchObject({ ok: false });
  });
  it('requisito da F1 com o texto de antes da AD-159 chega ao juiz com o texto atual (AD-162)', () => {
    const body = base();
    body.requirements.nonFunctional = ['Redirect with p99 ≤ 80 ms'];
    expect(parseJudgeRequestBody(body)).toMatchObject({
      ok: true,
      input: { requirements: { functional: ['Encurtar URL'], nonFunctional: [expect.stringContaining('120 ms with a Mobile App')] } },
    });
  });
});
