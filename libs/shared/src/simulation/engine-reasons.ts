import type { Locale } from '../schema/problem';
import { CLIENT_TIMEOUT_MS, GAME_CPU_MS_PER_PLAYER_TICK } from './component-profiles';

const TIMEOUT_S = CLIENT_TIMEOUT_MS / 1000;

/**
 * Why a piece is under pressure, as code + parameters (in the mold of AD-133): the engine never writes
 * a sentence; `engineReasonText` renders it in PT or EN. `SimulationEvaluation.reasons` keeps the PT text
 * (mentor, judge and golden read it as before).
 */
export type EngineReasonCode =
  | 'queue-lag'
  | 'waiting-room'
  | 'db-cache-miss'
  | 'sql-write-primary'
  | 'sql-shards'
  | 'consumer-partitions'
  | 'consumer-paced'
  | 'consumer-waits-store'
  | 'store-paced'
  | 'observability-sampled'
  | 'serverless-concurrency'
  | 'game-tick-cpu'
  | 'queue-in-memory'
  | 'rate-limit-below-traffic'
  | 'worker-no-dlq'
  | 'cdn-low-ttl'
  | 'few-replicas-over'
  | 'few-replicas-high'
  | 'over-capacity'
  | 'near-capacity'
  | 'event'
  | 'event-down';

export interface EngineReason {
  code: EngineReasonCode;
  /** Use of the piece in % (capacity codes). */
  pct?: number;
  /** Name of the event that caused it (chaos, curse, boon), in both languages. */
  eventPt?: string;
  eventEn?: string;
}

type Render = (r: EngineReason) => string;

const PT: Record<EngineReasonCode, Render> = {
  'queue-lag': () => 'Consumidores não acompanham a fila — o lag cresce a cada segundo',
  'waiting-room': () => `Sala de espera: entra só o limite por segundo e o resto espera na fila. Fila infinita não existe: quem esperaria mais de ${TIMEOUT_S}\u00a0s desiste e vira falha. Segura pico curto, não excesso sustentado`,
  'db-cache-miss': () => 'Muitas leituras chegam ao DB: o cache guarda poucas chaves (memória) ou elas vencem cedo (TTL)',
  'sql-write-primary': () => 'Escritas saturam o primário SQL — réplicas de leitura não ajudam; particione ou enfileire',
  'sql-shards': () => 'Shards/skew limitam capacidade do SQL',
  'consumer-partitions': () => 'Mais workers que partições: os que sobram ficam parados. Aumente as partições do tópico',
  'observability-sampled': () => 'Recebe perto do que aguenta ou mais: amostra ou descarta o excesso de métricas e logs; nenhuma requisição espera ou falha por isso',
  'serverless-concurrency': (r) => `Perto do limite de execuções simultâneas da conta (${r.pct ?? 0}% em uso): a plataforma recusa o excesso com 429. Réplicas não mudam nada; peça limite maior ou tire carga com cache ou fila`,
  'game-tick-cpu': (r) => `CPU do tick perto do limite ou acima (${r.pct ?? 0}% em uso): cada jogador custa ${String(GAME_CPU_MS_PER_PLAYER_TICK).replace('.', ',')} ms de CPU a cada tick. Baixe o tick, use mais vCPU ou mais réplicas; réplica nova só recebe partida nova`,
  'consumer-waits-store': () => 'Puxa da fila só o que o banco atrás dele consegue gravar; mais réplicas aqui não drenam mais rápido',
  'store-paced': () => 'No limite: os consumidores gravam só o que ele aguenta e o resto espera na fila; nada é recusado',
  'consumer-paced': () => 'Ocupado no ritmo máximo: puxa da fila só o que dá conta, sem recusar nada; o resto espera na fila como lag',
  'queue-in-memory': () => 'Fila em memória sob pressão — risco de perda sob carga',
  'rate-limit-below-traffic': () => 'Rate limit abaixo do tráfego — excesso recebe 429',
  'worker-no-dlq': () => 'Worker sem DLQ sob carga — risco de poison messages',
  'cdn-low-ttl': () => 'TTL baixo no CDN reduz alívio na origem',
  'few-replicas-over': (r) => `Carga acima da capacidade com poucas réplicas (${r.pct ?? 0}% de uso)`,
  'few-replicas-high': () => 'Carga alta para poucas replicas',
  'over-capacity': (r) => `Carga acima da capacidade deste nó (${r.pct ?? 0}% de uso)`,
  'near-capacity': () => 'Carga próxima da capacidade deste nó',
  event: (r) => r.eventPt ?? '',
  'event-down': (r) => `Fora do ar: ${r.eventPt ?? ''}`,
};

const EN: Record<EngineReasonCode, Render> = {
  'queue-lag': () => 'Consumers cannot keep up with the queue — the lag grows every second',
  'waiting-room': () => `Waiting room: only the limit gets in each second and the rest waits in line. No line is endless: whoever would wait more than ${TIMEOUT_S}\u00a0s gives up and it counts as a failure. It absorbs a short spike, not a sustained excess`,
  'db-cache-miss': () => 'Too many reads reach the DB: the cache holds few keys (memory) or they expire early (TTL)',
  'sql-write-primary': () => 'Writes saturate the SQL primary — read replicas do not help; partition or queue them',
  'sql-shards': () => 'Shards/skew limit the SQL capacity',
  'consumer-partitions': () => 'More workers than partitions: the extra ones sit idle. Add partitions to the topic',
  'observability-sampled': () => 'Receives close to what it can take or more: it samples or drops the extra metrics and logs; no request waits or fails because of it',
  'serverless-concurrency': (r) => `Close to the account's limit of concurrent executions (${r.pct ?? 0}% in use): the platform throttles the excess with 429. Replicas change nothing; ask for a higher limit or take load off with a cache or a queue`,
  'game-tick-cpu': (r) => `Tick CPU close to or over the limit (${r.pct ?? 0}% in use): each player costs ${GAME_CPU_MS_PER_PLAYER_TICK} ms of CPU on every tick. Lower the tick rate, add vCPU or replicas; a new replica only gets new matches`,
  'consumer-waits-store': () => 'It pulls from the queue only what the database behind it can write; more replicas here would not drain faster',
  'store-paced': () => 'At its limit: the consumers write only what it can take and the rest waits in the queue; nothing is refused',
  'consumer-paced': () => 'Busy at full pace: it pulls from the queue only what it can handle and refuses nothing; the rest waits in the queue as lag',
  'queue-in-memory': () => 'In-memory queue under pressure — messages can be lost under load',
  'rate-limit-below-traffic': () => 'Rate limit below the traffic — the excess gets 429',
  'worker-no-dlq': () => 'Worker without a DLQ under load — poison messages can stall it',
  'cdn-low-ttl': () => 'A low CDN TTL takes less load off the origin',
  'few-replicas-over': (r) => `Load above capacity with few replicas (${r.pct ?? 0}% in use)`,
  'few-replicas-high': () => 'High load for few replicas',
  'over-capacity': (r) => `Load above this node's capacity (${r.pct ?? 0}% in use)`,
  'near-capacity': () => "Load close to this node's capacity",
  event: (r) => r.eventEn ?? r.eventPt ?? '',
  'event-down': (r) => `Down: ${r.eventEn ?? r.eventPt ?? ''}`,
};

export function engineReasonText(reason: EngineReason, locale: Locale): string {
  return (locale === 'en' ? EN : PT)[reason.code](reason);
}

/** Every code has a PT and an EN text (paridade AD-024). */
export const ENGINE_REASON_CODES = Object.keys(PT) as EngineReasonCode[];
