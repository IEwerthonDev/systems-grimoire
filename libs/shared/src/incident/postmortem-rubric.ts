import type { FindingCode } from '../schema/architecture-graph';
import { getChaosEvent, type ChaosEventId } from '../resilience/failure-catalog';
import type { IncidentGrade } from '../progress/xp';

export type PostmortemActionType = 'prevent' | 'detect' | 'mitigate';

export interface PostmortemAction {
  type: PostmortemActionType;
  text: string;
  owner?: string;
}

export interface PostmortemDraft {
  summary: string;
  impact: string;
  timelineNotes: string;
  rootCause: string;
  worked: string;
  didNotWork: string;
  actions: PostmortemAction[];
  lessons: string;
}

export interface PostmortemContext {
  eventId: ChaosEventId;
  targetLabel: string | null;
  targetType?: string | null;
  findingCodes: FindingCode[];
}

export type RubricItemId = 'summary' | 'impact' | 'rootCause' | 'actions' | 'realFix' | 'blameless';

export interface RubricItem {
  id: RubricItemId;
  points: number;
  max: number;
}

export interface PostmortemGrade {
  score: number;
  grade: IncidentGrade;
  items: RubricItem[];
}

export const POSTMORTEM_SECTION_MAX = 4096;
export const POSTMORTEM_MAX_ACTIONS = 12;

function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

const EVENT_KEYWORDS: Partial<Record<ChaosEventId, string[]>> = {
  instance_crash: ['queda', 'instancia', 'instance', 'crash', 'caiu', 'morreu', 'died'],
  cpu_spike: ['cpu', 'processador', 'saturou', 'saturat'],
  traffic_surge: ['pico', 'surge', 'spike', 'trafego', 'traffic'],
  network_partition: ['particao', 'partition', 'rede', 'network', 'split'],
  high_latency: ['latencia', 'latency', 'lento', 'slow'],
  connection_flap: ['conexao', 'connection', 'flap', 'intermitente', 'intermittent'],
  cache_stampede: ['stampede', 'cache', 'miss', 'avalanche'],
};

/** Keywords of a real fix: from the topology findings and from the event. */
const FIX_BY_FINDING: Partial<Record<FindingCode, string[]>> = {
  SPOF: ['replica', 'failover', 'multi-az', 'multi az', 'redundan'],
  SINGLE_PRIMARY: ['replica', 'failover', 'standby'],
  MISSING_CACHE: ['cache'],
  QUEUE_BACKLOG: ['worker', 'consumer', 'consumidor', 'particao', 'partition'],
  BOTTLENECK: ['replica', 'escal', 'scale', 'capacidade', 'capacity', 'autoscal'],
  NO_LB: ['load balancer', 'balanceador'],
  HOT_PARTITION: ['shard', 'particao', 'partition', 'chave', 'key'],
  MISSING_MQ: ['fila', 'queue'],
  DUAL_WRITE: ['outbox', 'cdc'],
  GAME_SESSION_MISROUTE: ['sessao', 'session', 'matchmaker', 'afinidade', 'affinity', 'sticky'],
  DUPLICATE_WRITES: ['idempot', 'chave', 'key', 'dedup'],
};

const FIX_BY_EVENT: Partial<Record<ChaosEventId, string[]>> = {
  instance_crash: ['replica', 'failover', 'health check', 'healthcheck', 'redundan'],
  cpu_spike: ['autoscal', 'replica', 'capacidade', 'capacity'],
  traffic_surge: ['autoscal', 'rate limit', 'replica', 'capacidade', 'capacity'],
  network_partition: ['multi-az', 'multi az', 'retry', 'timeout', 'regiao', 'region'],
  high_latency: ['timeout', 'cache', 'cdn'],
  connection_flap: ['retry', 'circuit breaker', 'backoff'],
  cache_stampede: ['lock', 'jitter', 'ttl', 'warm', 'aquec', 'coalesc'],
};

const BLAME = /\b(culpa|culpado|culpada|blame|blamed|fault of)\b/;
const PERSON = /\b(dev|devs|desenvolvedor|desenvolvedora|engenheiro|engenheira|fulano|ciclano|ele|ela|someone|engineer|developer|he|she|intern|estagiario|joao|maria|pessoa|person|colega|colleague|time de|team)\b/;

function eventWords(eventId: ChaosEventId): string[] {
  const def = getChaosEvent(eventId);
  const fromLabels = [def?.labelPt ?? '', def?.labelEn ?? ''].flatMap((l) => fold(l).split(/\s+/)).filter((w) => w.length >= 4);
  return [...new Set([...(EVENT_KEYWORDS[eventId] ?? []), ...fromLabels])];
}

/** Root cause names the event (either locale) or its target: 25 points, else 0. */
export function mentionsRootCause(text: string, ctx: PostmortemContext): boolean {
  const t = fold(text);
  if (!t.trim()) return false;
  if (ctx.targetLabel && t.includes(fold(ctx.targetLabel))) return true;
  if (ctx.targetType && t.includes(fold(ctx.targetType).replace(/_/g, ' '))) return true;
  return eventWords(ctx.eventId).some((w) => t.includes(w));
}

function countNumbers(text: string): number {
  return (text.match(/\d+(?:[.,]\d+)?/g) ?? []).length;
}

function isBlaming(text: string): boolean {
  for (const sentence of fold(text).split(/[.!?\n]+/)) {
    if (BLAME.test(sentence) && PERSON.test(sentence)) return true;
  }
  return false;
}

export function gradeFromScore(score: number): IncidentGrade {
  if (score >= 90) return 'S';
  if (score >= 75) return 'A';
  if (score >= 60) return 'B';
  if (score >= 40) return 'C';
  return 'D';
}

/** Deterministic 100-point postmortem rubric (FEATURES F4). An AI review never changes it. */
export function gradePostmortem(draft: PostmortemDraft, ctx: PostmortemContext): PostmortemGrade {
  const actions = draft.actions.filter((a) => a.text.trim().length > 0);
  const fixWords = [...new Set([...ctx.findingCodes.flatMap((c) => FIX_BY_FINDING[c] ?? []), ...(FIX_BY_EVENT[ctx.eventId] ?? [])])];
  const allText = [draft.summary, draft.impact, draft.timelineNotes, draft.rootCause, draft.worked, draft.didNotWork, draft.lessons, ...actions.map((a) => a.text)].join('\n');
  const items: RubricItem[] = [
    { id: 'summary', max: 10, points: draft.summary.trim().length >= 40 ? 10 : 0 },
    { id: 'impact', max: 10, points: countNumbers(draft.impact) >= 2 ? 10 : 0 },
    { id: 'rootCause', max: 25, points: mentionsRootCause(draft.rootCause, ctx) ? 25 : 0 },
    { id: 'actions', max: 20, points: actions.length >= 2 && actions.some((a) => a.type === 'prevent') ? 20 : 0 },
    { id: 'realFix', max: 25, points: actions.some((a) => fixWords.some((w) => fold(a.text).includes(w))) ? 25 : 0 },
    { id: 'blameless', max: 10, points: isBlaming(allText) ? 0 : 10 },
  ];
  const score = items.reduce((s, i) => s + i.points, 0);
  return { score, grade: gradeFromScore(score), items };
}

export function emptyPostmortem(): PostmortemDraft {
  return { summary: '', impact: '', timelineNotes: '', rootCause: '', worked: '', didNotWork: '', actions: [], lessons: '' };
}
