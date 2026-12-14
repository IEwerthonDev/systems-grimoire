import type { FindingCode } from '../schema/architecture-graph';
import type { Locale } from '../schema/problem';

/**
 * Human texts of the judge (AD-133): every rule and finding has a title, a why with a number and a fix, in
 * PT and EN. The player never sees a rule id ("url shortener · store without cache").
 */
export interface FindingText {
  title: string;
  why: string;
  fix: string;
}

export type BilingualText = Record<Locale, FindingText>;

const tx = (pt: FindingText, en: FindingText): BilingualText => ({ 'pt-BR': pt, en });

/** Anti-patterns and config rules of the sheets, by `messageKey`. */
export const RULE_TEXTS: Readonly<Record<string, BilingualText>> = {
  // F1
  'url_shortener.store_without_cache': tx(
    { title: 'Toda leitura vai ao banco', why: '91\u00a0% das 12.800 req/s são leituras do mesmo link; sem cache, ~11.600 leituras/s batem no banco, que já gasta a capacidade com 1.160 escritas/s.', fix: 'Ponha um Cache entre o App Server e o banco (cache-aside) com acerto de 80\u00a0% ou mais.' },
    { title: 'Every read goes to the database', why: '91% of the 12,800 req/s read the same links; with no cache ~11,600 reads/s hit the database, already busy with 1,160 writes/s.', fix: 'Put a Cache between the App Server and the database (cache-aside) with an 80%+ hit rate.' },
  ),
  'url_shortener.hit_rate_too_low': tx(
    { title: 'Cache pequeno demais para os links lidos', why: 'Com acerto abaixo de 80\u00a0%, mais de 2.300 leituras/s ainda caem no banco: o cache custa e quase não alivia.', fix: 'Aumente a memória ou o TTL do cache até o acerto passar de 80\u00a0% (4 GB de fábrica já passam).' },
    { title: 'Cache too small for the links being read', why: 'Below an 80% hit rate more than 2,300 reads/s still reach the database: the cache costs money and barely helps.', fix: 'Raise the cache memory or TTL until the hit rate clears 80% (the stock 4 GB already does).' },
  ),
  // F2
  'rate_limiter.no_shared_counter': tx(
    { title: 'Limitador sem contador compartilhado', why: 'Com várias réplicas, cada uma conta sozinha: um cliente com limite de 100/s passa 100 × N réplicas por segundo.', fix: 'Ligue o Rate Limiter direto a um Cache que guarde o contador de todas as réplicas (incremento atômico).' },
    { title: 'Rate limiter without a shared counter', why: 'With several replicas each one counts alone: a client limited to 100/s gets through 100 × N replicas per second.', fix: 'Connect the Rate Limiter straight to a Cache that holds the counter for every replica (atomic increment).' },
  ),
  'rate_limiter.limiter_off_path': tx(
    { title: 'Há caminho até o App Server que pula o limitador', why: 'Basta um caminho sem o Rate Limiter para os robôs mandarem os 15.000 req/s de excesso direto ao App Server.', fix: 'Faça todo caminho do cliente até o App Server passar pelo Rate Limiter; tire a seta que pula ele.' },
    { title: 'A path to the App Server skips the limiter', why: 'One path without the Rate Limiter is enough for bots to send the 15,000 req/s of excess straight to the App Server.', fix: 'Route every path from the client to the App Server through the Rate Limiter; remove the arrow that skips it.' },
  ),
  // M1
  'chat.no_persistent_connection': tx(
    { title: 'Sem conexão aberta para entregar mensagens', why: 'Com 5 a 10 milhões de usuários online, polling a cada segundo vira milhões de req/s vazias só para perguntar "tem mensagem?".', fix: 'Use um WebSocket Gateway: a conexão fica aberta e o servidor empurra a mensagem.' },
    { title: 'No open connection to deliver messages', why: 'With 5–10 million users online, polling every second becomes millions of empty req/s just to ask "any message?".', fix: 'Use a WebSocket Gateway: the connection stays open and the server pushes the message.' },
  ),
  'chat.pubsub_off_route': tx(
    { title: 'Pub/Sub não entrega a nenhum gateway', why: 'Com 2 ou mais gateways, quem manda e quem recebe quase sempre estão em gateways diferentes; sem Pub/Sub → gateway, a mensagem fica presa no de quem mandou.', fix: 'Ligue o Pub/Sub aos WebSocket Gateways para ele levar a mensagem ao gateway do destinatário.' },
    { title: 'Pub/Sub delivers to no gateway', why: 'With 2 or more gateways, sender and receiver almost always sit on different ones; without Pub/Sub → gateway the message is stuck on the sender\'s.', fix: 'Connect the Pub/Sub to the WebSocket Gateways so it carries the message to the recipient\'s gateway.' },
  ),
  'chat.history_in_sql': tx(
    { title: 'Histórico de conversa num banco relacional', why: '~23.000 mensagens/s e ~150 TB por ano: um SQL partido à mão vira gargalo de escrita e de espaço.', fix: 'Guarde o histórico num NoSQL de colunas largas, partido por conversa.' },
    { title: 'Chat history in a relational database', why: '~23,000 messages/s and ~150 TB a year: a hand-sharded SQL becomes the write and storage bottleneck.', fix: 'Keep the history in a wide-column NoSQL store, partitioned by conversation.' },
  ),
  'chat.history_unpartitioned': tx(
    { title: 'Histórico em uma partição só', why: '~400 GB por dia numa partição: as escritas de todas as conversas disputam o mesmo nó.', fix: 'Dê 2 partições ou mais ao NoSQL do histórico, com a conversa como chave.' },
    { title: 'History in a single partition', why: '~400 GB a day in one partition: writes from every conversation fight over the same node.', fix: 'Give the history NoSQL 2 or more partitions, keyed by conversation.' },
  ),
  // M2
  'feed.sync_fan_out': tx(
    { title: 'Fan-out feito na hora do post', why: 'Cada post vai para ~100 timelines: 6.000 posts/s viram 600.000 escritas/s dentro da requisição de quem publicou.', fix: 'Publique o post numa fila (Message Queue ou Event Log) e deixe Workers espalharem nas timelines.' },
    { title: 'Fan-out done inside the post request', why: 'Each post goes to ~100 timelines: 6,000 posts/s become 600,000 writes/s inside the poster\'s request.', fix: 'Put the post on a queue (Message Queue or Event Log) and let Workers spread it to the timelines.' },
  ),
  'feed.queue_without_consumer': tx(
    { title: 'Fila sem consumidor', why: 'Nada lê da fila: os 6.000 posts/s se acumulam e nenhuma timeline é atualizada.', fix: 'Ligue a fila a um Worker que leia os posts e escreva nas timelines.' },
    { title: 'Queue with no consumer', why: 'Nothing reads the queue: the 6,000 posts/s pile up and no timeline is updated.', fix: 'Connect the queue to a Worker that reads the posts and writes the timelines.' },
  ),
  'feed.timeline_hit_rate': tx(
    { title: 'Cache de timeline com acerto baixo', why: 'São 300.000 leituras de timeline/s; abaixo de 85\u00a0% de acerto, mais de 45.000/s vão ao banco.', fix: 'Aumente a memória do cache de timelines até o acerto passar de 85\u00a0%.' },
    { title: 'Timeline cache hit rate too low', why: 'There are 300,000 timeline reads/s; below an 85% hit rate more than 45,000/s go to the database.', fix: 'Raise the timeline cache memory until the hit rate clears 85%.' },
  ),
  // D1
  'delivery.positions_in_sql': tx(
    { title: 'Posições das caravanas indo para o SQL', why: '~25.000 posições/s pediriam ~20 primários SQL; cada posição vale 4 s e só a última importa.', fix: 'Mande as posições do WebSocket Gateway para um Cache (índice geográfico), sem passar pelo SQL.' },
    { title: 'Driver positions going into SQL', why: '~25,000 positions/s would need ~20 SQL primaries; each position is worth 4 s and only the latest matters.', fix: 'Send positions from the WebSocket Gateway to a Cache (geo index), never through SQL.' },
  ),
  'delivery.no_persistent_connection': tx(
    { title: 'Sem conexão aberta com as caravanas', why: '100 mil caravanas mandando posição a cada 4 s por HTTP: 25.000 conexões novas por segundo só de handshake.', fix: 'Use um WebSocket Gateway para manter as conexões abertas.' },
    { title: 'No open connection to the drivers', why: '100k drivers sending a position every 4 s over HTTP: 25,000 new connections a second just in handshakes.', fix: 'Use a WebSocket Gateway to keep the connections open.' },
  ),
  'delivery.durable_queue': tx(
    { title: 'Fila do pagamento em memória', why: '~300 pedidos/s no almoço: se o nó da fila reinicia, os eventos de cobrança em memória somem — pedido entregue e nunca cobrado, ou cobrado 2 vezes no replay.', fix: 'Use durabilidade em disco (e fator de replicação 3) na fila ou no Event Log dos eventos de pagamento.' },
    { title: 'Payment queue in memory', why: '~300 orders/s at lunch: if the queue node restarts, in-memory charge events vanish — an order delivered and never charged, or charged twice on replay.', fix: 'Use disk durability (and replication factor 3) on the queue or Event Log that carries payment events.' },
  ),
  // Archive
  'pastebin.paste_in_sql': tx(
    { title: 'Conteúdo dos pastes dentro do SQL', why: 'Textos de até 10 MB em linhas do banco enchem o disco e deixam cada leitura pesada.', fix: 'Guarde o texto num Object Storage e deixe no banco só os metadados.' },
    { title: 'Paste content inside SQL', why: 'Texts up to 10 MB as database rows fill the disk and make every read heavy.', fix: 'Keep the text in Object Storage and only the metadata in the database.' },
  ),
  'pastebin.hit_rate_too_low': tx(
    { title: 'Cache com acerto abaixo de 80\u00a0%', why: 'Com menos de 80\u00a0% de acerto, 1 em cada 5 leituras ainda vai ao armazenamento.', fix: 'Aumente memória ou TTL do cache até passar de 80\u00a0%.' },
    { title: 'Cache hit rate below 80%', why: 'Under an 80% hit rate, 1 in 5 reads still goes to storage.', fix: 'Raise the cache memory or TTL until it clears 80%.' },
  ),
  'unique_id_gen.auto_increment_db': tx(
    { title: 'ID gerado pelo auto-incremento do banco', why: 'Um contador só no banco é um ponto único e limita a geração ao que 1 primário escreve (~1.200/s).', fix: 'Gere IDs nos servidores (Snowflake: tempo + máquina + sequência), sem ir ao banco.' },
    { title: 'IDs from the database auto-increment', why: 'One counter in the database is a single point of failure and caps generation at what 1 primary writes (~1,200/s).', fix: 'Generate IDs on the servers (Snowflake: time + machine + sequence), with no database round trip.' },
  ),
  'distributed_cache.single_node': tx(
    { title: 'Cache em um nó só', why: 'Um nó só guarda toda a memória e cai junto: 100\u00a0% dos acertos somem numa falha.', fix: 'Distribua o cache em vários nós (hash consistente) atrás de um balanceador.' },
    { title: 'Cache on a single node', why: 'One node holds all the memory and fails with it: 100% of the hits vanish in one failure.', fix: 'Spread the cache over several nodes (consistent hashing) behind a load balancer.' },
  ),
  'distributed_cache.hit_rate_too_low': tx(
    { title: 'Cache com acerto abaixo de 95\u00a0%', why: 'Um cache distribuído existe para segurar a leitura; abaixo de 95\u00a0%, o banco de trás recebe mais que o dobro do esperado.', fix: 'Aumente memória ou TTL até o acerto passar de 95\u00a0%.' },
    { title: 'Cache hit rate below 95%', why: 'A distributed cache exists to absorb reads; below 95% the database behind it gets more than twice the expected load.', fix: 'Raise memory or TTL until the hit rate clears 95%.' },
  ),
  'notification_system.sync_delivery': tx(
    { title: 'Notificação enviada dentro da requisição', why: 'Provedores externos levam 100–500 ms e falham; enviar na hora segura a requisição e perde o aviso numa falha.', fix: 'Coloque os envios numa Message Queue e deixe workers entregarem com retentativa.' },
    { title: 'Notification sent inside the request', why: 'External providers take 100–500 ms and fail; sending inline holds the request and loses the notice on failure.', fix: 'Put sends on a Message Queue and let workers deliver them with retries.' },
  ),
  'notification_system.mq_not_durable': tx(
    { title: 'Fila de notificações em memória', why: 'Se a fila reinicia, 100\u00a0% das notificações pendentes somem sem aviso.', fix: 'Use durabilidade em disco na fila.' },
    { title: 'Notification queue in memory', why: 'If the queue restarts, 100% of pending notifications are lost silently.', fix: 'Use disk durability on the queue.' },
  ),
  'key_value_store.single_node': tx(
    { title: 'Armazenamento chave-valor em um nó só', why: 'Um nó segura 100\u00a0% dos dados e das requisições: uma falha derruba tudo.', fix: 'Particione as chaves em vários nós com réplicas, atrás de um balanceador.' },
    { title: 'Key-value store on a single node', why: 'One node holds 100% of the data and requests: one failure takes everything down.', fix: 'Partition keys over several nodes with replicas, behind a load balancer.' },
  ),
  'key_value_store.sql_as_primary': tx(
    { title: 'SQL como armazenamento chave-valor', why: 'Leitura e escrita por chave não usam junções nem transações, e o SQL escala a escrita com 1 primário por partição.', fix: 'Use um NoSQL chave-valor particionado como armazenamento principal.' },
    { title: 'SQL as the key-value store', why: 'Reads and writes by key use no joins or transactions, and SQL scales writes with 1 primary per partition.', fix: 'Use a partitioned key-value NoSQL store as the primary store.' },
  ),
  'youtube.origin_without_cdn': tx(
    { title: 'Vídeo servido direto da origem', why: 'Vídeo é ~95\u00a0% do tráfego; sem CDN, cada play atravessa o mundo até o Object Storage.', fix: 'Ponha uma CDN na frente do Object Storage.' },
    { title: 'Video served straight from the origin', why: 'Video is ~95% of the traffic; with no CDN every play crosses the world to Object Storage.', fix: 'Put a CDN in front of Object Storage.' },
  ),
  'youtube.sync_transcode': tx(
    { title: 'Transcodificação dentro do upload', why: 'Transcodificar 1 minuto de vídeo leva minutos; feito na requisição, o upload estoura o tempo.', fix: 'Coloque o trabalho numa fila e deixe Workers transcodificarem.' },
    { title: 'Transcoding inside the upload', why: 'Transcoding 1 minute of video takes minutes; inside the request the upload times out.', fix: 'Queue the work and let Workers transcode.' },
  ),
  'youtube.cdn_hit_rate_too_low': tx(
    { title: 'CDN com acerto abaixo de 90\u00a0%', why: 'Abaixo de 90\u00a0%, mais de 1 em 10 plays volta à origem, que não aguenta o volume de vídeo.', fix: 'Aumente o TTL da CDN até o acerto passar de 90\u00a0%.' },
    { title: 'CDN hit rate below 90%', why: 'Below 90%, more than 1 in 10 plays goes back to the origin, which cannot take the video volume.', fix: 'Raise the CDN TTL until the hit rate clears 90%.' },
  ),
  'ticketmaster.no_waiting_room': tx(
    { title: 'Sem sala de espera na abertura das vendas', why: 'Na abertura chegam ~1 milhão de pessoas por segundo atrás de alguns milhares de ingressos; sem fila, o banco recebe tudo junto.', fix: 'Ponha uma Message Queue como sala de espera e libere a compra em lotes.' },
    { title: 'No waiting room at the on-sale', why: 'At the on-sale ~1 million people per second chase a few thousand tickets; with no queue the database gets them all at once.', fix: 'Use a Message Queue as a waiting room and let buyers in by batches.' },
  ),
  'ticketmaster.shard_count_too_low': tx(
    { title: 'Banco de reservas em uma partição', why: 'Todas as reservas disputam 1 primário: o limite de escrita dele vira o limite de venda.', fix: 'Dê 2 partições ou mais ao banco de reservas (por evento).' },
    { title: 'Booking database in one partition', why: 'Every booking fights over 1 primary: its write limit becomes the sales limit.', fix: 'Give the booking database 2 or more partitions (by event).' },
  ),
  'ticketmaster.mq_not_durable': tx(
    { title: 'Sala de espera em memória', why: 'Se a fila reinicia, 100\u00a0% de quem esperava perde o lugar e volta para o fim.', fix: 'Use durabilidade em disco na fila.' },
    { title: 'Waiting room in memory', why: 'If the queue restarts, 100% of the people waiting lose their place.', fix: 'Use disk durability on the queue.' },
  ),
  'stripe_payments.no_idempotency_queue': tx(
    { title: 'Cobrança sem fila e sem idempotência', why: 'Uma retentativa do cliente sem chave de idempotência cobra 2 vezes.', fix: 'Passe as cobranças por uma Message Queue com chave de idempotência por pedido.' },
    { title: 'Charges with no queue and no idempotency', why: 'One client retry without an idempotency key charges 2 times.', fix: 'Send charges through a Message Queue with an idempotency key per order.' },
  ),
  'stripe_payments.no_durable_ledger': tx(
    { title: 'Sem livro-razão durável', why: 'Dinheiro precisa de 1 registro transacional por movimento; sem SQL, não há como conciliar.', fix: 'Guarde o livro-razão num banco SQL com transações.' },
    { title: 'No durable ledger', why: 'Money needs 1 transactional record per movement; without SQL there is nothing to reconcile.', fix: 'Keep the ledger in a SQL database with transactions.' },
  ),
  'stripe_payments.mq_not_durable': tx(
    { title: 'Fila de pagamentos em memória', why: 'Se a fila reinicia, 100\u00a0% das cobranças pendentes somem.', fix: 'Use durabilidade em disco na fila.' },
    { title: 'Payment queue in memory', why: 'If the queue restarts, 100% of pending charges are lost.', fix: 'Use disk durability on the queue.' },
  ),
  'stripe_payments.shard_count_too_low': tx(
    { title: 'Livro-razão em uma partição', why: 'Todas as transações disputam 1 primário; o pico de pagamentos para nele.', fix: 'Dê 2 partições ou mais ao banco (por conta).' },
    { title: 'Ledger in one partition', why: 'Every transaction fights over 1 primary; the payment peak stops there.', fix: 'Give the database 2 or more partitions (by account).' },
  ),
  'zoom_conference.no_sfu': tx(
    { title: 'Sem servidor de mídia (SFU)', why: 'Numa chamada de N pessoas, malha ponto a ponto manda N − 1 vídeos por participante; com 10, são 90 fluxos.', fix: 'Use um Media Server (SFU): cada um envia 1 fluxo e recebe os outros dele.' },
    { title: 'No media server (SFU)', why: 'In an N-person call a peer mesh sends N − 1 videos per participant; with 10 that is 90 streams.', fix: 'Use a Media Server (SFU): each one sends 1 stream and receives the others from it.' },
  ),
  'zoom_conference.no_signaling': tx(
    { title: 'Sem servidor de sinalização', why: 'Sem sinalização, os participantes não trocam ofertas nem candidatos: 0 chamadas começam.', fix: 'Adicione um Signaling Server para o aperto de mão da chamada.' },
    { title: 'No signaling server', why: 'Without signaling participants exchange no offers or candidates: 0 calls start.', fix: 'Add a Signaling Server for the call handshake.' },
  ),
  'zoom_conference.no_turn': tx(
    { title: 'Sem TURN para atravessar NAT', why: 'Uns 10–20\u00a0% dos usuários atrás de NAT restritivo não conectam sem relay.', fix: 'Adicione um TURN Server como relay.' },
    { title: 'No TURN to cross NAT', why: 'About 10–20% of users behind strict NAT cannot connect without a relay.', fix: 'Add a TURN Server as a relay.' },
  ),
  'zoom_conference.ws_fanout_too_low': tx(
    { title: 'Gateway com fan-out abaixo de 5.000', why: 'Eventos de sala vão para milhares de conexões; abaixo de 5.000 por envio, o gateway fatia e atrasa.', fix: 'Suba o limite de fan-out do WebSocket Gateway para 5.000 ou mais.' },
    { title: 'Gateway fan-out below 5,000', why: 'Room events go to thousands of connections; below 5,000 per send the gateway splits and lags.', fix: 'Raise the WebSocket Gateway fan-out limit to 5,000 or more.' },
  ),
};

/** Findings of `analyzeTopology` (AD-031/AD-130), by code. */
export const FINDING_TEXTS: Readonly<Record<FindingCode, BilingualText>> = {
  SPOF: tx(
    { title: 'Ponto único de falha', why: 'Uma peça com 1 cópia no caminho derruba 100\u00a0% das requisições quando reinicia.', fix: 'Dê 2 réplicas ou mais à peça (ou fator de replicação 2+ no banco).' },
    { title: 'Single point of failure', why: 'A piece with 1 copy on the path takes down 100% of requests when it restarts.', fix: 'Give the piece 2 or more replicas (or a replication factor of 2+ on the database).' },
  ),
  MISSING_CACHE: tx(
    { title: 'Leitura pesada sem cache', why: 'Com 70\u00a0% ou mais de leituras, cada leitura extra no banco custa capacidade que a escrita precisa.', fix: 'Ponha um Cache no caminho até o banco.' },
    { title: 'Read-heavy load with no cache', why: 'With 70%+ reads, each extra read on the database costs capacity the writes need.', fix: 'Put a Cache on the path to the database.' },
  ),
  MISSING_MQ: tx(
    { title: 'Escrita síncrona num banco sob pressão', why: 'O banco escrito na requisição já passa de ~80\u00a0% de uso; cada pico vira erro para o usuário.', fix: 'Passe as escritas por uma fila e deixe Workers gravarem no ritmo do banco.' },
    { title: 'Synchronous writes into a stressed database', why: 'The database written inside the request is already above ~80% utilization; every peak becomes a user-facing error.', fix: 'Send writes through a queue and let Workers write at the database\'s pace.' },
  ),
  NO_LB: tx(
    { title: 'Réplicas sem balanceador', why: 'Com 2 ou mais réplicas e nenhum balanceador, todo o tráfego cai numa só.', fix: 'Ponha um Load Balancer ou API Gateway na frente das réplicas.' },
    { title: 'Replicas with no load balancer', why: 'With 2+ replicas and no balancer, all traffic lands on one.', fix: 'Put a Load Balancer or API Gateway in front of the replicas.' },
  ),
  SINGLE_PRIMARY: tx(
    { title: 'Primário único com meta de 99,9\u00a0%', why: 'Um primário com fator de replicação 1 fica fora durante toda a falha: 99,9\u00a0% permite só ~43 min por mês.', fix: 'Use fator de replicação 2 ou mais.' },
    { title: 'Single primary with a 99.9% target', why: 'A primary with replication factor 1 is down for the whole failure: 99.9% allows only ~43 min a month.', fix: 'Use a replication factor of 2 or more.' },
  ),
  CACHE_OFF_PATH: tx(
    { title: 'Cache fora do caminho', why: 'Nenhuma requisição passa pelo cache antes do banco: ele custa e acerta 0\u00a0%.', fix: 'Ligue o cache entre o serviço e o banco.' },
    { title: 'Cache off the path', why: 'No request goes through the cache before the database: it costs money and hits 0%.', fix: 'Connect the cache between the service and the database.' },
  ),
  CONSISTENCY_RISK: tx(
    { title: 'Risco de consistência', why: 'Consistência fraca com meta de 99,9\u00a0% ou mais pode servir dado velho em parte das leituras.', fix: 'Use quórum na escrita e na leitura, ou aceite e explique o dado velho.' },
    { title: 'Consistency risk', why: 'Weak consistency with a 99.9%+ availability target may serve stale data on part of the reads.', fix: 'Use quorum on writes and reads, or accept and explain the stale data.' },
  ),
  BOTTLENECK: tx(
    { title: 'Peça acima da capacidade', why: 'A peça recebe mais req/s do que atende (uso acima de 100\u00a0%): fila e erro.', fix: 'Dê réplicas ou partições, ou tire tráfego dela com cache ou fila.' },
    { title: 'Piece over capacity', why: 'The piece gets more req/s than it serves (utilization above 100%): queueing and errors.', fix: 'Give it replicas or partitions, or take traffic off it with a cache or a queue.' },
  ),
  OVERPROVISION: tx(
    { title: 'Peças caras para pouca carga', why: 'Abaixo de 100 req/s, CDN + busca + log de eventos custam mais do que resolvem.', fix: 'Tire o que não carrega carga.' },
    { title: 'Expensive pieces for little load', why: 'Under 100 req/s, CDN + search + event log cost more than they solve.', fix: 'Remove what carries no load.' },
  ),
  HOT_PARTITION: tx(
    { title: 'Partição quente', why: 'Com 40\u00a0% ou mais da carga numa chave, uma partição satura enquanto as outras sobram.', fix: 'Espalhe a chave quente (sufixo aleatório) ou ponha cache na frente.' },
    { title: 'Hot partition', why: 'With 40%+ of the load on one key, one partition saturates while the others idle.', fix: 'Spread the hot key (random suffix) or put a cache in front.' },
  ),
  QUEUE_BACKLOG: tx(
    { title: 'Peça perto do limite', why: 'Acima de ~80\u00a0% de uso a fila interna cresce e a latência sobe antes da queda.', fix: 'Dê folga: mais réplicas, ou menos tráfego chegando.' },
    { title: 'Piece near its limit', why: 'Above ~80% utilization the internal queue grows and latency rises before collapse.', fix: 'Add headroom: more replicas, or less traffic arriving.' },
  ),
  UNREACHABLE: tx(
    { title: 'Peças que nenhum cliente alcança', why: 'Seguindo as setas, o cliente nunca chega a elas: 0 req/s de trabalho e custo cheio.', fix: 'Ligue-as num caminho da requisição ou tire-as.' },
    { title: 'Pieces no client reaches', why: 'Following the arrows the client never gets there: 0 req/s of work at full cost.', fix: 'Connect them on a request path or remove them.' },
  ),
  NO_SINK: tx(
    { title: 'O cliente não chega a nenhum armazenamento', why: 'Seguindo as setas, nenhuma requisição chega a banco, cache ou fila: 100\u00a0% falham.', fix: 'Desenhe as setas no sentido da requisição: Cliente → entrada → serviço → banco ou cache.' },
    { title: 'The client reaches no storage', why: 'Following the arrows no request reaches a database, cache or queue: 100% fail.', fix: 'Draw the arrows in the direction of the request: Client → entry → service → database or cache.' },
  ),
  WRITE_TO_READ_REPLICA: tx(
    { title: 'Escrita mandada para réplica só de leitura', why: 'Réplica copia o primário e não aceita escrita: 100\u00a0% das escritas desse serviço falham.', fix: 'Ligue o serviço a um primário (leitura e escrita) e deixe a réplica para leituras.' },
    { title: 'Writes sent to a read-only replica', why: 'A replica copies the primary and accepts no writes: 100% of this service\'s writes fail.', fix: 'Connect the service to a primary (read-write) and keep the replica for reads.' },
  ),
  GAME_SESSION_MISROUTE: tx(
    { title: 'Balanceador sem afinidade na frente do servidor de jogo', why: 'A partida vive na memória de uma réplica só. Espalhando as entradas sem saber a partida, com 4 réplicas 75\u00a0% delas caem num servidor que não tem a partida e falham. IP hash prende o jogador, não a partida.', fix: 'Use o algoritmo Por sessão (matchmaker) no Load Balancer, ou deixe o cliente falar direto com o servidor que o matchmaker devolveu.' },
    { title: 'Balancer with no affinity in front of the game server', why: 'A match lives in the memory of one replica. Spreading inputs without knowing the match, with 4 replicas 75% of them land on a server that does not hold the match and fail. IP hash pins the player, not the match.', fix: 'Use the By session (matchmaker) algorithm on the Load Balancer, or let the client talk straight to the server the matchmaker handed out.' },
  ),
  DUAL_WRITE: tx(
    { title: 'Grava no banco e publica na fila em dois passos', why: 'São 2 operações sem transação comum: se a fila cai depois do commit, o evento some; se o banco falha depois da publicação, sai um evento de um pedido que não existe.', fix: 'O serviço grava o pedido e o evento na mesma transação; um Outbox Relay lê o banco e publica na fila.' },
    { title: 'Writes the database and publishes to the queue in two steps', why: 'They are 2 operations with no shared transaction: if the queue fails after the commit the event is lost; if the database fails after publishing, an event goes out for an order that does not exist.', fix: 'The service writes the order and the event in the same transaction; an Outbox Relay reads the database and publishes to the queue.' },
  ),
  QUEUE_LAG: tx(
    { title: 'Fila acumulando', why: 'Os consumidores já puxam a 100\u00a0% do ritmo e chega mais do que eles drenam: nada é recusado, mas o lag cresce a cada segundo e cada mensagem espera mais.', fix: 'Dê réplicas ou concorrência aos consumidores (num tópico do Event Log, partições também), até drenarem o que chega.' },
    { title: 'Queue backing up', why: 'The consumers already pull at 100% of their pace and more arrives than they drain: nothing is refused, but the lag grows every second and every message waits longer.', fix: 'Give the consumers more replicas or concurrency (on an Event Log topic, partitions too) until they drain what arrives.' },
  ),
  SYNC_THROUGH_QUEUE: tx(
    { title: 'Leitura esperando na fila', why: 'Quem pede uma resposta espera a fila andar e o consumidor processar: 30 s de lag na fila são 30 s a mais para o usuário.', fix: 'Deixe a fila para trabalho que pode terminar depois; leve as leituras direto a um serviço ou cache.' },
    { title: 'Reads waiting in a queue', why: 'Whoever asks for an answer waits for the queue to move and the consumer to process it: 30 s of queue lag is 30 s more for the user.', fix: 'Keep the queue for work that may finish later; send reads straight to a service or a cache.' },
  ),
  DUPLICATE_WRITES: tx(
    { title: 'Retentativa grava de novo', why: 'Retry do gateway e reentrega da fila fazem a mesma escrita chegar 2 vezes; sem chave, o serviço não sabe que já gravou e grava (ou cobra) de novo. Fila de erro não evita isso.', fix: 'Ligue a Idempotência (Idempotency-Key) em quem grava: a mesma chave devolve a resposta salva em vez de gravar outra vez.' },
    { title: 'A retry writes again', why: 'Gateway retries and queue redeliveries make the same write arrive 2 times; with no key the service cannot tell it already wrote, so it writes (or charges) again. A dead-letter queue does not stop this.', fix: 'Turn on Idempotency (Idempotency-Key) where the write happens: the same key returns the saved response instead of writing again.' },
  ),
};

/** What each expected piece is for, said to the player when it is missing (AD-133). */
export const COMPONENT_PURPOSE: Readonly<Record<string, Record<Locale, string>>> = {
  client_web: { 'pt-BR': 'é onde toda requisição começa', en: 'is where every request starts' },
  client_mobile: { 'pt-BR': 'é onde toda requisição começa', en: 'is where every request starts' },
  load_balancer: { 'pt-BR': 'divide o tráfego entre réplicas e tira do ar a que cai', en: 'spreads traffic over replicas and drops the one that fails' },
  api_gateway: { 'pt-BR': 'é a porta única: autentica, limita e roteia', en: 'is the single door: it authenticates, limits and routes' },
  app_server: { 'pt-BR': 'roda a lógica da requisição', en: 'runs the request logic' },
  microservice: { 'pt-BR': 'isola uma parte da lógica que escala sozinha', en: 'isolates a part of the logic that scales on its own' },
  cache_redis: { 'pt-BR': 'responde da memória o que é lido de novo e de novo', en: 'answers from memory what is read again and again' },
  cdn: { 'pt-BR': 'entrega conteúdo pesado perto do usuário', en: 'serves heavy content close to the user' },
  sql_db: { 'pt-BR': 'guarda dados com transação', en: 'keeps data with transactions' },
  nosql_db: { 'pt-BR': 'guarda muitos dados particionados por chave', en: 'keeps lots of data partitioned by key' },
  metadata_db: { 'pt-BR': 'guarda os metadados dos objetos', en: 'keeps the objects\' metadata' },
  object_storage: { 'pt-BR': 'guarda arquivos grandes barato', en: 'keeps large files cheaply' },
  message_queue: { 'pt-BR': 'segura o trabalho para depois e absorve picos', en: 'holds work for later and absorbs peaks' },
  kafka: { 'pt-BR': 'guarda o fluxo de eventos em ordem, por partição', en: 'keeps the event stream in order, per partition' },
  pub_sub: { 'pt-BR': 'entrega uma mensagem a todos os inscritos', en: 'delivers one message to every subscriber' },
  worker: { 'pt-BR': 'consome a fila fora da requisição', en: 'consumes the queue outside the request' },
  outbox_relay: { 'pt-BR': 'publica na fila o que o banco gravou, sem dual write', en: 'publishes to the queue what the database stored, with no dual write' },
  websocket_gateway: { 'pt-BR': 'mantém conexões abertas para empurrar mensagens', en: 'keeps connections open to push messages' },
  game_server: { 'pt-BR': 'simula cada partida na memória, a N ticks por segundo', en: 'simulates each match in memory, N ticks per second' },
  rate_limiter: { 'pt-BR': 'corta o excesso de cada cliente com 429', en: 'cuts each client\'s excess with a 429' },
  search_engine: { 'pt-BR': 'busca por texto e proximidade', en: 'searches by text and proximity' },
  ml_service: { 'pt-BR': 'calcula ranking e recomendação', en: 'computes ranking and recommendations' },
  consensus_service: { 'pt-BR': 'coordena líder e trava entre nós', en: 'coordinates leaders and locks across nodes' },
  media_server: { 'pt-BR': 'repassa áudio e vídeo da chamada (SFU)', en: 'relays the call\'s audio and video (SFU)' },
  signaling_server: { 'pt-BR': 'faz o aperto de mão da chamada', en: 'does the call handshake' },
  turn_server: { 'pt-BR': 'faz relay para quem está atrás de NAT', en: 'relays for users behind NAT' },
};

export function ruleText(messageKey: string, locale: Locale): FindingText | null {
  return RULE_TEXTS[messageKey]?.[locale] ?? null;
}

export function findingText(code: FindingCode, locale: Locale): FindingText {
  return FINDING_TEXTS[code][locale];
}

export function componentPurpose(type: string, locale: Locale): string | null {
  return COMPONENT_PURPOSE[type]?.[locale] ?? null;
}
