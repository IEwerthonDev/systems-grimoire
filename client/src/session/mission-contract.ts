import {
  evaluateRequirementContract,
  isLockedToMission,
  lockSimulationToMission,
  sloFromRequirements,
  type SloOptions,
  type SloTargets,
  type ArchitectureGraph,
  type ContractReport,
  type Locale,
  type MentorGoal,
  type MentorRequirement,
  type Mission,
  type MissionEvaluation,
  type Problem,
  type ReqCoverageItem,
  type SimulationSettings,
} from '@sdq/shared';

export interface ContractClock {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const windowClock: ContractClock = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export interface MissionContractOptions {
  problem: Problem;
  mission: Mission | null;
  getGraph(): ArchitectureGraph;
  getRequirements(): { functional: string[]; nonFunctional: string[] };
  getLocale(): Locale;
  clock?: ContractClock;
  debounceMs?: number;
  /** False once the session is gone: a pending recompute is dropped. */
  isActive?(): boolean;
}

export interface MissionContract {
  report(): ContractReport;
  /** Recompute after the drawing or the requirements change (debounced). */
  schedule(): void;
  flush(): ContractReport;
  subscribe(listener: (report: ContractReport) => void): () => void;
  destroy(): void;
}

/**
 * The live requirements contract of a mission session (F1): what the canvas, the Problema tab and the
 * mentor show, computed with the same function the judge uses.
 */
export function createMissionContract(options: MissionContractOptions): MissionContract {
  const clock = options.clock ?? windowClock;
  const listeners = new Set<(report: ContractReport) => void>();
  let handle: unknown = null;
  const compute = (): ContractReport =>
    evaluateRequirementContract({
      problem: options.problem,
      mission: options.mission,
      requirements: options.getRequirements(),
      graph: options.getGraph(),
      locale: options.getLocale(),
    });
  let last: ContractReport | null = null;
  let lastKey = '';
  const flush = (): ContractReport => {
    if (handle != null) clock.clearTimeout(handle);
    handle = null;
    const g = options.getGraph();
    const key = JSON.stringify([g.nodes, g.edges, options.getRequirements(), options.getLocale()]);
    if (last && key === lastKey) return last;
    lastKey = key;
    last = compute();
    for (const l of listeners) l(last);
    return last;
  };
  return {
    report: () => last ?? flush(),
    schedule() {
      if (handle != null) clock.clearTimeout(handle);
      handle = clock.setTimeout(() => {
        handle = null;
        if (options.isActive && !options.isActive()) return;
        flush();
      }, options.debounceMs ?? 150);
    },
    flush,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    destroy() {
      if (handle != null) clock.clearTimeout(handle);
      listeners.clear();
    },
  };
}

/** The Problema tab's requirement rows read the live contract instead of waiting for a submission. */
export function contractCoverage(report: ContractReport): ReqCoverageItem[] {
  return report.clauses.map((c) => ({
    requirement: c.text,
    type: c.type,
    status: c.status === 'out_of_scope' ? 'missing' : c.status,
    explanation: c.explanation ?? '',
  }));
}

export function mentorRequirements(report: ContractReport): MentorRequirement[] {
  return report.clauses.map((c) => ({ text: c.text, status: c.status }));
}

export function mentorGoals(mission: Mission, evaluation: MissionEvaluation, locale: Locale): MentorGoal[] {
  return mission.steps.map((s) => ({ title: s.title[locale], done: evaluation.steps.find((x) => x.id === s.id)?.done ?? false }));
}

export interface SloTargetsLike {
  availabilityTarget: number;
  latencyP99TargetMs?: number;
}

/** Incidents and probes follow the SLO the player promised (F1), not the problem's suggestions. */
export function promisedSlo(nonFunctional: readonly string[], fallbackAvailability: number, options: SloOptions = {}): SloTargetsLike {
  const slo = sloFromRequirements(nonFunctional, options);
  return {
    availabilityTarget: slo.availabilityTarget ?? fallbackAvailability,
    ...(slo.latencyP99TargetMs !== undefined ? { latencyP99TargetMs: slo.latencyP99TargetMs } : {}),
  };
}

/**
 * The Métricas tab grades p99 against the mission's own goal (F1: 80 ms, 120 ms with a Mobile App, AD-159), not a
 * generic 200 ms; with no p99 goal in the mission it keeps what the player promised.
 */
export function metricsSlo(mission: Mission | undefined, promised: SloTargets, options: SloOptions = {}): SloTargets {
  const gauge = mission?.objective.gauges.find((g) => g.metric === 'p99');
  if (!gauge) return promised;
  return { ...promised, latencyP99TargetMs: options.mobile && gauge.mobileTarget !== undefined ? gauge.mobileTarget : gauge.target };
}

/** C4: in a mission the player only moves running and speed; any other change to the load is dropped. */
export function filterMissionSimChange(partial: Partial<SimulationSettings>): Partial<SimulationSettings> {
  const out: Partial<SimulationSettings> = {};
  if (partial.running !== undefined) out.running = partial.running;
  if (partial.speed !== undefined) out.speed = partial.speed;
  if (partial.targetAvailability !== undefined) out.targetAvailability = partial.targetAvailability;
  return out;
}

/** The mission load for this graph, or null when it already carries it. */
export function missionSimulationFix(graph: ArchitectureGraph, mission: Mission): SimulationSettings | null {
  return isLockedToMission(graph.simulation, mission.workload) ? null : lockSimulationToMission(graph.simulation, mission.workload);
}
