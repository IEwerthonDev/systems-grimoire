import { describe, expect, it, beforeEach } from 'vitest';
import type { ArchitectureGraph, DesignSessionRecord } from '@sdq/shared';
import { PHASE_ORDER } from './phase-machine';
import {
  advancePhase,
  createSession,
  getElapsedMs,
  getGraph,
  getSession,
  hydrateFromDesignSession,
  hydrateFromDraft,
  reopenMode,
  markSubmitted,
  resetSessionStore,
  setGraph,
} from './session-store';

const sampleGraph: ArchitectureGraph = {
  nodes: [
    {
      id: 'app-1',
      type: 'app_server',
      label: 'App',
      position: { x: 1, y: 0, z: 2 },
    },
  ],
  edges: [],
};

describe('session store', () => {
  beforeEach(() => {
    resetSessionStore();
  });

  it('gives each attempt a unique id, even across page reloads', () => {
    const first = createSession('url-shortener', 'study').id;
    const second = createSession('url-shortener', 'study').id;
    resetSessionStore();
    const afterReload = createSession('url-shortener', 'study').id;

    expect(new Set([first, second, afterReload]).size).toBe(3);
    expect(first).not.toMatch(/^session-\d+$/);
  });

  it('createSession(problemId, mode) starts at briefing with empty graph', () => {
    const session = createSession('url-shortener', 'study');

    expect(session.problemId).toBe('url-shortener');
    expect(session.mode).toBe('study');
    expect(session.phase).toBe('briefing');
    expect(session.graph).toEqual({ nodes: [], edges: [] });
    expect(session.requirements).toEqual({ functional: [], nonFunctional: [] });
    expect(session.id.length).toBeGreaterThan(0);
    expect(session.startedAt).toBeGreaterThan(0);
  });

  it('advancePhase walks briefing → estimate → requirements → canvas → result', () => {
    createSession('url-shortener', 'study');
    expect(advancePhase().phase).toBe('estimate');

    expect(advancePhase().phase).toBe('requirements');
    expect(advancePhase().phase).toBe('canvas');
    expect(advancePhase().phase).toBe('result');
  });

  it('advancePhase throws when already at result', () => {
    createSession('url-shortener', 'study');
    for (let i = 0; i < PHASE_ORDER.length - 1; i += 1) {
      advancePhase();
    }
    expect(getSession()?.phase).toBe('result');
    expect(() => advancePhase()).toThrow(/cannot advance/i);
  });

  it('setGraph and getGraph round-trip a serializable ArchitectureGraph', () => {
    createSession('url-shortener', 'study');
    setGraph(sampleGraph);

    const graph = getGraph();
    expect(graph.nodes).toHaveLength(1);
    expect(graph.nodes[0]?.type).toBe('app_server');

    const serialized = JSON.parse(JSON.stringify(graph));
    expect(serialized.nodes[0].position).toEqual({ x: 1, y: 0, z: 2 });
  });

  it('setGraph updates the active session graph without replacing session identity', () => {
    const session = createSession('url-shortener', 'interview');
    setGraph(sampleGraph);

    expect(getSession()?.id).toBe(session.id);
    expect(getSession()?.graph.nodes).toHaveLength(1);
  });

  it('exposes session state via window.__GAME_STATE__', () => {
    createSession('url-shortener', 'interview');
    setGraph(sampleGraph);
    advancePhase();
    advancePhase();

    expect(window.__GAME_STATE__).toMatchObject({
      problemId: 'url-shortener',
      mode: 'interview',
      phase: 'requirements',
      graph: { nodes: [{ id: 'app-1', type: 'app_server' }], edges: [] },
    });

    const serialized = JSON.stringify(window.__GAME_STATE__);
    expect(serialized).toContain('url-shortener');
    expect(serialized).toContain('app_server');
  });

  it('tracks elapsedMs for interview mode and null for study', () => {
    let now = 1000;
    const clock = () => now;

    createSession('url-shortener', 'interview', {}, clock);
    now = 61000;
    markSubmitted(clock);

    const session = getSession();
    expect(session).not.toBeNull();
    if (session) {
      expect(getElapsedMs(session, clock)).toBe(60000);
    }
    expect(window.__GAME_STATE__.elapsedMs).toBe(60000);

    resetSessionStore();
    createSession('url-shortener', 'study', {}, clock);
    expect(window.__GAME_STATE__.elapsedMs).toBeNull();
  });

  it('hydrateFromDesignSession restores id, graph, requirements and canvas phase (PP-08)', () => {
    const record: DesignSessionRecord = {
      id: 'persisted-42',
      problemId: 'url-shortener',
      playerNickname: 'alice',
      status: 'in_progress',
      graph: sampleGraph,
      requirements: { functional: ['A'], nonFunctional: ['B'] },
      mode: 'study',
      createdAt: '2026-07-27T10:00:00.000Z',
      updatedAt: '2026-07-27T12:00:00.000Z',
    };

    const session = hydrateFromDesignSession(record);

    expect(session.id).toBe('persisted-42');
    expect(session.phase).toBe('canvas');
    expect(getGraph()).toEqual(sampleGraph);
    expect(window.__GAME_STATE__.graph).toEqual(sampleGraph);
    expect(window.__GAME_STATE__.requirements).toEqual({
      functional: ['A'],
      nonFunctional: ['B'],
    });
  });

  it('hydrateFromDesignSession restores prior judgeResult when present', () => {
    const judgeResult = {
      verdict: 'PASS' as const,
      score: 88,
      summary: 'Solid design.',
      nextStep: 'Add monitoring.',
      strengths: [],
      criticalIssues: [],
      improvements: [],
      requirementCoverage: [],
      judgeDebate: {
        rigorous: 'ok',
        pragmatic: 'ok',
        consensus: 'PASS',
      },
      scaleNarrative: 'Handles target load with cache.',
    };
    const record: DesignSessionRecord = {
      id: 'persisted-judged',
      problemId: 'url-shortener',
      playerNickname: 'alice',
      status: 'approved',
      graph: sampleGraph,
      requirements: { functional: [], nonFunctional: [] },
      mode: 'study',
      judgeResult,
      createdAt: '2026-07-27T10:00:00.000Z',
      updatedAt: '2026-07-27T12:00:00.000Z',
    };
    const session = hydrateFromDesignSession(record);
    expect(session.judgeResult).toEqual(judgeResult);
    expect(window.__GAME_STATE__.judgeResult).toEqual(judgeResult);
  });

  it('a saved interview reopens as practice: its clock is over (AD-066)', () => {
    expect(reopenMode('interview')).toBe('study');
    expect(reopenMode('sandbox')).toBe('sandbox');
    expect(reopenMode(undefined)).toBe('study');
    const session = hydrateFromDesignSession({
      id: 'old-run',
      problemId: 'url-shortener',
      playerNickname: 'alice',
      status: 'approved',
      graph: sampleGraph,
      mode: 'interview',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(session.mode).toBe('study');
    expect(window.__GAME_STATE__.elapsedMs).toBeNull();
  });
  it('sessão e rascunho salvos com a meta antiga da F1 (p99 ≤ 80 ms) reabrem com a meta atual, 120 ms com Mobile App (AD-162)', () => {
    const old = { functional: ['Criar um link curto a partir de um endereço longo'], nonFunctional: ['Redirecionamento com p99 ≤ 80 ms', 'Meu texto'] };
    const expected = [`Redirecionamento com p99 ≤ 80 ms (120 ms com Mobile App: o trecho de rádio do celular custa 40 ms)`, 'Meu texto'];
    hydrateFromDesignSession({
      id: 'antes-ad-159',
      problemId: 'url-shortener',
      playerNickname: 'alice',
      status: 'in_progress',
      graph: sampleGraph,
      requirements: old,
      mode: 'study',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    expect(window.__GAME_STATE__.requirements.nonFunctional).toEqual(expected);
    resetSessionStore();
    hydrateFromDraft({ sessionId: 'rascunho', problemId: 'url-shortener', mode: 'study', phase: 'requirements', requirements: { functional: [], nonFunctional: ['Redirect with p99 ≤ 80 ms'] }, graph: sampleGraph, elapsedMs: 0 });
    expect(window.__GAME_STATE__.requirements.nonFunctional).toEqual([`Redirect with p99 ≤ 80 ms (120 ms with a Mobile App: the phone's radio leg costs 40 ms)`]);
    expect(old.nonFunctional[0]).toBe('Redirecionamento com p99 ≤ 80 ms');
  });
});

