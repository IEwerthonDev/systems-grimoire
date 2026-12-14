import { GAME_MATCH_MINUTES, scaleOutLoad } from '@sdq/shared';

/** Um minuto de partida na animação: as partidas de 20 min acabam em 10 s, dobrar a frota equilibra em 5 s. */
export const GAME_MINUTE_MS = 500;
/** Quanto o quadro equilibrado fica na tela antes de sumir (e o quadro parado, com movimento reduzido). */
export const SCALE_OUT_HOLD_MS = 3500;
export const SCALE_OUT_STATIC_MS = 9000;

export interface ScaleOutFrame {
  minute: number;
  /** Uso de cada réplica que já rodava (0..1, passa de 1 acima do limite). */
  oldReplica: number;
  /** Uso de cada réplica nova. */
  newReplica: number;
  balanced: boolean;
}

/**
 * Minuto em que as réplicas novas alcançam as antigas (AD-167): o matchmaker põe nas novas quem volta à fila, então
 * empata quando acabou a fração (N novas ÷ total) das partidas antigas. 2 → 4 réplicas: minuto 10 de 20.
 */
export function scaleOutBalanceMinute(from: number, to: number): number {
  if (to <= from || from < 1) return 0;
  return (GAME_MATCH_MINUTES * (to - from)) / to;
}

/**
 * Quadro do desequilíbrio depois de escalar (AD-165/AD-167). `utilization` é o uso por réplica que o motor mostra em
 * regime com as `to` réplicas: os jogadores são os mesmos, só que no minuto 0 eles ainda estão todos nas `from` antigas.
 */
export function scaleOutFrame(input: { utilization: number; from: number; to: number; minute: number }): ScaleOutFrame {
  const from = Math.max(1, input.from);
  const to = Math.max(from, input.to);
  const minute = Math.max(0, Math.min(GAME_MATCH_MINUTES, input.minute));
  const load = scaleOutLoad({
    players: Math.max(0, input.utilization) * to,
    fromReplicas: from,
    toReplicas: to,
    playersPerReplica: 1,
    matchMinutes: GAME_MATCH_MINUTES,
    minute,
  });
  return { minute, oldReplica: load.oldReplica, newReplica: load.newReplica, balanced: minute >= scaleOutBalanceMinute(from, to) - 1e-9 };
}
