import { describe, expect, it } from 'vitest';
import { getComponentsByCategory } from '../catalog/component-catalog';
import { MISSION_FIXTURES, MISSIONS } from './fichas';
import { LAB_ONLY_RUNES, MISSION_RUNES, missionNumber, newRunesOf, runeAvailableIn, runeShownIn, runeUnlockMission, unlockedRunes } from './rune-unlocks';
import { SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';
import { RUNE_TYPES } from '../rogue/offer';

const allTypes = [...getComponentsByCategory(2).values()].flat().map((m) => m.type);

describe('runas por missão (AD-116)', () => {
  it('cada runa do catálogo abre em exatamente uma missão, ou só no Laboratório', () => {
    const assigned = Object.values(MISSION_RUNES).flat();
    expect(new Set(assigned).size).toBe(assigned.length);
    expect([...assigned, ...LAB_ONLY_RUNES].sort()).toEqual([...allTypes].sort());
  });

  it('AD-165: o Game Server só aparece e só vale no Laboratório, nunca numa missão nem no Ultimato', () => {
    expect(runeAvailableIn('game_server', SANDBOX_PROBLEM_ID)).toBe(true);
    for (const m of MISSIONS) {
      expect(runeAvailableIn('game_server', m.id)).toBe(false);
      expect(unlockedRunes(m.id, () => true)!.has('game_server')).toBe(false);
    }
    expect(runeUnlockMission('game_server')).toBeNull();
    expect(runeShownIn('game_server', { sandbox: true })).toBe(true);
    expect(runeShownIn('game_server', { sandbox: false })).toBe(false);
    expect(runeShownIn('load_balancer', { sandbox: false })).toBe(true);
    expect(RUNE_TYPES).not.toContain('game_server');
  });

  it('a ordem das runas segue a trilha das missões', () => {
    expect(Object.keys(MISSION_RUNES)).toEqual(MISSIONS.map((m) => m.id));
  });

  it.each(MISSIONS.map((m) => [m.tier, m] as const))('%s: os desenhos de referência e as dicas só usam runas abertas na missão', (_tier, mission) => {
    const open = unlockedRunes(mission.id)!;
    for (const ref of mission.references) {
      for (const node of MISSION_FIXTURES[ref.graphFixture]!.nodes) expect(open.has(node.type), `${ref.graphFixture}: ${node.type}`).toBe(true);
    }
    for (const step of mission.steps) {
      for (const hint of step.hints) if (hint.focus?.type) expect(open.has(hint.focus.type), `${step.id}: ${hint.focus.type}`).toBe(true);
    }
  });

  it('missão selada mantém as runas dela abertas nas missões anteriores', () => {
    expect(unlockedRunes('url-shortener')!.has('websocket_gateway')).toBe(false);
    expect(unlockedRunes('url-shortener', (id) => id === 'chat-system')!.has('websocket_gateway')).toBe(true);
    expect(unlockedRunes('chat-system')!.has('rate_limiter')).toBe(true);
    expect(unlockedRunes('chat-system')!.has('microservice')).toBe(false);
  });

  it('fora da trilha não há trava', () => {
    expect(unlockedRunes('sandbox')).toBeNull();
    expect(missionNumber('sandbox')).toBe(0);
  });

  it('diz onde cada runa abre e o que cada missão traz de novo', () => {
    expect(runeUnlockMission('pub_sub')).toBe('chat-system');
    expect(missionNumber('chat-system')).toBe(3);
    expect(newRunesOf('url-shortener')).toEqual([]);
    expect(newRunesOf('delivery-app')).toEqual(['serverless', 'outbox_relay', 'monitoring', 'logging']);
  });
});
