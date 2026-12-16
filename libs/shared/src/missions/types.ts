import type { ComponentType } from '../schema/component-types';
import type { FanOutRule, FindingCode } from '../schema/architecture-graph';
import type { Locale, ProblemDefinition } from '../schema/problem';
import type { DisasterId } from '../resilience/mission-events';

export type MissionId = 'url-shortener' | 'rate-limiter' | 'chat-system' | 'news-feed' | 'delivery-app';
export type MissionTier = 'F1' | 'F2' | 'M1' | 'M2' | 'D1';

export type MissionText = Record<Locale, string>;
export type TypeSet = ComponentType | readonly ComponentType[];

export type { DisasterId, MissionEventId } from '../resilience/mission-events';

export type MetricKey =
  | 'capacityFactor'
  | 'p99'
  | 'p99Read'
  | 'p99Write'
  | 'availability'
  | 'errorRate'
  | 'monthlyCost'
  | 'utilization'
  | 'dropped'
  | 'queueLagSec'
  | 'cacheHitRate'
  /** Percent of the database writes repeated by a retry or a redelivery (AD-142); with `on`, the worst writer of those types. */
  | 'duplicateWritePct';

export type Cmp = 'lt' | 'lte' | 'gt' | 'gte' | 'eq';

export type FlowKind = 'read' | 'write';
/** 'read', 'write' or the id of one of the mission's named flows (`MissionWorkload.flows`). */
export type FlowRef = FlowKind | (string & {});

export type Predicate =
  | { kind: 'has'; type: TypeSet; min?: number }
  | { kind: 'edge'; from: TypeSet; to: TypeSet }
  | { kind: 'reach'; from: TypeSet; to: TypeSet; flow?: FlowRef }
  | { kind: 'via'; from: TypeSet; to: TypeSet; through: TypeSet; flow?: FlowRef }
  | { kind: 'config'; type: ComponentType; field: string; cmp: Cmp; value: string | number | boolean; all?: boolean }
  | { kind: 'replicas'; type: TypeSet; cmp: Cmp; value: number }
  | { kind: 'distinct'; type: ComponentType; min: number }
  | { kind: 'noFinding'; code: FindingCode; on?: TypeSet }
  | { kind: 'metric'; metric: MetricKey; cmp: Cmp; value: number; on?: TypeSet }
  | { kind: 'underDisaster'; event: DisasterId; target?: TypeSet; magnitude?: number; then: Predicate }
  | { kind: 'atLoad'; multiplier: number; then: Predicate }
  | { kind: 'all'; of: Predicate[] }
  | { kind: 'any'; of: Predicate[] }
  | { kind: 'not'; of: Predicate };

export type PredicateKind = Predicate['kind'];

export interface LiveReadout {
  /** Template filled from the evaluation; placeholders: {value} {node} {bottleneck} {maxRps} {missionRps}. */
  text: MissionText;
  metric?: MetricKey;
  on?: TypeSet;
}

export interface Hint {
  level: 1 | 2 | 3;
  text: MissionText;
  focus?: { type?: ComponentType; school?: string; nodeFrom?: 'bottleneck' | 'offender' };
}

export interface MissionStep {
  id: string;
  title: MissionText;
  howToKnow: MissionText;
  /** Tutorial (AD-189): one short line on what something on screen means, shown only in the guided tutorial. */
  teach?: MissionText;
  check: Predicate;
  live: LiveReadout;
  hints: [Hint, Hint, Hint];
  key?: boolean;
}

export interface MissionGauge {
  metric: MetricKey;
  cmp: Cmp;
  target: number;
  /** Target when the drawing has a Mobile App (AD-159: the radio leg no design removes). */
  mobileTarget?: number;
  on?: TypeSet;
}

export interface MissionObjective {
  text: MissionText;
  check: Predicate;
  gauges: MissionGauge[];
}

export interface MissionBonus {
  id: string;
  title: MissionText;
  check: Predicate;
}

export interface EstimateQuestion {
  id: string;
  prompt: MissionText;
  answer: number;
  unit: MissionText;
  steps: MissionText[];
  feedsWorkload?: 'totalRps' | 'peakMultiplier';
  /** What on the drawing this number sizes, so the canvas can say "you estimated 10 replicas; you have 4". */
  measure?: EstimateMeasure;
}

export type EstimateMeasure =
  | { kind: 'replicas'; type: TypeSet }
  | { kind: 'connections'; type: TypeSet }
  | { kind: 'memoryMb'; type: TypeSet };

/** How the drawing proves a suggested requirement: a step, a bonus, the objective or its own predicate. */
export type ClauseProof = { step: string } | { bonus: string } | { objective: true } | { check: Predicate };

/** A requirement chip that is out of this mission's scope: picking it promises work nobody asked for. */
export interface DecoyRequirement {
  type: 'functional' | 'nonFunctional';
  text: MissionText;
  why: MissionText;
}

/**
 * The requirements contract (F1): one proof per suggested requirement, in the order of
 * `problem.suggestedRequirements`, plus the out-of-scope chips mixed in with them.
 */
export interface MissionContract {
  functional: ClauseProof[];
  nonFunctional: ClauseProof[];
  decoys: DecoyRequirement[];
  /** Suggested chips whose text changed: a session saved with the old text gets the current one (AD-162). */
  renamed?: RenamedRequirement[];
}

export interface RenamedRequirement {
  type: 'functional' | 'nonFunctional';
  /** Index in `problem.suggestedRequirements[type]`. */
  index: number;
  was: MissionText;
}

export interface MissionWorkload {
  totalRps: number;
  /** Percent of reads, 0–100, like SimulationSettings.readRatio. */
  readRatio: number;
  /** Fraction of totalRps (0–1) that is excess traffic (robots); 429s on it stay out of the SLI. */
  excessShare?: number;
  /** Each message on the from → to connection becomes `factor` messages (fan-out on write). */
  fanOut?: FanOutRule | readonly FanOutRule[];
  /** Named shares of the load that enter through given types (D1: position × order). */
  flows?: MissionFlow[];
  /** Open connections at the WebSocket Gateways (concurrent users); scales with the load. */
  connections?: number;
}

export interface MissionFlow {
  id: string;
  share: number;
  readRatio: number;
  entry: TypeSet;
}

export interface ReferenceDesign {
  level: 'bad' | 'ok' | 'great';
  graphFixture: string;
  why: MissionText;
  expected: { steps: string[]; bonuses: string[] };
}

export interface FollowUp {
  id: string;
  question: MissionText;
  setup: { loadMultiplier?: number; event?: DisasterId; target?: TypeSet; magnitude?: number };
  check: Predicate;
  teaches: MissionText;
}

export interface MissionDisaster {
  event: DisasterId;
  target?: ComponentType;
  magnitude?: number;
  name: MissionText;
  plantInDiagnosis?: boolean;
}

/** A classic interview mistake; `trap` holds on a drawing that falls into it (absent = not visible in a drawing). */
export interface MissionPitfall {
  text: MissionText;
  trap?: Predicate;
}

export interface Mission {
  id: MissionId;
  tier: MissionTier;
  client: MissionText;
  /** Real problem type ("Encurtador de links"), shown first and highlighted. */
  kind: MissionText;
  /** Fantasy name ("Atalhos do Escriba"). */
  name: MissionText;
  request: MissionText;
  teaches: { main: MissionText; support: MissionText[] };
  estimate: EstimateQuestion[];
  workload: MissionWorkload;
  objective: MissionObjective;
  steps: MissionStep[];
  bonuses: [MissionBonus, MissionBonus, MissionBonus];
  references: [ReferenceDesign, ReferenceDesign, ReferenceDesign];
  pitfalls: MissionPitfall[];
  disasters: MissionDisaster[];
  followUps: [FollowUp, FollowUp, FollowUp];
  unlocks: { requires: MissionId[] };
  contract: MissionContract;
  problem: ProblemDefinition;
}

export interface StepStatus {
  id: string;
  done: boolean;
  live: string;
}

export interface GaugeStatus {
  metric: MetricKey;
  value: number | null;
  target: number;
  ok: boolean;
}

export interface MissionEvaluation {
  objectiveDone: boolean;
  gauges: GaugeStatus[];
  steps: StepStatus[];
  currentStepId: string | null;
  bonuses: { id: string; done: boolean }[];
}
