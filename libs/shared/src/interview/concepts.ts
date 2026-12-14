import type { Locale } from '../schema/problem';

/** Uma ideia que a resposta precisa tocar; `terms` são começos de palavra já sem acento e em minúsculas (PT e EN). */
export interface InterviewConcept {
  id: string;
  label: Record<Locale, string>;
  terms: readonly string[];
}

const c = (id: string, pt: string, en: string, terms: readonly string[]): InterviewConcept => ({ id, label: { 'pt-BR': pt, en }, terms });

export const CONCEPTS = {
  scale: c('scale', 'escalar (mais réplicas)', 'scaling out (more replicas)', ['replica', 'escal', 'horizontal', 'autoscal', 'instancia', 'mais servidor', 'more server', 'scale', 'scaling', 'add server']),
  cache: c('cache', 'cache na frente', 'a cache in front', ['cache', 'cachear', 'memoria', 'memory', 'hit rate', 'taxa de acerto']),
  queue: c('queue', 'fila ou trabalho em segundo plano', 'a queue or background work', ['fila', 'queue', 'assincron', 'async', 'background', 'segundo plano', 'worker', 'consumidor', 'consumer']),
  shard: c('shard', 'particionar os dados', 'partitioning the data', ['shard', 'particion', 'partition', 'sharding']),
  readReplica: c('read-replica', 'réplica de leitura', 'read replica', ['replica de leitura', 'replicas de leitura', 'read replica', 'leitura na replica', 'reads on the replica']),
  outage: c('outage', 'o que o usuário sente (erro, fora do ar)', 'what the user feels (errors, downtime)', ['cai', 'caiu', 'fora do ar', 'indisponi', 'down', 'outage', 'erro', 'error', 'falha', 'fail', '5xx', '503', 'para de funcionar', 'stops working']),
  redundancy: c('redundancy', 'redundância e failover', 'redundancy and failover', ['replica', 'redund', 'failover', 'standby', 'backup', 'multi', 'zona', 'zone', 'health check', 'health', 'promov', 'promot']),
  spike: c('spike', 'absorver pico', 'absorbing spikes', ['pico', 'picos', 'spike', 'burst', 'rajada', 'absorv', 'buffer', 'amortec', 'smooth', 'suaviz', 'segura', 'hold']),
  decouple: c('decouple', 'desacoplar produtor e consumidor', 'decoupling producer and consumer', ['desacopl', 'decoupl', 'independ', 'isola', 'isolat', 'nao espera', "doesn't wait", 'does not wait', 'sem esperar', 'without waiting']),
  durability: c('durability', 'não perder mensagem (ack, reentrega)', 'not losing messages (ack, redelivery)', ['retry', 'retent', 'reentreg', 'redeliver', 'ack', 'durab', 'perde', 'perder', 'lose', 'losing', 'persist', 'dlq', 'dead letter']),
  originLoad: c('origin-load', 'a carga cai toda no banco', 'all load lands on the database', ['banco', 'database', 'db', 'origem', 'origin', 'sobrecarg', 'overload', 'thundering', 'stampede', 'avalanche', 'miss', 'todas as leituras', 'all reads', 'todas as requisic', 'all requests']),
  latency: c('latency', 'latência sobe', 'latency goes up', ['latencia', 'latency', 'lento', 'lenta', 'slow', 'p99', 'p95', 'ms', 'demora', 'tempo de resposta', 'response time']),
  mitigation: c('mitigation', 'como segurar enquanto volta', 'how to cope while it recovers', ['ttl', 'aquec', 'warm', 'fallback', 'replica', 'cluster', 'circuit', 'disjuntor', 'rate limit', 'limitar', 'limit', 'degrad', 'contrapress', 'backpressure']),
  money: c('money', 'um valor em dinheiro', 'a money figure', ['custo', 'custa', 'cost', 'dolar', 'dollar', 'us$', 'reais', 'por mes', 'mensal', 'month', 'caro', 'expensive', 'barato', 'cheap', 'preco', 'price', 'conta', 'bill']),
  costDriver: c('cost-driver', 'o que pesa na conta', 'what drives the bill', ['replica', 'instancia', 'instance', 'maquina', 'machine', 'vcpu', 'cpu', 'banco', 'database', 'servidor', 'server', 'mais caro', 'most expensive', 'pesa', 'driver', 'armazenamento', 'storage']),
  consistency: c('consistency', 'consistência e transações', 'consistency and transactions', ['consisten', 'acid', 'transac', 'transaction', 'integr', 'join', 'relacion', 'relational', 'schema', 'esquema', 'chave estrangeira', 'foreign key']),
  dataScale: c('data-scale', 'escala dos dados (partição, chave)', 'data scale (partitioning, keys)', ['escala', 'scale', 'particion', 'partition', 'shard', 'chave', 'key', 'horizontal', 'throughput', 'vazao', 'volume']),
  access: c('access', 'padrão de acesso (leitura × escrita)', 'access pattern (reads vs writes)', ['leitura', 'leituras', 'read', 'reads', 'escrita', 'escritas', 'write', 'writes', 'padrao de acesso', 'access pattern', 'consulta', 'query']),
  staleness: c('staleness', 'dado velho (lag de replicação)', 'stale data (replication lag)', ['velh', 'stale', 'lag', 'atraso', 'delay', 'eventual', 'assincron', 'async', 'desatualiz', 'out of date', 'outdated']),
  readYourWrites: c('read-your-writes', 'ler a própria escrita no primário', 'read-your-writes on the primary', ['propria escrita', 'proprias escritas', 'read your', 'read-your', 'primario', 'primary', 'lider', 'leader', 'sessao', 'session', 'sticky', 'nao importa', "doesn't matter", 'does not matter', 'tolera', 'tolerat']),
  distribute: c('distribute', 'distribuir entre réplicas', 'spreading across replicas', ['distribu', 'balance', 'espalh', 'spread', 'round robin', 'round-robin', 'menos conex', 'least conn', 'divid', 'split']),
  edge: c('edge', 'servir perto do usuário', 'serving close to the user', ['borda', 'edge', 'perto', 'near', 'close to', 'geograf', 'regiao', 'region', 'estatic', 'static', 'imagem', 'image', 'arquivo', 'file']),
  protect: c('protect', 'proteger contra abuso ou excesso', 'protecting against abuse or overload', ['proteg', 'protect', 'abuso', 'abuse', 'ataque', 'attack', 'bot', 'ddos', '429', 'limite', 'limit', 'justo', 'fair', 'cota', 'quota', 'excesso', 'excess']),
  tradeoff: c('tradeoff', 'o que se ganha e o que se paga', 'what you gain and what you pay', ['trade', 'troca', 'em troca', 'custo', 'cost', 'latenc', 'consisten', 'disponib', 'availab', 'complex', 'simpl', 'ganha', 'gain', 'perde', 'lose', 'paga', 'pay']),
} as const satisfies Record<string, InterviewConcept>;

/** Palavras que ligam a decisão a uma consequência: é o "porquê" que o entrevistador quer ouvir. */
export const JUSTIFICATION_MARKERS: readonly string[] = [
  'porque', 'por que', 'pois', 'ja que', 'por isso', 'entao', 'senao', 'caso contrario', 'para que', 'pra que', 'assim', 'se ', 'em troca', 'o custo',
  'because', 'since', 'so that', 'so ', 'otherwise', 'therefore', 'which means', 'that means', 'if ', 'in exchange', 'trade-off', 'tradeoff', 'at the cost',
];

/** Minúsculas, sem acento, espaços simples: o texto em que os termos são procurados. */
export function foldText(text: string): string {
  return ` ${text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}$%.,'-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** O termo aparece no começo de uma palavra (pega plural e conjugação: "replica" acha "réplicas"). */
export function hasTerm(folded: string, term: string): boolean {
  const t = term.trim();
  if (!t) return false;
  /* termo com espaço no fim ("se ", "if ") é palavra inteira */
  if (term !== t) return folded.includes(` ${t} `);
  const lead = /^[\p{L}\p{N}]/u.test(t) ? '(?<![\\p{L}\\p{N}])' : '';
  return new RegExp(`${lead}${escapeRegExp(t)}`, 'u').test(folded);
}

export function hasAnyTerm(folded: string, terms: readonly string[]): boolean {
  return terms.some((t) => hasTerm(folded, t));
}
