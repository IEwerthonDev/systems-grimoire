/**
 * "Empacou" (AD-191): when to offer the Mentor's hint. Never calls the AI; it only says when the "Pedir uma dica"
 * button gets a short line. At most once per goal.
 */

/** The same goal for this long without moving on. */
export const STUCK_MS = 150_000;
/** The horde knocked the drawing down this many times on the same goal (holding → not holding). */
export const STUCK_FALLS = 2;

export interface StuckObservation {
  stepId: string | null;
  /** Share of the horde the drawing holds (`capacityFactor`), or null when the mission does not measure it. */
  held: number | null;
  now: number;
}

export interface StuckWatch {
  /** A new mission snapshot. Returns the goal to offer the hint on, once. */
  observe(o: StuckObservation): string | null;
  /** The clock moved. Returns the goal to offer the hint on, once. */
  tick(now: number): string | null;
  /** When `tick` can next say yes (null: nothing to wait for). */
  dueAt(): number | null;
  offered(stepId: string): boolean;
}

export function createStuckWatch(options: { stuckMs?: number; falls?: number } = {}): StuckWatch {
  const stuckMs = options.stuckMs ?? STUCK_MS;
  const needFalls = options.falls ?? STUCK_FALLS;
  const done = new Set<string>();
  let step: string | null = null;
  let since = 0;
  let falls = 0;
  let holding: boolean | null = null;

  const offer = (): string | null => {
    if (step == null || done.has(step)) return null;
    done.add(step);
    return step;
  };

  return {
    observe({ stepId, held, now }) {
      if (stepId !== step) {
        step = stepId;
        since = now;
        falls = 0;
        holding = null;
      }
      if (held != null) {
        const holds = held >= 1;
        if (holding === true && !holds) falls += 1;
        holding = holds;
      }
      if (step != null && falls >= needFalls) return offer();
      if (step != null && now - since >= stuckMs) return offer();
      return null;
    },
    tick(now) {
      if (step != null && now - since >= stuckMs) return offer();
      return null;
    },
    dueAt() {
      return step == null || done.has(step) ? null : since + stuckMs;
    },
    offered: (stepId) => done.has(stepId),
  };
}
