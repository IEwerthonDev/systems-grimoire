/**
 * Roteiro da demo jogável da landing (AD-185): três passos, sem motor aqui dentro.
 * Quem chama passa `evaluate` (o motor real, `demo-engine.ts`); o roteiro só decide a fase.
 *
 * 1. `idle`  — explica o tráfego; soltar a horda com 1 App Server derruba ele (`down`).
 * 2. `down`  — explica o gargalo; "+ réplica" leva a `fixed`.
 * 3. `fixed` — soltar a horda de novo: aguenta (`won`) ou cai de novo (`down`).
 */
/** CTA da vitória: o tutorial guiado da missão 1, com o recado da demo (`?tutorial=f1`). */
export const DEMO_TUTORIAL_ENTRY = '/play?tutorial=f1';
export const DEMO_RPS = 3000;
export const DEMO_MAX_REPLICAS = 4;
export const DEMO_NODES = ['users', 'lb', 'app', 'db'] as const;
export type DemoNodeId = (typeof DEMO_NODES)[number];

export type DemoPhase = 'idle' | 'down' | 'fixed' | 'won';
export type DemoLevel = 'ok' | 'warn' | 'hot';

export interface DemoReading {
  rps: number;
  servedRps: number;
  replicas: number;
  nodes: Record<Exclude<DemoNodeId, 'users'>, { level: DemoLevel; utilPct: number }>;
  edgeRps: Record<'users-lb' | 'lb-app' | 'app-db', number>;
  hot: DemoNodeId[];
  holds: boolean;
}

export interface DemoState {
  phase: DemoPhase;
  replicas: number;
  releases: number;
  reading: DemoReading | null;
}

export type DemoAction = { type: 'release' } | { type: 'addReplica' } | { type: 'reset' };

export const DEMO_START: DemoState = { phase: 'idle', replicas: 1, releases: 0, reading: null };

/** Passo mostrado (1 a 3) de cada fase. */
export function demoStep(phase: DemoPhase): 1 | 2 | 3 {
  return phase === 'idle' ? 1 : phase === 'down' ? 2 : 3;
}

export function canRelease(s: DemoState): boolean {
  return s.phase === 'idle' || s.phase === 'fixed';
}

export function canAddReplica(s: DemoState): boolean {
  return (s.phase === 'down' || s.phase === 'fixed') && s.replicas < DEMO_MAX_REPLICAS;
}

export function demoReduce(s: DemoState, a: DemoAction, evaluate: (replicas: number) => DemoReading): DemoState {
  switch (a.type) {
    case 'reset':
      return DEMO_START;
    case 'release': {
      if (!canRelease(s)) return s;
      const reading = evaluate(s.replicas);
      return { ...s, phase: reading.holds ? 'won' : 'down', releases: s.releases + 1, reading };
    }
    case 'addReplica':
      if (!canAddReplica(s)) return s;
      return { ...s, phase: 'fixed', replicas: s.replicas + 1, reading: null };
  }
}
