export interface RequirementSlo {
  latencyP99TargetMs?: number;
  availabilityTarget?: number;
}

const LATENCY_WORDS = /p99|latenc|lat[eê]ncia|respond|resposta|redirec|entrega|delivery|abrir|open|achar|find|verifica|check/i;
const AVAILABILITY_WORDS = /avail|disponib|uptime/i;
/** "120 ms com Mobile App" / "120 ms with a Mobile App": the target when the drawing has a phone client (AD-159). */
const MOBILE_TARGET = /(\d+(?:[.,]\d+)?)\s*ms\s+(?:com|with)\s+(?:(?:o|um|a|an|the)\s+)?mobile app\b/i;

export interface SloOptions {
  /** The drawing has a Mobile App: a latency line that names its own phone target uses it (AD-159). */
  mobile?: boolean;
}

/**
 * The SLO the player promised (F1): the first p99 in milliseconds and the first availability percentage
 * among the chosen non-functional requirements, in either language. Missing numbers stay undefined.
 * With `mobile`, a latency line that also says "N ms com Mobile App" promises N (AD-159: the radio leg
 * no drawing removes), so incidents, probes and the judge hold the drawing to the same goal as the mission.
 */
export function sloFromRequirements(nonFunctional: readonly string[], options: SloOptions = {}): RequirementSlo {
  const out: RequirementSlo = {};
  for (const line of nonFunctional) {
    if (out.latencyP99TargetMs === undefined) {
      const m = line.match(/(\d+(?:[.,]\d+)?)\s*ms\b/i);
      if (m && LATENCY_WORDS.test(line)) {
        const phone = options.mobile ? line.match(MOBILE_TARGET) : null;
        out.latencyP99TargetMs = Number((phone ?? m)[1]!.replace(',', '.'));
      }
    }
    if (out.availabilityTarget === undefined) {
      const m = line.match(/(\d{2}(?:[.,]\d+)?)\s*%/);
      if (m && AVAILABILITY_WORDS.test(line)) out.availabilityTarget = Number(m[1]!.replace(',', '.'));
    }
  }
  return out;
}
