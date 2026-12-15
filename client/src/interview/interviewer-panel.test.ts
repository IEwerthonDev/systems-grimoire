import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildInterviewQuestions, MISSION_FIXTURES, type ArchitectureGraph } from '@sdq/shared';
import type { VaultClient, VaultState } from '../mentor/byok/vault-client';
import { gradeAnswer, gradeWithOwnModel, mountInterviewerPanel } from './interviewer-panel';
import { startDictation, speechSupported } from './speech';

const great = MISSION_FIXTURES['url-shortener/great']!;
const flush = () => new Promise((r) => setTimeout(r, 0));
const q = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const offline = vi.fn(async () => {
  throw new Error('offline');
});

describe('entrevistador ao vivo (AD-176)', () => {
  let host: HTMLElement;
  let graph: ArchitectureGraph;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    (window as unknown as { __GAME_STATE__: Record<string, unknown> }).__GAME_STATE__ = {};
    graph = great;
  });
  afterEach(() => {
    host.remove();
    vi.useRealTimers();
  });

  it('começar faz a pergunta mais urgente; sem servidor, a resposta é avaliada pelas regras e vira nota de comunicação', async () => {
    const panel = mountInterviewerPanel(host, { problemId: 'url-shortener', getGraph: () => graph, fetchImpl: offline });
    q(panel.root, 'live-interview-start')!.click();
    expect(q(panel.root, 'live-interview-question')!.dataset.questionId).toBe('cache:cache');
    const area = q(panel.root, 'live-interview-answer') as HTMLTextAreaElement;
    area.value = 'Se o cache cair, todas as leituras vão pro banco, que fica sobrecarregado, e a latência p99 sobe de 20 ms para segundos, porque cada miss vira consulta.';
    area.dispatchEvent(new Event('input'));
    q(panel.root, 'live-interview-send')!.click();
    await flush();
    await flush();
    expect(q(panel.root, 'live-interview-feedback')!.dataset.mode).toBe('rules');
    const state = window.__GAME_STATE__.liveInterview!;
    expect(state.asked).toEqual([{ id: 'cache:cache', topic: 'cache', score: expect.any(Number), mode: 'rules' }]);
    expect(state.asked[0]!.score!).toBeGreaterThanOrEqual(80);
    expect(panel.tally().score).toBe(state.asked[0]!.score);
    expect(q(panel.root, 'live-interview-summary')!.textContent).toMatch(/Comunicação: \d+\/100/);
    panel.destroy();
  });

  it('pergunta no momento certo: depois de pôr uma fila, e não quando nada de novo aparece', async () => {
    vi.useFakeTimers();
    graph = MISSION_FIXTURES['rate-limiter/ok']!;
    const onQuestion = vi.fn();
    const panel = mountInterviewerPanel(host, { problemId: 'rate-limiter', getGraph: () => graph, fetchImpl: offline, onQuestion, settleMs: 100 });
    panel.start();
    q(panel.root, 'live-interview-skip')!.click();
    await vi.runAllTimersAsync();
    expect(q(panel.root, 'live-interview-question')).toBeNull();
    panel.graphChanged({ ...graph });
    await vi.advanceTimersByTimeAsync(150);
    expect(q(panel.root, 'live-interview-question')).toBeNull();
    graph = MISSION_FIXTURES['rate-limiter/great']!;
    panel.graphChanged(graph);
    await vi.advanceTimersByTimeAsync(150);
    expect(q(panel.root, 'live-interview-question')!.dataset.questionId).toBe('queue:queue');
    expect(onQuestion).toHaveBeenCalledTimes(2);
    panel.destroy();
  });

  it('pergunta cujo assunto saiu do desenho é descartada sem contar', async () => {
    vi.useFakeTimers();
    const panel = mountInterviewerPanel(host, { problemId: 'url-shortener', getGraph: () => graph, fetchImpl: offline, settleMs: 10 });
    panel.start();
    graph = { ...great, nodes: great.nodes.filter((n) => n.id !== 'cache'), edges: great.edges.filter((e) => e.from !== 'cache' && e.to !== 'cache') };
    panel.graphChanged(graph);
    await vi.advanceTimersByTimeAsync(20);
    expect(q(panel.root, 'live-interview-notice')!.textContent).toMatch(/não vale mais/);
    expect(window.__GAME_STATE__.liveInterview!.asked).toEqual([]);
    panel.destroy();
  });

  it('com servidor, usa a nota dele (IA) e mostra a pergunta seguinte', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ kind: 'interview', mode: 'ai', questionId: 'cache:cache', score: 77, hit: ['latency'], missed: [], feedback: ['Bom.'], followUp: 'E o TTL?' })));
    const r = await gradeAnswer({ problemId: 'url-shortener', graph: great, question: buildInterviewQuestions('url-shortener', great)[0]!, answer: 'algo' }, fetchImpl);
    expect(r).toMatchObject({ mode: 'ai', score: 77, followUp: 'E o TTL?' });
    const bad = vi.fn(async () => new Response('<html>', { status: 404 }));
    const local = await gradeAnswer({ problemId: 'url-shortener', graph: great, question: buildInterviewQuestions('url-shortener', great)[0]!, answer: 'algo' }, bad);
    expect(local.mode).toBe('rules');
  });

  it('sem reconhecimento de fala no navegador, não há botão de microfone e o aviso diz para responder por texto', () => {
    expect(speechSupported({})).toBe(false);
    const panel = mountInterviewerPanel(host, { problemId: 'url-shortener', getGraph: () => graph, fetchImpl: offline });
    panel.start();
    expect(q(panel.root, 'live-interview-mic')).toBeNull();
    expect(q(panel.root, 'live-interview-no-voice')).not.toBeNull();
    expect(window.__GAME_STATE__.liveInterview!.voice).toBe('unsupported');
    panel.destroy();
  });
});

describe('resposta falada (AD-177)', () => {
  it('junta os trechos finais e o provisório no idioma do jogador, e microfone negado vira "denied"', () => {
    let inst: { lang: string; onresult: (e: unknown) => void; onerror: (e: unknown) => void; onend: () => void } | null = null;
    class Fake {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult = null;
      onerror = null;
      onend = null;
      constructor() {
        inst = this as never;
      }
      start() {
        return undefined;
      }
      stop() {
        inst!.onend();
      }
    }
    const texts: string[] = [];
    const ends: string[] = [];
    const d = startDictation({ locale: 'en', ctor: Fake as never, onText: (t) => texts.push(t), onEnd: (r) => ends.push(r) });
    expect(inst!.lang).toBe('en-US');
    inst!.onresult({ resultIndex: 0, results: { length: 2, 0: { isFinal: true, 0: { transcript: 'the cache' } }, 1: { isFinal: false, 0: { transcript: 'goes down' } } } });
    expect(texts.at(-1)).toBe('the cache goes down');
    inst!.onerror({ error: 'not-allowed' });
    d!.stop();
    expect(ends).toEqual(['denied']);
    expect(startDictation({ locale: 'pt-BR', ctor: null, onText: () => undefined, onEnd: () => undefined })).toBeNull();
  });
});

describe('"Minha IA" no entrevistador (AD-183)', () => {
  const question = buildInterviewQuestions('url-shortener', great)[0]!;
  const answer = 'Se o cache cair, as leituras vão pro banco, que satura, e o p99 sobe de 20 ms para segundos porque cada miss vira consulta.';
  const input = { problemId: 'url-shortener', graph: great, question, answer };
  let host: HTMLElement;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    (window as unknown as { __GAME_STATE__: Record<string, unknown> }).__GAME_STATE__ = {};
  });
  afterEach(() => host.remove());

  it('o modelo do jogador recebe o mesmo prompt do servidor e só move a nota ±15; marca real some do retorno', async () => {
    const rules = await gradeWithOwnModel(input, async () => 'nada de json');
    expect(rules.mode).toBe('rules');
    const prompts: string[] = [];
    const fake = async (prompt: string) => {
      prompts.push(prompt);
      return '```json\n{ "score": 0, "feedback": "Faltou falar do Redis e do failover.", "followUp": "E se o Redis cair no pico?" }\n```';
    };
    const r = await gradeWithOwnModel(input, fake);
    expect(prompts[0]).toContain('<PLAYER_DATA>');
    expect(prompts[0]).toContain(answer);
    expect(prompts[0]).toMatch(/within 15 points/);
    expect(r).toMatchObject({ mode: 'ai', source: 'own', score: Math.max(0, rules.score - 15) });
    expect(r.feedback.join(' ')).not.toMatch(/redis/i);
    expect(r.followUp).not.toMatch(/redis/i);
    const high = await gradeWithOwnModel(input, async () => '{"score": 100, "feedback": "Ótimo."}');
    expect(high.score).toBe(Math.min(100, rules.score + 15));
  });

  it('erro, demora ou resposta vazia do jogador: vale a nota por regras e o modelo nem é chamado sem resposta', async () => {
    const ask = vi.fn(async () => {
      throw new Error('timeout');
    });
    const r = await gradeWithOwnModel(input, ask);
    expect(r.mode).toBe('rules');
    expect(r.source).toBeUndefined();
    const silent = vi.fn(async () => '{"score": 99}');
    expect((await gradeWithOwnModel({ ...input, answer: '' }, silent)).score).toBe(0);
    expect(silent).not.toHaveBeenCalled();
  });

  it('com o cofre do Mentor destravado, o painel avalia pela IA do jogador e não chama o servidor', async () => {
    const fetchImpl = vi.fn(offline);
    const ask = vi.fn(async () => '{"score": 100, "feedback": "Boa justificativa.", "followUp": "E o TTL?"}');
    const panel = mountInterviewerPanel(host, { problemId: 'url-shortener', getGraph: () => great, fetchImpl, ownModel: () => ({ ask, model: 'meu-modelo' }) });
    expect(q(panel.root, 'live-interview-own-status')!.dataset.active).toBe('true');
    expect(q(panel.root, 'live-interview-own-status')!.textContent).toContain('meu-modelo');
    panel.start();
    const area = q(panel.root, 'live-interview-answer') as HTMLTextAreaElement;
    area.value = answer;
    area.dispatchEvent(new Event('input'));
    q(panel.root, 'live-interview-send')!.click();
    await flush();
    await flush();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(q(panel.root, 'live-interview-mode')!.textContent).toMatch(/sua IA/);
    expect(q(panel.root, 'live-interview-followup')!.textContent).toContain('E o TTL?');
    const state = window.__GAME_STATE__.liveInterview!;
    expect(state.ownModel).toBe(true);
    expect(state.asked[0]).toMatchObject({ mode: 'ai', source: 'own' });
    panel.destroy();
  });

  it('na Entrevista (sem Mentor), o cofre próprio só monta ao abrir "Usar a minha IA" e vale quando destravado', async () => {
    let state: VaultState = { active: false, locked: true, provider: null, model: null };
    const listeners: Array<(s: VaultState) => void> = [];
    const ask = vi.fn(async () => '{"score": 50, "feedback": "Ok."}');
    const mountVaultFn = vi.fn((_host: HTMLElement): VaultClient => ({
      frame: document.createElement('iframe'),
      state: () => state,
      onState: (l) => void listeners.push(l),
      setLocale: () => undefined,
      ask,
      destroy: () => undefined,
    }));
    const fetchImpl = vi.fn(offline);
    const panel = mountInterviewerPanel(host, { problemId: 'url-shortener', getGraph: () => great, fetchImpl, mountVaultFn });
    expect(mountVaultFn).not.toHaveBeenCalled();
    const own = q(panel.root, 'live-interview-own') as HTMLDetailsElement;
    own.open = true;
    own.dispatchEvent(new Event('toggle'));
    expect(mountVaultFn).toHaveBeenCalledTimes(1);
    expect(q(panel.root, 'live-interview-own-status')!.textContent).toMatch(/Destrave/);
    state = { active: true, locked: false, provider: 'openai', model: 'm1' };
    listeners.forEach((l) => l(state));
    expect(q(panel.root, 'live-interview-own-status')!.dataset.active).toBe('true');
    panel.start();
    const area = q(panel.root, 'live-interview-answer') as HTMLTextAreaElement;
    area.value = answer;
    area.dispatchEvent(new Event('input'));
    q(panel.root, 'live-interview-send')!.click();
    await flush();
    await flush();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(fetchImpl).not.toHaveBeenCalled();
    panel.start();
    own.dispatchEvent(new Event('toggle'));
    expect(mountVaultFn).toHaveBeenCalledTimes(1);
    panel.destroy();
  });
});
