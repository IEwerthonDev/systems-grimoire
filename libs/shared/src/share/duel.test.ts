import { describe, expect, it } from 'vitest';
import { MISSION_FIXTURES } from '../missions/fichas';
import { SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';
import { cleanDuelName, computeDuelScore, duelMetricWinners, duelWinner, parseDuelBody, parseDuelEntry, rankDuelEntries, type DuelEntry } from './duel';

const now = new Date('2026-12-14T12:00:00Z');
const score = (level: string, id = 'url-shortener') => computeDuelScore(id, MISSION_FIXTURES[`${id}/${level}`]!, now)!;

describe('duelo assíncrono (AD-178)', () => {
  it('o placar recalcula nota, selo, estrelas, custo, p99 e disponibilidade pelo motor', () => {
    const great = score('great');
    expect(great).toMatchObject({ score: 100, status: 'PASS', seal: true, stars: 3, starsTotal: 3 });
    expect(great.costUsd).toBeGreaterThan(0);
    expect(great.p99Ms).toBeGreaterThan(0);
    expect(great.availabilityPct).toBeGreaterThan(99);
  });

  it('o melhor desenho ganha; empate de tudo é empate', () => {
    expect(duelWinner(score('great'), score('bad'))).toBe('challenger');
    expect(duelWinner(score('bad'), score('great'))).toBe('rival');
    expect(duelWinner(score('ok'), score('ok'))).toBe('tie');
  });

  it('com a mesma nota, decide o selo, depois as estrelas, depois o custo e o p99', () => {
    const base = score('great');
    expect(duelWinner(base, { ...base, costUsd: base.costUsd + 1 })).toBe('challenger');
    expect(duelWinner({ ...base, p99Ms: 200 }, base)).toBe('rival');
    expect(duelWinner({ ...base, stars: 2, costUsd: 1 }, base)).toBe('rival');
    expect(duelMetricWinners(base, { ...base, costUsd: 1 })).toMatchObject({ costUsd: 'rival', score: 'tie' });
  });

  it('só missões têm duelo, e número vindo do cliente não entra', () => {
    const graph = MISSION_FIXTURES['url-shortener/bad']!;
    expect(parseDuelBody({ v: 1, problemId: SANDBOX_PROBLEM_ID, graph }).ok).toBe(false);
    const parsed = parseDuelBody({ v: 1, problemId: 'url-shortener', graph, name: '  Ana  ', score: 100, costUsd: 1 });
    expect(parsed).toMatchObject({ ok: true, name: 'Ana', lang: 'pt-BR' });
    expect(parsed).not.toHaveProperty('score');
    expect(parseDuelBody({ v: 1, problemId: 'url-shortener', graph: { nodes: [{ id: 'x', type: 'nope' }], edges: [] } }).ok).toBe(false);
  });

  it('apelido: até 24 caracteres, sem caractere de controle, vazio = anônimo', () => {
    expect(cleanDuelName(undefined)).toBe('');
    expect(cleanDuelName('a\u0000b')).toBe('a b');
    expect(cleanDuelName('x'.repeat(25))).toBeNull();
  });

  it('placar ordena as respostas pela mesma regra e confere o que vem do KV', () => {
    const entry = (name: string, s: ReturnType<typeof score>, at: string): DuelEntry => ({ ...s, name, at });
    const ranked = rankDuelEntries([entry('b', score('bad'), '2'), entry('g', score('great'), '3'), entry('g2', score('great'), '1')]);
    expect(ranked.map((e) => e.name)).toEqual(['g2', 'g', 'b']);
    expect(parseDuelEntry(ranked[0])).toEqual(ranked[0]);
    expect(parseDuelEntry({ ...ranked[0], score: 101 })).toBeNull();
  });
});
