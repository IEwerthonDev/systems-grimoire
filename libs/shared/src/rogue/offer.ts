import type { ArchitectureFinding, ArchitectureGraph } from '../schema/architecture-graph';
import { LAB_ONLY_RUNES } from '../missions/rune-unlocks';
import type { ComponentType } from '../schema/component-types';
import { analyzeTopology } from '../simulation/analyze-topology';
import { COMPONENT_PROFILES } from '../simulation/component-profiles';
import { evaluateSimulation, type SimulationEvaluation } from '../simulation/evaluate-simulation';
import { roleOf } from '../simulation/traffic-flow';
import { CURSES, RARITY_RANK, UNIVERSAL_CURSES, getCurse, type CurseDef, type CurseFamily, type CurseId, type Rarity, type Tier } from './curses';
import type { ActiveCurse } from './effects';
import { buildPrereqContext, matches, nodesMatching, type PrereqContext } from './prereq';
import { RELICS, getRelic, type RelicId } from './relics';
import { isCrossroadsRound, roundRps, type Ruleset } from './rules';
import { stream, weightedPick, weightedSampleWithoutReplacement } from './rng';
import { hottestNode, runWave, waveGraph, type OwnedRelic, type WaveHooks, type WaveResult } from './wave';

export type Reward =
  | { kind: 'treasure'; usd: number }
  | { kind: 'rune'; type: ComponentType }
  | { kind: 'relic'; relicId: RelicId }
  | { kind: 'restore'; amount: number };

export interface WavePreview {
  outcome: 'clean' | 'wounded';
  damage: number;
  availabilityMin: number;
  p99Max: number;
  hottest: { nodeId: string; label: string; pct: number } | null;
}

export interface OfferCard {
  curseId: CurseId;
  tier: Tier;
  targetNodeId: string | null;
  targetLabel: string | null;
  reward: Reward;
  /** Danger × tier. */
  danger: number;
  preview: WavePreview & { marginalDamage: number };
}

export interface Offer {
  round: number;
  rerolls: number;
  cards: OfferCard[];
  /** Next wave with the active curses only, on the sealed drawing. */
  basePreview: WavePreview;
}

export interface HandRecord {
  ids: CurseId[];
  chosen: CurseId | null;
}

/** What the generator reads from the run. */
export interface OfferState {
  seed: number;
  round: number;
  curses: readonly ActiveCurse[];
  relics: readonly OwnedRelic[];
  bonusCapUsd: number;
  integrity: { value: number; max: number };
  unlocked: readonly ComponentType[];
  offerHistory: readonly HandRecord[];
  /** Cost / ceiling of the wave that just ended. */
  lastPurseUse: number;
  /** Sexta sem deploy: no card with danger × tier ≥ 4. */
  frozen: boolean;
  rerolls: number;
}

export interface OfferOptions {
  preview?: boolean;
  /** Boon hooks for the previews of the next wave. */
  hooks?: WaveHooks;
}

export interface Candidate {
  def: CurseDef;
  tier: Tier;
  weight: number;
  targets: string[];
}

const RARITY_W: Record<Rarity, readonly [number, number, number]> = {
  common: [100, 90, 70],
  magic: [50, 70, 80],
  rare: [10, 30, 50],
  unique: [0, 0, 15],
};

const FINDING_FAMILIES: Partial<Record<ArchitectureFinding['code'], CurseFamily[]>> = {
  SPOF: ['compute', 'data'],
  SINGLE_PRIMARY: ['compute', 'data'],
  MISSING_CACHE: ['data'],
  CACHE_OFF_PATH: ['cache_edge'],
  QUEUE_BACKLOG: ['messaging'],
  MISSING_MQ: ['messaging'],
  NO_LB: ['network'],
  HOT_PARTITION: ['data'],
  OVERPROVISION: ['business'],
};

/** Every component type a Runa may unlock, in a stable order (observability sinks are left out). */
/** Ruleset `v3` (AD-083): Laboratório-only runes (AD-165) are never a reward, so the run draws the same cards. */
export const RUNE_TYPES: readonly ComponentType[] = (Object.keys(COMPONENT_PROFILES) as ComponentType[]).filter((t) => COMPONENT_PROFILES[t].role !== 'sink' && !LAB_ONLY_RUNES.includes(t));

function band(round: number): 0 | 1 | 2 {
  return round <= 3 ? 0 : round <= 6 ? 1 : 2;
}

function lastCrossroads(rules: Ruleset): number {
  for (let r = rules.rounds - 1; r > 0; r--) if (isCrossroadsRound(r, rules)) return r;
  return 0;
}

export interface Assessment {
  g0: ArchitectureGraph;
  ctx: PrereqContext;
  base: SimulationEvaluation;
  findings: ArchitectureFinding[];
  /** Node under most load at the round's load: where the hand pokes. */
  bottleneckId: string | null;
}

/**
 * Findings as the ruleset `v3` saw them (AD-083, AD-141): a queue that only backs up behind a slow consumer still
 * counts as BOTTLENECK here, so hands and blessings of existing runs stay the same.
 */
export function legacyFindings(g0: ArchitectureGraph, base: SimulationEvaluation): ArchitectureFinding[] {
  const backingUp = base.backingUp ?? [];
  if (backingUp.length === 0) return analyzeTopology(g0, base);
  const nodes = { ...base.nodes };
  for (const id of backingUp) nodes[id] = 'hot';
  return analyzeTopology(g0, { ...base, nodes, backingUp: [] });
}

/** The sealed drawing at the load of the round that ended: what the hand "talks to". */
export function assess(graph: ArchitectureGraph, state: OfferState, rules: Ruleset): Assessment {
  const g0 = waveGraph(graph, roundRps(state.round, rules), rules.slo, rules);
  const base = evaluateSimulation(g0, null);
  return {
    g0,
    ctx: buildPrereqContext(g0, { round: state.round, purseUse: state.lastPurseUse, unlocked: state.unlocked, readRatio: rules.load.readRatio }),
    base,
    findings: legacyFindings(g0, base),
    bottleneckId: hottestNode(g0, base).id,
  };
}

function immune(def: CurseDef, relics: readonly OwnedRelic[]): boolean {
  return relics.some((r) => getRelic(r.relicId)?.immuneTo?.includes(def.id));
}

function nextTier(def: CurseDef, curses: readonly ActiveCurse[]): number {
  const active = curses.find((c) => c.curseId === def.id);
  return active ? active.tier + 1 : 1;
}

/** Curses the drawing and the run allow, with their integer weights (design §5.2–5.3). */
export function eligibleCurses(state: OfferState, a: Assessment, rules: Ruleset): Candidate[] {
  const recent = state.offerHistory.slice(-2);
  const hotNodes = new Set<string>([...(a.bottleneckId ? [a.bottleneckId] : []), ...a.findings.filter((f) => f.code === 'SPOF' || f.code === 'BOTTLENECK').flatMap((f) => f.nodeIds)]);
  const families = new Set<CurseFamily>();
  for (const f of a.findings) {
    if (f.code === 'BOTTLENECK') {
      const node = a.g0.nodes.find((n) => f.nodeIds.includes(n.id));
      if (node && roleOf(node) === 'store') families.add('data');
      continue;
    }
    for (const fam of FINDING_FAMILIES[f.code] ?? []) families.add(fam);
  }
  const out: Candidate[] = [];
  for (const def of CURSES) {
    const tier = nextTier(def, state.curses);
    if (def.minRound > state.round || tier > def.maxTier) continue;
    if (!matches(def.prereq.anchor, a.ctx) || (def.prereq.when && !matches(def.prereq.when, a.ctx))) continue;
    if (def.prereq.gap && !matches(def.prereq.gap, a.ctx)) continue;
    if (immune(def, state.relics)) continue;
    if (state.frozen && def.danger * tier >= 4) continue;
    const sel = def.prereq.targetSel;
    const targets = sel ? nodesMatching(sel, a.ctx, sel.path).map((n) => n.id) : [];
    if (sel && targets.length === 0) continue;
    let w = RARITY_W[def.rarity][band(state.round)]!;
    if (def.rarity === 'unique' && state.round === lastCrossroads(rules)) w *= 2;
    if (targets.some((t) => hotNodes.has(t))) w *= 1.5;
    if (families.has(def.family)) w *= 1.25;
    if (recent.some((h) => h.ids.includes(def.id) && h.chosen !== def.id)) w *= 0.25;
    if (tier > 1) w *= 0.6;
    out.push({ def, tier: tier as Tier, weight: Math.round(w), targets });
  }
  return out;
}

function handOk(hand: Candidate[], level: number): boolean {
  const dangers = hand.map((c) => c.def.danger * c.tier);
  const families = level < 3 ? new Set(hand.map((c) => c.def.family)).size === hand.length : true;
  const lesser = level < 2 ? dangers.some((d) => d <= 2) : true;
  const catastrophes = level < 1 ? dangers.filter((d) => d >= 4).length <= 1 : true;
  return families && lesser && catastrophes;
}

function drawHand(candidates: Candidate[], state: OfferState): Candidate[] {
  const rng = stream(state.seed, 'offer', state.round, state.rerolls);
  const pool = candidates.filter((c) => c.weight > 0);
  const size = Math.min(3, pool.length);
  let hand: Candidate[] = [];
  for (let level = 0; level <= 3; level++) {
    for (let attempt = 0; attempt < 20; attempt++) {
      hand = weightedSampleWithoutReplacement(pool, pool.map((c) => c.weight), size, rng);
      if (handOk(hand, level)) return hand;
    }
  }
  return hand;
}

function fillWithUniversals(hand: Candidate[], state: OfferState): Candidate[] {
  const out = [...hand];
  for (const id of UNIVERSAL_CURSES) {
    if (out.length >= 3) break;
    const def = getCurse(id)!;
    const tier = nextTier(def, state.curses);
    if (out.some((c) => c.def.id === id) || tier > def.maxTier) continue;
    out.push({ def, tier: tier as Tier, weight: 1, targets: [] });
  }
  return out;
}

function pickTarget(c: Candidate, state: OfferState, base: SimulationEvaluation): string | null {
  if (c.targets.length === 0) return null;
  const bound = state.curses.find((a) => a.curseId === c.def.id)?.targetNodeId;
  if (bound && c.targets.includes(bound)) return bound;
  const weights = c.targets.map((id) => 1 + Math.round((base.runtime[id]?.utilization ?? 0) * 100));
  return c.targets[weightedPick(c.targets, weights, stream(state.seed, 'target', state.round, c.def.id))] ?? null;
}

function relevantRunes(a: Assessment, lastWave: { p99BreachS: number } | null): Set<ComponentType> {
  const out = new Set<ComponentType>();
  for (const f of a.findings) {
    if (f.code === 'MISSING_CACHE') out.add('cache_redis');
    if (f.code === 'MISSING_MQ' || f.code === 'QUEUE_BACKLOG') {
      out.add('message_queue');
      out.add('worker');
    }
    if (f.code === 'BOTTLENECK' && a.g0.nodes.some((n) => f.nodeIds.includes(n.id) && n.type === 'sql_db')) {
      out.add('cache_redis');
      out.add('nosql_db');
    }
  }
  if (lastWave && lastWave.p99BreachS > 0) out.add('cdn');
  return out;
}

/** Types a Runa would unlock that solve a current finding, in catalogue order. */
export function lockedTypesForFindings(a: Assessment, unlocked: readonly ComponentType[], lastWave: { p99BreachS: number } | null = null): ComponentType[] {
  const relevant = relevantRunes(a, lastWave);
  return RUNE_TYPES.filter((t) => relevant.has(t) && !unlocked.includes(t));
}

function sameReward(a: Reward, b: Reward): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function rollReward(c: Candidate, index: number, state: OfferState, a: Assessment, taken: Reward[]): Reward {
  const danger = c.def.danger * c.tier;
  const budget = 1 + danger;
  const rng = stream(state.seed, 'reward', state.round, index);
  const locked = RUNE_TYPES.filter((t) => !state.unlocked.includes(t));
  const relevant = lockedTypesForFindings(a, state.unlocked);
  const owned = new Set(state.relics.map((r) => r.relicId));
  const relics = RELICS.filter((r) => !owned.has(r.id) && RARITY_RANK[r.rarity] <= RARITY_RANK[c.def.rarity]);
  const merchant = owned.has('merchant_purse') ? 1.1 : 1;
  const missing = state.integrity.max - state.integrity.value;
  const options: { weight: number; make: () => Reward[] }[] = [
    { weight: 40, make: () => [{ kind: 'treasure', usd: Math.round(50 * Math.round((150 * budget * (10 + state.round)) / 500) * merchant) }] },
    ...(locked.length > 0 ? [{ weight: 30 + (relevant.length > 0 ? 30 : 0), make: () => (budget >= 4 && relevant.length > 0 ? relevant : locked).map((type): Reward => ({ kind: 'rune', type })) }] : []),
    ...(budget >= 3 && relics.length > 0 ? [{ weight: 20 + 5 * budget, make: () => relics.map((r): Reward => ({ kind: 'relic', relicId: r.id })) }] : []),
    ...(missing > 0 ? [{ weight: Math.min(30, missing), make: () => [{ kind: 'restore', amount: Math.min(40, 10 * budget, missing) } as Reward] }] : []),
  ];
  let pool = options.map((o) => ({ weight: o.weight, rewards: o.make().filter((r) => !taken.some((t) => sameReward(t, r))) })).filter((o) => o.rewards.length > 0);
  if (pool.length === 0) pool = [{ weight: 1, rewards: [{ kind: 'treasure', usd: 50 * (index + 1) }] }];
  const kind = pool[weightedPick(pool, pool.map((o) => o.weight), rng)]!;
  return kind.rewards[Math.floor(rng() * kind.rewards.length)]!;
}

export function toPreview(w: WaveResult, g: ArchitectureGraph): WavePreview {
  const node = w.peakNodeId ? g.nodes.find((n) => n.id === w.peakNodeId) : undefined;
  return {
    outcome: w.outcome,
    damage: w.damage.total,
    availabilityMin: w.availabilityMin,
    p99Max: w.p99Max,
    hottest: node ? { nodeId: node.id, label: node.label || node.type, pct: w.peakPct } : null,
  };
}

/** Next wave on the sealed drawing with the active curses (and optionally one more). */
export function previewNextWave(graph: ArchitectureGraph, state: OfferState, rules: Ruleset, extra: ActiveCurse | null, hooks?: WaveHooks): WaveResult {
  const curses = extra ? [...state.curses.filter((c) => c.curseId !== extra.curseId), extra] : state.curses;
  return runWave(graph, { seed: state.seed, round: state.round + 1, curses, relics: state.relics, bonusCapUsd: state.bonusCapUsd }, rules, { hooks });
}

/** The Encruzilhada: three curses born from the sealed drawing, each with a reward and its forecast (design §5). */
export function generateOffer(graph: ArchitectureGraph, state: OfferState, rules: Ruleset, opts: OfferOptions = {}): Offer {
  const a = assess(graph, state, rules);
  const candidates = eligibleCurses(state, a, rules);
  const hand = fillWithUniversals(drawHand(candidates, state), state);
  const withPreview = opts.preview !== false;
  const baseWave = withPreview ? previewNextWave(graph, state, rules, null, opts.hooks) : null;
  const basePreview: WavePreview = baseWave ? toPreview(baseWave, a.g0) : { outcome: 'clean', damage: 0, availabilityMin: 100, p99Max: 0, hottest: null };
  const taken: Reward[] = [];
  const cards = hand.map((c, index): OfferCard => {
    const targetNodeId = pickTarget(c, state, a.base);
    const reward = rollReward(c, index, state, a, taken);
    taken.push(reward);
    const target = targetNodeId ? a.g0.nodes.find((n) => n.id === targetNodeId) : undefined;
    const wave = withPreview ? previewNextWave(graph, state, rules, { curseId: c.def.id, tier: c.tier, targetNodeId, since: state.round }, opts.hooks) : null;
    const preview = wave ? toPreview(wave, a.g0) : basePreview;
    return {
      curseId: c.def.id,
      tier: c.tier,
      targetNodeId,
      targetLabel: target ? target.label || target.type : null,
      reward,
      danger: c.def.danger * c.tier,
      preview: { ...preview, marginalDamage: preview.damage - basePreview.damage },
    };
  });
  return { round: state.round, rerolls: state.rerolls, cards, basePreview };
}
