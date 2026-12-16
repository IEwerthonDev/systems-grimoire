import type { ArchitectureGraph } from '../../schema/architecture-graph';
import type { ProblemDefinition } from '../../schema/problem';
import type { Mission, Predicate } from '../types';
import { MOBILE_RADIO_RTT_MS } from '../../simulation/component-profiles';
import { budgetLoad, cache, design, e, hints, n, sql, t } from './kit';

const CLIENT = ['client_web', 'client_mobile'] as const;
const STORE = ['sql_db', 'nosql_db'] as const;

/**
 * capUsd (AD-130): soft cap ≈ 1,25× the great design ($3.617), like the other missions (M-08); up to 30
 * points off, so brute force (37× the cost) cannot PASS while a slightly pricier design loses a few.
 */
export const F1_TARGETS = { p99: 80, availability: 99.9, cheapStarUsd: 3_800, capUsd: 4_500, capMaxPenalty: 30 } as const;
/**
 * AD-159: a phone pays the radio leg (AD-157) on every request, which no design can remove. With a Mobile App in the
 * drawing the p99 target is the same server-side speed plus that leg: 80 + 40 ms. With only the browser, 80 ms.
 */
export const F1_P99_MOBILE = F1_TARGETS.p99 + MOBILE_RADIO_RTT_MS;
const F1_WORKLOAD = { totalRps: 12_800, readRatio: 91 } as const;

/** p99 within 80 ms, or within 80 + the radio leg when a Mobile App sends traffic (AD-159). */
const p99Goal: Predicate = {
  kind: 'any',
  of: [
    { kind: 'metric', metric: 'p99', cmp: 'lte', value: F1_TARGETS.p99 },
    { kind: 'all', of: [{ kind: 'has', type: 'client_mobile' }, { kind: 'metric', metric: 'p99', cmp: 'lte', value: F1_P99_MOBILE }] },
  ],
};
const P99_TEXT_PT = `p99 ≤ ${F1_TARGETS.p99} ms (${F1_P99_MOBILE} ms com Mobile App: o trecho de rádio do celular custa ${MOBILE_RADIO_RTT_MS} ms)`;
export const F1_P99_TEXT_EN = `p99 ≤ ${F1_TARGETS.p99} ms (${F1_P99_MOBILE} ms with a Mobile App: the phone's radio leg costs ${MOBILE_RADIO_RTT_MS} ms)`;

const hold: Predicate = {
  kind: 'all',
  of: [
    { kind: 'metric', metric: 'capacityFactor', cmp: 'gte', value: 1 },
    p99Goal,
    { kind: 'metric', metric: 'availability', cmp: 'gte', value: F1_TARGETS.availability },
  ],
};

const cacheOnReadPath: Predicate = {
  kind: 'all',
  of: [
    { kind: 'has', type: 'cache_redis' },
    { kind: 'noFinding', code: 'CACHE_OFF_PATH' },
    { kind: 'config', type: 'cache_redis', field: 'hitRate', cmp: 'gte', value: 80 },
  ],
};

export const F1_FIXTURES: Record<'bad' | 'ok' | 'great', ArchitectureGraph> = {
  bad: design(
    [n('client', 'client_web', 1, undefined, 'Web'), n('app', 'app_server', 1, undefined, 'App Server'), n('db', 'sql_db', 1, sql(), 'SQL')],
    [e('client', 'app'), e('app', 'db')],
  ),
  ok: design(
    [
      n('client', 'client_web', 1, undefined, 'Web'),
      n('lb', 'load_balancer', 1, undefined, 'Load Balancer'),
      n('app', 'app_server', 10, undefined, 'App Server'),
      n('db', 'sql_db', 1, sql(3, 3), 'SQL'),
    ],
    [e('client', 'lb'), e('lb', 'app'), e('app', 'db')],
  ),
  great: design(
    [
      n('client', 'client_web', 1, undefined, 'Web'),
      n('lb', 'load_balancer', 2, undefined, 'Load Balancer'),
      n('app', 'app_server', 9, undefined, 'App Server'),
      n('cache', 'cache_redis', 2, cache(8), 'Cache'),
      n('db', 'sql_db', 1, sql(2, 3), 'SQL'),
    ],
    [e('client', 'lb'), e('lb', 'app'), e('app', 'cache'), e('app', 'db')],
  ),
};

export const F1_PROBLEM: ProblemDefinition = {
  id: 'url-shortener',
  costBudget: { monthlyUsd: F1_TARGETS.capUsd, enforcement: 'soft', workload: budgetLoad(F1_WORKLOAD), maxPenalty: F1_TARGETS.capMaxPenalty },
  company: 'Escriba do Reino',
  title: 'Encurtador de links',
  difficulty: 'easy',
  description:
    'Sou o Escriba do reino. Os endereços dos pergaminhos são enormes e ninguém consegue repassá-los. Quero transformar cada um num selo curto que leve ao endereço original, e rápido, mesmo quando um link corre o reino inteiro.',
  metrics: { dau: 100_000_000, readRps: 11_648, writeRps: 1_152, readWriteRatio: '10:1', storageGb: 90_000 },
  constraints: [
    '100 milhões de links novos por dia, cada um lido ~10 vezes',
    `Redirecionamento com ${P99_TEXT_PT}`,
    'Disponibilidade ≥ 99,9\u00a0%',
    'Código curto com no máximo 7 caracteres, sem colisão',
    'Links guardados por 5 anos (~90 TB)',
  ],
  tags: ['cache', 'read-heavy', 'hashing', 'kv'],
  suggestedRequirements: {
    functional: [
      'Criar um link curto a partir de um endereço longo',
      'Redirecionar o código curto para o endereço original',
      'Validade opcional do link',
    ],
    nonFunctional: [
      '100 milhões de links novos por dia (~1.160 escritas/s)',
      '10 leituras por escrita (~11.600 leituras/s)',
      `Redirecionamento com ${P99_TEXT_PT}`,
      'Disponibilidade ≥ 99,9\u00a0%',
      'Código com no máximo 7 caracteres',
    ],
  },
  isTutorial: true,
  orderInTrack: 1,
  isRecommended: true,
  estimatedMinutes: { study: 20 },
  rubric: {
    expectedComponents: ['client_web|client_mobile', 'load_balancer', 'app_server', 'cache_redis', 'sql_db|nosql_db'],
    criticalPatterns: [
      'Read path goes through a cache before the database (cache-aside or read-through)',
      'Write path persists the code → URL mapping in a partitioned store',
      'Load balancer in front of two or more app server replicas',
      'Short code generated without collisions (base62 of a counter range, or hash with collision check)',
    ],
    commonMistakes: [
      'Hashing the URL and ignoring collisions',
      'One central counter in the database for every code (bottleneck and single point of failure)',
      'Optimising the write path on a 10:1 read-heavy workload',
      'Answering 301 vs 302 without the trade-off (301 lets browsers cache and hides click counts)',
      'Cache drawn off the request path',
    ],
    structuralDepth: 'deep',
    antiPatterns: [
      {
        code: 'store-without-cache',
        requiredAnyOf: ['cache_redis', 'cdn'],
        severity: 'major',
        messageKey: 'url_shortener.store_without_cache',
      },
    ],
    configRules: [
      { code: 'hitRate-too-low', componentType: 'cache_redis', minHitRate: 80, severity: 'major', messageKey: 'url_shortener.hit_rate_too_low' },
    ],
    scaleChecklist: {
      en: [
        '~1,160 writes/s and ~11,600 reads/s (10:1): reads leave from the cache.',
        '~90 TB in 5 years: one database is not enough; partition or use NoSQL.',
      ],
      'pt-BR': [
        '~1.160 escritas/s e ~11.600 leituras/s (10:1): as leituras saem do cache.',
        '~90 TB em 5 anos: um banco só não basta; particione ou use NoSQL.',
      ],
    },
  },
};

export const F1_MISSION: Mission = {
  id: 'url-shortener',
  tier: 'F1',
  client: t('Escriba do Reino', 'Kingdom Scribe'),
  kind: t('Encurtador de links', 'URL shortener'),
  name: t('Atalhos do Escriba', "Scribe's Shortcuts"),
  request: t(
    'Sou o Escriba do reino. Os endereços dos pergaminhos são enormes e ninguém consegue repassá-los. Quero transformar cada um num selo curto que leve ao endereço original, e rápido, mesmo quando um link corre o reino inteiro.',
    "I'm the kingdom's Scribe. Scroll addresses are huge and nobody can pass them on. I want each one turned into a short seal that leads to the original address, and fast, even when a link spreads across the whole kingdom.",
  ),
  teaches: {
    main: t('Cache numa carga de leitura pesada', 'Caching a read-heavy load'),
    support: [
      t('Balanceador na frente', 'A load balancer in front'),
      t('ID curto sem colisão', 'Short IDs without collisions'),
      t('Onde guardar o link', 'Where the link lives'),
    ],
  },
  estimate: [
    {
      id: 'writes',
      prompt: t('100 milhões de links novos por dia. Quantas escritas por segundo?', '100 million new links a day. How many writes per second?'),
      answer: 1_160,
      unit: t('escritas/s', 'writes/s'),
      steps: [
        t('Um dia tem uns 100 mil segundos (86.400).', 'A day has about 100,000 seconds (86,400).'),
        t('100.000.000 ÷ 86.400 ≈ 1.160 escritas por segundo.', '100,000,000 ÷ 86,400 ≈ 1,160 writes per second.'),
      ],
    },
    {
      id: 'reads',
      prompt: t('Cada link é lido 10 vezes mais do que é criado. Quantas leituras por segundo?', 'Each link is read 10 times more than it is created. How many reads per second?'),
      answer: 11_600,
      unit: t('leituras/s', 'reads/s'),
      steps: [
        t('1.160 × 10 = 11.600 leituras por segundo.', '1,160 × 10 = 11,600 reads per second.'),
        t('Com as escritas, a carga da missão fica em ~12.800 RPS, 91\u00a0% leitura.', 'With the writes, the mission load is ~12,800 RPS, 91% reads.'),
      ],
      feedsWorkload: 'totalRps',
    },
    {
      id: 'storage',
      prompt: t('Em 5 anos, com ~500 bytes por link, quanto espaço?', 'In 5 years, at ~500 bytes per link, how much storage?'),
      answer: 90,
      unit: t('TB', 'TB'),
      steps: [
        t('100 milhões × 365 × 5 ≈ 180 bilhões de links.', '100 million × 365 × 5 ≈ 180 billion links.'),
        t('180 bilhões × 500 B ≈ 90 TB: não cabe num banco só, e 1.160 escritas/s já encostam no limite de um primário SQL do jogo (1.200).', '180 billion × 500 B ≈ 90 TB: it does not fit in one database, and 1,160 writes/s already touch the limit of one SQL primary in the game (1,200).'),
        t('Conta extra: 62⁷ ≈ 3,5 trilhões de códigos de 7 caracteres, bem mais que 180 bilhões.', 'Bonus math: 62⁷ ≈ 3.5 trillion 7-character codes, far more than 180 billion.'),
      ],
    },
  ],
  workload: { ...F1_WORKLOAD },
  objective: {
    text: t(
      `Aguentar 12.800 RPS (91\u00a0% leitura) com ${P99_TEXT_PT} e disponibilidade ≥ 99,9\u00a0%.`,
      `Hold 12,800 RPS (91% reads) with ${F1_P99_TEXT_EN} and availability ≥ 99.9%.`,
    ),
    check: hold,
    gauges: [
      { metric: 'capacityFactor', cmp: 'gte', target: 1 },
      { metric: 'p99', cmp: 'lte', target: F1_TARGETS.p99, mobileTarget: F1_P99_MOBILE },
      { metric: 'availability', cmp: 'gte', target: F1_TARGETS.availability },
    ],
  },
  steps: [
    {
      id: 'client',
      title: t('Quem pede', 'Who asks'),
      howToKnow: t('Existe um cliente no canvas.', 'There is a client on the canvas.'),
      teach: t('Cada caixa no canvas é uma runa, uma peça do sistema: arraste uma do Grimório.', 'Each box on the canvas is a rune, one piece of the system: drag one from the Grimoire.'),
      check: { kind: 'has', type: CLIENT },
      live: { text: t('{value} cliente(s) no canvas', '{value} client(s) on the canvas') },
      hints: hints(
        t('Quem vai clicar no link curto?', 'Who is going to click the short link?'),
        t('Escola Cliente, no topo do Grimório.', 'The Client school, at the top of the Grimoire.'),
        t('Um Web Client no canvas é o começo de toda requisição.', 'A Web Client on the canvas is where every request starts.'),
        { school: 'client' },
      ),
    },
    {
      id: 'store',
      title: t('Onde mora o link', 'Where the link lives'),
      howToKnow: t('Cliente chega a um App Server, que guarda o link num banco que aguenta as escritas.', 'The client reaches an App Server that stores the link in a database that keeps up with the writes.'),
      teach: t('A seta é o caminho do pedido, de quem chama para quem responde; o número nela é quantos passam por segundo.', 'The arrow is the path of a request, from who calls to who answers; the number on it is how many go through per second.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'reach', from: CLIENT, to: 'app_server' },
          { kind: 'reach', from: 'app_server', to: STORE },
          { kind: 'metric', metric: 'utilization', on: STORE, cmp: 'lt', value: 1 },
        ],
      },
      live: { text: t('Banco a {value} da capacidade · precisa ficar abaixo de 100\u00a0%', 'Database at {value} of capacity · must stay below 100%'), metric: 'utilization', on: STORE },
      hints: hints(
        t('Depois que o servidor recebe o código, onde ele procura o endereço original? E 1.160 links novos por segundo cabem num banco só?', 'Once the server gets the code, where does it look up the original address? And do 1,160 new links per second fit in one database?'),
        t('Escola Dados: algo que guarde o par código → endereço. Em Configurar no banco: partições.', 'The Data school: something that keeps the code → address pair. In the database Configure: partitions.'),
        t('Ligue Cliente → App Server → um banco com mais de uma partição (ou um NoSQL).', 'Connect Client → App Server → a database with more than one partition (or a NoSQL store).'),
        { school: 'data' },
      ),
    },
    {
      id: 'door',
      title: t('Porta de entrada', 'Front door'),
      howToKnow: t('Todo caminho até o App Server passa por um balanceador, e o App Server tem 2 réplicas ou mais.', 'Every path to the App Server goes through a load balancer, and the App Server has 2 or more replicas.'),
      teach: t('Na runa: pedidos que chegam por segundo (req/s) e quanto cada um demora (ms). ×2 são duas réplicas dividindo a carga.', 'On the rune: requests arriving per second (req/s) and how long each takes (ms). ×2 means two replicas splitting the load.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'via', from: CLIENT, to: 'app_server', through: 'load_balancer' },
          { kind: 'replicas', type: 'app_server', cmp: 'gte', value: 2 },
        ],
      },
      live: { text: t('App Server com {value} réplica(s) · precisa de 2 atrás do balanceador', 'App Server with {value} replica(s) · needs 2 behind the load balancer') },
      hints: hints(
        t('Se o único App Server reiniciar, o que acontece com quem está clicando?', 'If the only App Server restarts, what happens to the people clicking?'),
        t('Escola Tráfego tem quem divida as requisições.', 'The Traffic school has something that spreads requests.'),
        t('Um Load Balancer na frente de duas ou mais réplicas do App Server.', 'A Load Balancer in front of two or more App Server replicas.'),
        { school: 'traffic' },
      ),
    },
    {
      id: 'cache',
      key: true,
      title: t('Lembrar o que é lido', 'Remember what is read'),
      howToKnow: t('Um Cache no caminho até o banco, com acerto de 80\u00a0% ou mais.', 'A Cache on the path to the database, with a hit rate of 80% or more.'),
      teach: t('A barra de cima da runa é a vida; a de baixo, a carga. Acima de 100\u00a0% de carga ela recusa pedidos e a vida cai.', 'The top bar on a rune is its health; the bottom one, its load. Above 100% load it turns requests away and its health drops.'),
      check: cacheOnReadPath,
      live: { text: t('Acerto do cache: {value} · precisa de 80\u00a0% e estar no caminho', 'Cache hit rate: {value} · needs 80% and to be on the path'), metric: 'cacheHitRate', on: 'cache_redis' },
      hints: hints(
        t('De cada 100 cliques, 91 só leem. Precisa ir ao banco toda vez?', 'Out of 100 clicks, 91 only read. Does each one need to go to the database?'),
        t('Escola Dados tem algo que guarda resposta recente na memória. Ele precisa ficar no caminho entre o App Server e o banco.', 'The Data school has something that keeps recent answers in memory. It has to sit on the path between the App Server and the database.'),
        t('Um Cache entre o App Server e o banco tira a maioria das leituras do banco. O acerto sai da memória e do TTL dele: os 4 GB de fábrica já passam de 80\u00a0%.', 'A Cache between the App Server and the database takes most reads off the database. Its hit rate comes from its memory and TTL: the stock 4 GB already clears 80%.'),
        { type: 'cache_redis' },
      ),
    },
    {
      id: 'hold',
      title: t('Aguentar o link espalhado', 'Hold the viral link'),
      howToKnow: t(`Na carga da missão: capacidade de sobra, ${P99_TEXT_PT} e disponibilidade ≥ 99,9\u00a0%.`, `At the mission load: spare capacity, ${F1_P99_TEXT_EN} and availability ≥ 99.9%.`),
      teach: t('A horda é a carga da missão batendo no desenho; o gargalo é a runa que enche primeiro, com o selo em cima dela.', 'The horde is the mission load hitting the drawing; the bottleneck is the rune that fills up first, with the badge on top of it.'),
      check: hold,
      live: { text: t('Aguenta {maxRps} de {missionRps} RPS · gargalo: {bottleneck}', 'Holds {maxRps} of {missionRps} RPS · bottleneck: {bottleneck}') },
      hints: hints(
        t('Qual peça satura primeiro quando a carga chega a 12.800?', 'Which piece saturates first when the load reaches 12,800?'),
        t('A linha de status diz o gargalo: {bottleneck}.', 'The status line names the bottleneck: {bottleneck}.'),
        t('Ou o gargalo ganha réplicas, ou parte do tráfego deixa de chegar nele.', 'Either the bottleneck gets replicas, or part of the traffic stops reaching it.'),
        { nodeFrom: 'bottleneck' },
      ),
    },
  ],
  bonuses: [
    {
      id: 'no-spof',
      title: t('Balanceador redundante ou gerenciado e nenhum ponto único', 'Redundant or managed balancer, no single point of failure'),
      // AD-158: a managed Load Balancer is already redundant (not a SPOF); one you run (Reverse Proxy) needs 2 replicas
      check: {
        kind: 'all',
        of: [
          { kind: 'via', from: CLIENT, to: 'app_server', through: ['load_balancer', 'reverse_proxy'] },
          { kind: 'noFinding', code: 'SPOF', on: ['load_balancer', 'reverse_proxy', 'app_server', 'cache_redis', ...STORE] },
        ],
      },
    },
    {
      id: 'cheap',
      title: t(
        `Bolsa leve: cache no caminho de leitura e até $${F1_TARGETS.cheapStarUsd.toLocaleString('pt-BR')}/mês`,
        `Light purse: a cache on the read path and up to $${F1_TARGETS.cheapStarUsd.toLocaleString('en-US')}/month`,
      ),
      check: { kind: 'all', of: [hold, cacheOnReadPath, { kind: 'metric', metric: 'monthlyCost', cmp: 'lte', value: F1_TARGETS.cheapStarUsd }] },
    },
    {
      id: 'cold-cache',
      title: t('Aguenta o cache esfriar', 'Survives a cold cache'),
      check: {
        kind: 'all',
        of: [
          { kind: 'has', type: 'cache_redis' },
          { kind: 'underDisaster', event: 'cache_stampede', then: { kind: 'metric', metric: 'availability', cmp: 'gte', value: 99.5 } },
        ],
      },
    },
  ],
  references: [
    {
      level: 'bad',
      graphFixture: 'url-shortener/bad',
      why: t(
        'Aguenta 2.000 RPS de 12.800. Um servidor só é ponto único, e toda leitura iria ao banco, que já está no limite só com as escritas.',
        'Holds 2,000 of 12,800 RPS. One server is a single point of failure, and every read would go to the database, which is already at its limit with writes alone.',
      ),
      expected: { steps: ['client', 'store'], bonuses: [] },
    },
    {
      level: 'ok',
      graphFixture: 'url-shortener/ok',
      why: t(
        'Aguenta, mas à força: o banco serve todas as leituras com 3 partições e réplicas, e custa mais que o desenho com cache. Falha em "Lembrar o que é lido" e na Bolsa leve.',
        'It holds, by brute force: the database serves every read with 3 partitions and replicas, and costs more than the design with a cache. Misses "Remember what is read" and the Light purse.',
      ),
      // AD-158: balanceador gerenciado, 10 App Servers e SQL com réplicas não têm ponto único: a estrela vale mesmo sem cache
      expected: { steps: ['client', 'store', 'door', 'hold'], bonuses: ['no-spof'] },
    },
    {
      level: 'great',
      graphFixture: 'url-shortener/great',
      why: t(
        '9 em 10 cliques param no cache; o banco em 2 partições com réplicas segura as escritas e sobrevive ao cache frio. O código sai do App Server (base62 de um contador por faixa), sem consulta extra ao banco.',
        '9 in 10 clicks stop at the cache; the database in 2 partitions with replicas keeps up with writes and survives a cold cache. The code comes from the App Server (base62 of a counter range), with no extra database round trip.',
      ),
      expected: { steps: ['client', 'store', 'door', 'cache', 'hold'], bonuses: ['no-spof', 'cheap', 'cold-cache'] },
    },
  ],
  pitfalls: [
    { text: t('Gerar o código com hash do endereço e ignorar colisão.', 'Hashing the address into the code and ignoring collisions.') },
    { text: t('Usar um contador central no banco para cada código: vira gargalo e ponto único.', 'Using one central counter in the database for every code: it becomes a bottleneck and a single point of failure.') },
    { text: t('Esquecer que a carga é de leitura e otimizar a escrita.', 'Forgetting the load is read-heavy and optimising writes.'), trap: { kind: 'all', of: [{ kind: 'reach', from: 'app_server', to: STORE }, { kind: 'not', of: { kind: 'has', type: ['cache_redis', 'cdn'] } }] } },
    { text: t('Responder 302 × 301 sem pensar: 301 deixa o navegador guardar e você perde a contagem de cliques.', 'Picking 302 vs 301 without thinking: 301 lets the browser cache it and you lose click counts.') },
    { text: t('Cache solto, fora do caminho da requisição.', 'A cache floating off the request path.'), trap: { kind: 'all', of: [{ kind: 'has', type: 'cache_redis' }, { kind: 'not', of: { kind: 'noFinding', code: 'CACHE_OFF_PATH' } }] } },
  ],
  disasters: [
    { event: 'traffic_surge', magnitude: 5, name: t('Link espalhado', 'Viral link') },
    { event: 'cache_stampede', target: 'cache_redis', name: t('O escriba esquece tudo', 'The scribe forgets everything'), plantInDiagnosis: true },
    { event: 'instance_crash', target: 'app_server', name: t('Servidor reinicia', 'Server restarts'), plantInDiagnosis: true },
  ],
  followUps: [
    {
      id: 'ten-x',
      question: t('E se 10×?', 'What if 10×?'),
      setup: { loadMultiplier: 10 },
      check: {
        kind: 'atLoad',
        multiplier: 10,
        then: { kind: 'all', of: [{ kind: 'metric', metric: 'capacityFactor', cmp: 'gte', value: 1 }, { kind: 'metric', metric: 'p99', cmp: 'lte', value: 120 }] },
      },
      teaches: t('Cache, CDN e réplicas escalam a leitura; a escrita pede mais partições.', 'Cache, CDN and replicas scale reads; writes need more partitions.'),
    },
    {
      id: 'hot-link',
      question: t('E se um link famoso receber metade de todo o tráfego?', 'What if one famous link gets half of all traffic?'),
      setup: { event: 'traffic_surge' },
      check: { kind: 'underDisaster', event: 'traffic_surge', magnitude: 2, then: { kind: 'metric', metric: 'utilization', on: STORE, cmp: 'lt', value: 1 } },
      teaches: t('Chave quente: quem segura é o cache, porque o banco veria a mesma chave milhões de vezes.', 'Hot key: the cache absorbs it, because the database would see the same key millions of times.'),
    },
    {
      id: 'cache-down',
      question: t('E se o cache cair?', 'What if the cache goes down?'),
      setup: { event: 'instance_crash', target: 'cache_redis' },
      check: {
        kind: 'underDisaster',
        event: 'instance_crash',
        target: 'cache_redis',
        then: {
          kind: 'all',
          of: [
            { kind: 'metric', metric: 'availability', cmp: 'gte', value: 99.5 },
            { kind: 'metric', metric: 'utilization', on: STORE, cmp: 'lt', value: 1 },
          ],
        },
      },
      teaches: t('O cache acelera, mas o banco tem que sobreviver sem ele: réplica de leitura ou réplica do cache.', 'The cache speeds things up, but the database has to survive without it: a read replica or a cache replica.'),
    },
  ],
  unlocks: { requires: [] },
  contract: {
    functional: [{ step: 'store' }, { check: { kind: 'reach', from: CLIENT, to: STORE } }, { step: 'store' }],
    nonFunctional: [
      { step: 'store' },
      { step: 'hold' },
      { check: p99Goal },
      { check: { kind: 'metric', metric: 'availability', cmp: 'gte', value: F1_TARGETS.availability } },
      { step: 'store' },
    ],
    renamed: [{ type: 'nonFunctional', index: 2, was: t(`Redirecionamento com p99 ≤ ${F1_TARGETS.p99} ms`, `Redirect with p99 ≤ ${F1_TARGETS.p99} ms`) }],
    decoys: [
      {
        type: 'functional',
        text: t('Painel com cliques por país em tempo real', 'Live dashboard of clicks per country'),
        why: t(
          'Ninguém pediu estatística: o Escriba quer encurtar e redirecionar. Contar cliques ao vivo é outro sistema (fluxo de eventos e agregação) e só engorda a conta.',
          'Nobody asked for stats: the Scribe wants to shorten and redirect. Counting clicks live is another system (an event stream plus aggregation) and only fattens the bill.',
        ),
      },
      {
        type: 'nonFunctional',
        text: t('Consistência forte entre regiões em todo redirecionamento', 'Strong consistency across regions on every redirect'),
        why: t(
          'Um link novo pode levar uns segundos para chegar às outras regiões e ninguém sofre com isso. Prometer consistência forte global põe uma ida e volta entre continentes em cada clique.',
          'A new link can take a few seconds to reach other regions and nobody suffers for it. Promising global strong consistency puts a round trip between continents on every click.',
        ),
      },
    ],
  },
  problem: F1_PROBLEM,
};
