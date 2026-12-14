import type { ComponentType } from '../schema/component-types';

export type ConnectionPairStatus = 'ok' | 'warn' | 'invalid';

export interface ConnectionPairAssessment {
  status: ConnectionPairStatus;
  reasonPt: string;
  reasonEn: string;
}

const CLIENTS: ReadonlySet<ComponentType> = new Set(['client_web', 'client_mobile']);
const DATABASES: ReadonlySet<ComponentType> = new Set(['sql_db', 'nosql_db']);
const CACHES: ReadonlySet<ComponentType> = new Set(['cache_redis', 'cdn']);
const MESSAGING: ReadonlySet<ComponentType> = new Set(['message_queue', 'kafka', 'pub_sub']);
const COMPUTE: ReadonlySet<ComponentType> = new Set([
  'app_server',
  'microservice',
  'serverless',
  'worker',
]);
const OBS: ReadonlySet<ComponentType> = new Set(['monitoring', 'logging']);
const DATA_STORES: ReadonlySet<ComponentType> = new Set([
  'sql_db',
  'nosql_db',
  'cache_redis',
  'object_storage',
  'search_engine',
]);

function assess(
  status: ConnectionPairStatus,
  reasonPt: string,
  reasonEn: string,
): ConnectionPairAssessment {
  return { status, reasonPt, reasonEn };
}

/**
 * Pedagogical pair rules for request/dependency edges (blueprint linking).
 * Does not check self-loops or duplicate edges — callers handle graph structure.
 */
export function assessConnectionPair(
  fromType: ComponentType,
  toType: ComponentType,
): ConnectionPairAssessment {
  if (toType === 'outbox_relay') {
    return DATABASES.has(fromType)
      ? assess('ok', 'O relay lê o log (ou a tabela de saída) do banco.', 'The relay reads the database log (or outbox table).')
      : assess(
          'invalid',
          'O Outbox Relay só lê de um banco: ligue SQL ou NoSQL → Outbox Relay.',
          'The Outbox Relay only reads from a database: connect SQL or NoSQL → Outbox Relay.',
        );
  }

  if (fromType === 'outbox_relay') {
    if (MESSAGING.has(toType)) {
      return assess('ok', 'O relay publica no broker os eventos gravados no banco.', 'The relay publishes the events stored in the database to the broker.');
    }
    if (OBS.has(toType)) {
      return assess('ok', 'Ligação compatível com fluxos típicos.', 'Link fits typical request flows.');
    }
    return assess(
      'invalid',
      'O Outbox Relay só publica numa fila, Event Log ou Pub/Sub.',
      'The Outbox Relay only publishes to a queue, Event Log or Pub/Sub.',
    );
  }

  if (toType === 'game_server' && (fromType === 'api_gateway' || fromType === 'reverse_proxy')) {
    return assess(
      'warn',
      'Proxy comum não sabe a partida: com 2+ réplicas, ele manda entradas pra servidores que não têm a partida. Use um Load Balancer Por sessão (matchmaker) ou ligue o cliente direto.',
      'A plain proxy does not know the match: with 2+ replicas it sends inputs to servers that do not hold the match. Use a Load Balancer By session (matchmaker) or connect the client straight to it.',
    );
  }

  if (DATABASES.has(fromType) && MESSAGING.has(toType)) {
    return assess(
      'warn',
      'Banco não publica sozinho: quem lê o log do banco? Use o Outbox Relay entre o banco e a fila.',
      'A database does not publish by itself: who reads its log? Put an Outbox Relay between the database and the queue.',
    );
  }

  if (CLIENTS.has(fromType) && CLIENTS.has(toType)) {
    return assess(
      'invalid',
      'Cliente não se conecta a outro cliente no diagrama de requisições.',
      'Clients do not connect to other clients on a request diagram.',
    );
  }

  if (DATA_STORES.has(fromType) && CLIENTS.has(toType)) {
    return assess(
      'invalid',
      'Stores não enviam tráfego de usuário para o client — o fluxo é client → edge/compute → data.',
      'Data stores do not send user traffic to clients — the flow is client → edge/compute → data.',
    );
  }

  if (MESSAGING.has(fromType) && CLIENTS.has(toType)) {
    return assess(
      'invalid',
      'Filas/streams não falam com o client diretamente.',
      'Queues/streams do not talk to the client directly.',
    );
  }

  if (OBS.has(fromType) && CLIENTS.has(toType)) {
    return assess(
      'invalid',
      'Observability não é caminho de request para o client.',
      'Observability is not a request path to the client.',
    );
  }

  if (fromType === 'worker' && CLIENTS.has(toType)) {
    return assess(
      'invalid',
      'Workers processam jobs em background — não respondem ao client diretamente.',
      'Workers process background jobs — they do not respond to the client directly.',
    );
  }

  if (CLIENTS.has(fromType) && DATABASES.has(toType)) {
    return assess(
      'warn',
      'Client → DB direto costuma pular API/app (anti-padrão em entrevistas).',
      'Client → DB usually skips the API/app layer (interview anti-pattern).',
    );
  }

  if (CLIENTS.has(fromType) && toType === 'cache_redis') {
    return assess(
      'warn',
      'Client → Cache direto é raro; cache costuma ficar atrás de app/CDN.',
      'Client → Cache is uncommon; cache usually sits behind app/CDN.',
    );
  }

  if (CLIENTS.has(fromType) && MESSAGING.has(toType)) {
    return assess(
      'warn',
      'Client raramente publica direto na fila — use API/gateway.',
      'Clients rarely publish straight to a queue — use an API/gateway.',
    );
  }

  if (CLIENTS.has(fromType) && toType === 'worker') {
    return assess(
      'warn',
      'Client → worker direto pula a camada de API.',
      'Client → worker skips the API layer.',
    );
  }

  if (fromType === 'cdn' && DATABASES.has(toType)) {
    return assess(
      'warn',
      'CDN → DB é incomum; CDN costuma falar com origin (object storage/app).',
      'CDN → DB is unusual; CDNs usually fetch from the origin (object storage/app).',
    );
  }

  if (OBS.has(fromType) && !OBS.has(toType) && !COMPUTE.has(toType)) {
    return assess(
      'warn',
      'Observability costuma instrumentar compute — este destino é questionável.',
      'Observability usually instruments compute — this target is questionable.',
    );
  }

  if (DATABASES.has(fromType) && DATABASES.has(toType) && fromType !== toType) {
    return assess(
      'warn',
      'DB → DB pode ser ETL/replicação; deixe a intenção clara no label.',
      'DB → DB may be ETL/replication; make the intent clear on the label.',
    );
  }

  if (MESSAGING.has(fromType) && MESSAGING.has(toType)) {
    return assess(
      'warn',
      'Fila → fila costuma indicar topologia confusa (use um broker claro).',
      'Queue → queue often signals a confusing topology (prefer one clear broker).',
    );
  }

  if (CACHES.has(fromType) && CACHES.has(toType) && fromType === toType) {
    return assess(
      'warn',
      'Mesmo tipo de cache em cadeia raramente é necessário no desenho inicial.',
      'Chaining the same cache type is rarely needed in an initial design.',
    );
  }

  return assess('ok', 'Ligação compatível com fluxos típicos.', 'Link fits typical request flows.');
}
