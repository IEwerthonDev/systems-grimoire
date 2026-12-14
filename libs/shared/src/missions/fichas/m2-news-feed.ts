import type { ArchitectureGraph } from '../../schema/architecture-graph';
import type { ProblemDefinition } from '../../schema/problem';
import type { Mission, MissionWorkload, Predicate } from '../types';
import { MOBILE_RADIO_RTT_MS } from '../../simulation/component-profiles';
import { budgetLoad, cache, design, e, hints, kafka, n, nosql, t, worker } from './kit';

const CLIENT = ['client_web', 'client_mobile'] as const;
const STORE = ['nosql_db', 'sql_db'] as const;
const QUEUE = ['message_queue', 'kafka'] as const;

/** The giant account of the sheet: 10 million timelines, delivered within the 5 s window of `celebrity_post` (2 million writes/s). */
export const M2_CELEBRITY_MESSAGES = 10_000_000;
/**
 * fastReadP99: the "Lightning reads" star asked for 80 ms when the Mobile App paid the desktop RTT. AD-157 adds the radio
 * leg (+40 ms) to every request from the phone, so the star keeps asking for the same server-side speed: 80 + 40.
 */
export const M2_TARGETS = { p99Read: 150, fastReadP99: 80 + MOBILE_RADIO_RTT_MS, capUsd: 116_000, lagSec: 5 } as const;

const WORKLOAD: MissionWorkload = {
  totalRps: 306_000,
  readRatio: 98.04,
  fanOut: [
    { from: 'kafka', to: 'worker', factor: 100 },
    { from: 'message_queue', to: 'worker', factor: 100 },
  ],
};

const giantAccount: Predicate = {
  kind: 'underDisaster',
  event: 'celebrity_post',
  magnitude: M2_CELEBRITY_MESSAGES,
  then: { kind: 'metric', metric: 'queueLagSec', on: QUEUE, cmp: 'lte', value: M2_TARGETS.lagSec },
};

const village: Predicate = {
  kind: 'all',
  of: [
    { kind: 'metric', metric: 'capacityFactor', cmp: 'gte', value: 1 },
    { kind: 'metric', metric: 'p99Read', cmp: 'lte', value: M2_TARGETS.p99Read },
    { kind: 'noFinding', code: 'QUEUE_BACKLOG' },
    { kind: 'metric', metric: 'monthlyCost', cmp: 'lte', value: M2_TARGETS.capUsd },
  ],
};

const rankingOffPath: Predicate = {
  kind: 'all',
  of: [
    { kind: 'reach', from: [...QUEUE, 'worker'], to: 'microservice' },
    { kind: 'not', of: { kind: 'reach', from: CLIENT, to: 'microservice', flow: 'read' } },
  ],
};

const push = (hybrid: boolean): ArchitectureGraph =>
  design(
    [
      n('client', 'client_mobile', 1, undefined, 'Mobile'),
      n('lb', 'load_balancer', 9, undefined, 'Load Balancer'),
      n('app', 'app_server', 220, undefined, 'App Server'),
      n('timeline', 'cache_redis', 14, cache(64), 'Timelines'),
      n('posts', 'nosql_db', 1, nosql(4), 'Publicações'),
      n('stream', 'kafka', 1, kafka(288), 'Fan-out'),
      n('worker', 'worker', 270, worker(128, true), 'Worker'),
      ...(hybrid ? [n('rank', 'microservice', 4, undefined, 'Ranking')] : []),
    ],
    [
      e('client', 'lb'),
      e('lb', 'app'),
      e('app', 'timeline'),
      e('timeline', 'posts'),
      e('app', 'posts', hybrid ? 'celebrity' : undefined),
      e('app', 'stream'),
      e('stream', 'worker'),
      e('worker', 'timeline'),
      ...(hybrid ? [e('stream', 'rank'), e('rank', 'timeline')] : []),
    ],
  );

export const M2_FIXTURES: Record<'bad' | 'ok' | 'great', ArchitectureGraph> = {
  bad: design(
    [
      n('client', 'client_mobile', 1, undefined, 'Mobile'),
      n('lb', 'load_balancer', 9, undefined, 'Load Balancer'),
      n('app', 'app_server', 220, undefined, 'App Server'),
      n('posts', 'nosql_db', 1, nosql(45), 'Publicações'),
    ],
    [e('client', 'lb'), e('lb', 'app'), e('app', 'posts')],
  ),
  ok: push(false),
  great: push(true),
};

export const M2_PROBLEM: ProblemDefinition = {
  id: 'news-feed',
  company: 'Mural do Vilarejo',
  title: 'Feed de publicações',
  difficulty: 'medium',
  description:
    'O Mural do Vilarejo é onde todo mundo posta e acompanha quem segue. Ao abrir, cada pessoa quer ver as publicações mais interessantes de quem ela segue, na hora. O problema: o Bardo Real tem 10 milhões de seguidores.',
  metrics: { rps: 306_000, readRps: 300_000, writeRps: 6_000, readWriteRatio: '50:1' },
  constraints: [
    '~300 mil leituras de timeline por segundo contra ~6 mil publicações por segundo',
    'Abrir a timeline com p99 ≤ 150 ms',
    'Uma publicação aparece para os seguidores em até 5 s',
    'Contas com milhões de seguidores não podem travar o sistema',
  ],
  tags: ['fan-out', 'cache', 'queue', 'timeline', 'ranking'],
  suggestedRequirements: {
    functional: [
      'Publicar texto (e imagem)',
      'Ver a timeline com as publicações de quem segue',
      'Ordem por relevância, com as recentes primeiro',
      'Seguir e deixar de seguir',
    ],
    nonFunctional: [
      '~300 mil leituras/s e ~6 mil publicações/s',
      'Abrir a timeline com p99 ≤ 150 ms',
      'Publicação visível aos seguidores em até 5 s',
      'Conta com 10 milhões de seguidores sem travar ninguém',
    ],
  },
  orderInTrack: 4,
  isRecommended: true,
  estimatedMinutes: { study: 35 },
  costBudget: { monthlyUsd: M2_TARGETS.capUsd, enforcement: 'soft', workload: budgetLoad(WORKLOAD) },
  rubric: {
    expectedComponents: ['app_server', 'cache_redis', 'nosql_db|sql_db', 'message_queue|kafka', 'worker'],
    criticalPatterns: [
      'Timeline precomputed in a cache (list of post ids per user)',
      'Posting writes and enqueues; workers fan the id out to followers asynchronously',
      'Hybrid: giant accounts stay out of fan-out and are merged at read time',
      'Ranking computed off the read path',
    ],
    commonMistakes: [
      'Only fan-out on write or only on read, without mentioning the giant account',
      'Storing the whole post in every timeline instead of the id',
      'Ranking computed when the timeline opens',
      'Forgetting to remove posts when someone unfollows',
      'Page-number pagination instead of a cursor',
    ],
    structuralDepth: 'deep',
    antiPatterns: [
      { code: 'sync-fan-out', requiredAnyOf: ['message_queue', 'kafka'], severity: 'major', messageKey: 'feed.sync_fan_out' },
      { code: 'queue-without-consumer', requiredPath: { from: ['message_queue', 'kafka'], to: 'worker' }, severity: 'blocker', messageKey: 'feed.queue_without_consumer' },
    ],
    configRules: [{ code: 'timeline-hit-rate', componentType: 'cache_redis', minHitRate: 85, severity: 'major', messageKey: 'feed.timeline_hit_rate' }],
    scaleChecklist: {
      en: ['300,000 timeline reads/s vs 6,000 posts/s (50:1): pull multiplies the most common operation.', 'Fan-out of 100 followers = 600,000 timeline writes/s; one giant account adds 10 million.'],
      'pt-BR': ['300 mil leituras de timeline/s contra 6 mil publicações/s (50:1): pull multiplica a operação mais comum.', 'Fan-out de 100 seguidores = 600 mil escritas de timeline/s; uma conta gigante soma 10 milhões.'],
    },
  },
};

export const M2_MISSION: Mission = {
  id: 'news-feed',
  tier: 'M2',
  client: t('Mural do Vilarejo', 'Village Board'),
  kind: t('Feed de publicações', 'News feed'),
  name: t('Mural do Vilarejo', 'Village Board'),
  request: t(
    'O Mural do Vilarejo é onde todo mundo posta e acompanha quem segue. Ao abrir, cada pessoa quer ver as publicações mais interessantes de quem ela segue, na hora. O problema: o Bardo Real tem 10 milhões de seguidores.',
    "The Village Board is where everyone posts and follows people. When they open it, each person wants the most interesting posts from the people they follow, right away. The catch: the Royal Bard has 10 million followers.",
  ),
  teaches: {
    main: t('Fan-out na escrita × na leitura (e o híbrido)', 'Fan-out on write vs on read (and the hybrid)'),
    support: [t('Timeline pronta em cache', 'A ready timeline in cache'), t('Ranking fora do caminho', 'Ranking off the read path'), t('A conta gigante', 'The giant account')],
  },
  estimate: [
    {
      id: 'ratio',
      prompt: t('São ~300 mil leituras de timeline por segundo e ~6 mil publicações por segundo. Qual a proporção?', 'There are ~300 thousand timeline reads per second and ~6 thousand posts per second. What is the ratio?'),
      answer: 50,
      unit: t(': 1', ': 1'),
      steps: [
        t('300.000 ÷ 6.000 = 50 leituras para cada publicação.', '300,000 ÷ 6,000 = 50 reads for every post.'),
        t('Montar a timeline na hora de ler (pull) multiplica o custo da leitura, que é a operação mais comum. Carga da missão: 306.000 RPS.', 'Building the timeline at read time (pull) multiplies the cost of reading, the most common operation. Mission load: 306,000 RPS.'),
      ],
      feedsWorkload: 'totalRps',
    },
    {
      id: 'fan-out',
      prompt: t('Cada pessoa tem, em média, 100 seguidores. Se cada publicação for copiada para a timeline de cada seguidor, quantas escritas de timeline por segundo?', 'Each person has 100 followers on average. If every post is copied into each follower’s timeline, how many timeline writes per second?'),
      answer: 600_000,
      unit: t('escritas/s', 'writes/s'),
      steps: [t('6.000 × 100 = 600.000 escritas por segundo.', '6,000 × 100 = 600,000 writes per second.'), t('A escrita parecia pequena; o fan-out multiplica por 100.', 'The write side looked small; fan-out multiplies it by 100.')],
    },
    {
      id: 'giant',
      prompt: t('O Bardo tem 10 milhões de seguidores. Quantas escritas gera uma publicação dele?', 'The Bard has 10 million followers. How many writes does one of his posts create?'),
      answer: 10_000_000,
      unit: t('escritas', 'writes'),
      steps: [
        t('Uma publicação × 10 milhões de seguidores = 10 milhões de escritas.', 'One post × 10 million followers = 10 million writes.'),
        t('Entregues em 5 s, são 2 milhões por segundo: mais de 3× todo o fan-out normal.', 'Delivered within 5 s, that is 2 million per second: over 3× all the normal fan-out.'),
      ],
    },
  ],
  workload: WORKLOAD,
  objective: {
    text: t(
      `Aguentar 306.000 RPS com p99 de leitura ≤ ${M2_TARGETS.p99Read} ms, fan-out escoando em até ${M2_TARGETS.lagSec} s e custo até $${M2_TARGETS.capUsd.toLocaleString('pt-BR')}/mês.`,
      `Hold 306,000 RPS with read p99 ≤ ${M2_TARGETS.p99Read} ms, fan-out draining within ${M2_TARGETS.lagSec} s and cost up to $${M2_TARGETS.capUsd.toLocaleString('en-US')}/month.`,
    ),
    check: { kind: 'all', of: [village, giantAccount] },
    gauges: [
      { metric: 'capacityFactor', cmp: 'gte', target: 1 },
      { metric: 'p99Read', cmp: 'lte', target: M2_TARGETS.p99Read },
      { metric: 'monthlyCost', cmp: 'lte', target: M2_TARGETS.capUsd },
    ],
  },
  steps: [
    {
      id: 'store',
      title: t('Guardar o que foi postado', 'Keep what was posted'),
      howToKnow: t('O App Server grava as publicações num banco.', 'The App Server writes posts to a database.'),
      check: { kind: 'reach', from: 'app_server', to: STORE },
      live: { text: t('Banco das publicações a {value} da capacidade', 'Posts database at {value} of capacity'), metric: 'utilization', on: STORE },
      hints: hints(
        t('Quando alguém publica, onde aquilo fica guardado de vez?', 'When someone posts, where does it live for good?'),
        t('Escola Dados: um banco que aguente muita escrita pequena.', 'The Data school: a database that handles lots of small writes.'),
        t('App Server → um banco para as publicações.', 'App Server → a database for the posts.'),
        { school: 'data' },
      ),
    },
    {
      id: 'timeline',
      title: t('Timeline pronta', 'Ready timeline'),
      howToKnow: t('Toda leitura até o banco passa por um Cache com acerto de 85\u00a0% ou mais.', 'Every read on its way to the database goes through a Cache with an 85% or higher hit rate.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'via', from: CLIENT, to: STORE, through: 'cache_redis', flow: 'read' },
          { kind: 'config', type: 'cache_redis', field: 'hitRate', cmp: 'gte', value: 85 },
        ],
      },
      live: { text: t('Acerto da timeline: {value} · precisa de 85\u00a0% e estar no caminho de leitura', 'Timeline hit rate: {value} · needs 85% and to be on the read path'), metric: 'cacheHitRate', on: 'cache_redis' },
      hints: hints(
        t('Montar a timeline juntando 100 pessoas na hora de abrir: quantas consultas são?', 'Building the timeline from 100 people when it opens: how many queries is that?'),
        t('Escola Dados: algo que guarde a timeline de cada pessoa já pronta.', 'The Data school: something that keeps each person’s timeline ready.'),
        t('Uma lista de IDs por pessoa num Cache na frente do banco; abrir a timeline lê uma lista só. O acerto vem da memória: com 8 GB ele passa de 85\u00a0%.', 'A list of IDs per person in a Cache in front of the database; opening the timeline reads one list. The hit rate comes from memory: 8 GB takes it past 85%.'),
        { type: 'cache_redis' },
      ),
    },
    {
      id: 'fan-out',
      key: true,
      title: t('Espalhar sem travar quem posta', 'Spread without blocking the poster'),
      howToKnow: t('Publicar passa por uma fila até Workers que escrevem no Cache das timelines.', 'Posting goes through a queue to Workers that write into the timeline Cache.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'via', from: 'app_server', to: 'worker', through: QUEUE },
          { kind: 'edge', from: 'worker', to: 'cache_redis' },
        ],
      },
      live: { text: t('Atraso do fan-out: {value}', 'Fan-out lag: {value}'), metric: 'queueLagSec', on: QUEUE },
      hints: hints(
        t("Quando alguém publica, quem precisa saber? Isso tem que acontecer antes de responder 'publicado'?", "When someone posts, who needs to know? Does it have to happen before answering 'posted'?"),
        t('Escola Mensageria + um Worker: trabalho de fundo.', 'The Messaging school + a Worker: background work.'),
        t('Publicar grava e põe na fila; Workers copiam o ID para a timeline de cada seguidor no Cache.', 'Posting writes and enqueues; Workers copy the ID into each follower’s timeline in the Cache.'),
        { school: 'messaging' },
      ),
    },
    {
      id: 'giant',
      title: t('A conta gigante', 'The giant account'),
      howToKnow: t(`Com a publicação do Bardo (10 milhões de seguidores em 5 s), a fila escoa em até ${M2_TARGETS.lagSec} s.`, `With the Bard's post (10 million followers in 5 s), the queue drains within ${M2_TARGETS.lagSec} s.`),
      check: giantAccount,
      live: { text: t('Atraso do fan-out na carga normal: {value}', 'Fan-out lag at normal load: {value}'), metric: 'queueLagSec', on: QUEUE },
      hints: hints(
        t('Copiar uma publicação para 10 milhões de timelines é sempre a melhor ideia?', 'Is copying one post into 10 million timelines always the best idea?'),
        t('Ligue Publicação de conta gigante no Desastre e veja a fila. Uma seta pode ser marcada como caminho de contas gigantes.', 'Turn on Giant account posts in Disaster and watch the queue. A connection can be marked as the giant-account path.'),
        t('Contas gigantes ficam fora do fan-out: suas publicações são buscadas na hora de ler e misturadas à timeline pronta.', 'Giant accounts stay out of fan-out: their posts are fetched at read time and merged into the ready timeline.'),
        { type: 'kafka' },
      ),
    },
    {
      id: 'village',
      title: t('Aguentar o vilarejo', 'Hold the village'),
      howToKnow: t(`Capacidade de sobra, p99 de leitura ≤ ${M2_TARGETS.p99Read} ms, nenhum nó acima de 70\u00a0% e custo até o teto.`, `Spare capacity, read p99 ≤ ${M2_TARGETS.p99Read} ms, no node above 70% and cost within the cap.`),
      check: village,
      live: { text: t('Aguenta {maxRps} de {missionRps} RPS · gargalo: {bottleneck}', 'Holds {maxRps} of {missionRps} RPS · bottleneck: {bottleneck}') },
      hints: hints(
        t('O que cresce mais rápido quando o vilarejo inteiro posta: leitura ou escrita?', 'What grows faster when the whole village posts: reads or writes?'),
        t('Métricas: atraso da fila e uso dos Workers.', 'Metrics: queue lag and Worker utilisation.'),
        t('Workers e partições para o fan-out normal; o híbrido para os gigantes; cache para a leitura.', 'Workers and partitions for normal fan-out; the hybrid for giants; cache for reads.'),
        { nodeFrom: 'bottleneck' },
      ),
    },
  ],
  bonuses: [
    {
      id: 'fast-read',
      title: t('Leitura de raio', 'Lightning reads'),
      check: {
        kind: 'all',
        of: [
          { kind: 'metric', metric: 'p99Read', cmp: 'lte', value: M2_TARGETS.fastReadP99 },
          { kind: 'config', type: 'cache_redis', field: 'hitRate', cmp: 'gte', value: 95 },
        ],
      },
    },
    {
      id: 'hybrid',
      title: t('Híbrido: a conta gigante sem pagar o pico dela', 'Hybrid: the giant account without paying for its peak'),
      check: { kind: 'all', of: [giantAccount, { kind: 'metric', metric: 'monthlyCost', cmp: 'lte', value: Math.round(M2_TARGETS.capUsd * 0.83) }] },
    },
    { id: 'ranking', title: t('Ranking fora do caminho', 'Ranking off the read path'), check: rankingOffPath },
  ],
  references: [
    {
      level: 'bad',
      graphFixture: 'news-feed/bad',
      why: t(
        'Pull: cada leitura monta a timeline no banco, que precisa de 45 partições e cobra por cada consulta. Publicar é rápido, ler é caríssimo, e não há fila para espalhar nada.',
        'Pull: every read builds the timeline in the database, which needs 45 partitions and charges for every query. Posting is fast, reading is very expensive, and there is no queue to spread anything.',
      ),
      expected: { steps: ['store'], bonuses: [] },
    },
    {
      level: 'ok',
      graphFixture: 'news-feed/ok',
      why: t(
        'Push com timeline no cache: barato e rápido na leitura. Mas a publicação do Bardo entope a fila: 10 milhões de escritas atrasam todo mundo.',
        'Push with the timeline in cache: cheap and fast to read. But the Bard’s post clogs the queue: 10 million writes delay everyone.',
      ),
      expected: { steps: ['store', 'timeline', 'fan-out', 'village'], bonuses: ['fast-read'] },
    },
    {
      level: 'great',
      graphFixture: 'news-feed/great',
      why: t(
        'O push do ok, mais o caminho de leitura direto para contas gigantes (seta marcada) e um serviço de ranking que reordena a lista pronta fora do caminho de leitura. A fila escoa em segundos.',
        'The ok push, plus a direct read path for giant accounts (marked connection) and a ranking service that reorders the ready list off the read path. The queue drains in seconds.',
      ),
      expected: { steps: ['store', 'timeline', 'fan-out', 'giant', 'village'], bonuses: ['fast-read', 'hybrid', 'ranking'] },
    },
  ],
  pitfalls: [
    { text: t('Escolher só fan-out na escrita ou só na leitura sem citar a conta gigante.', 'Choosing only fan-out on write or only on read without mentioning the giant account.'), trap: { kind: 'all', of: [{ kind: 'has', type: 'app_server' }, { kind: 'not', of: giantAccount }] } },
    { text: t('Guardar a publicação inteira em cada timeline; guarde o ID.', 'Storing the whole post in every timeline; store the ID.') },
    { text: t('Ranking calculado na hora de abrir.', 'Ranking computed when the timeline opens.'), trap: { kind: 'reach', from: CLIENT, to: 'microservice', flow: 'read' } },
    { text: t('Esquecer de tirar da timeline quando alguém deixa de seguir.', 'Forgetting to remove posts when someone unfollows.') },
    { text: t('Paginação por número de página; use cursor.', 'Page-number pagination; use a cursor.') },
  ],
  disasters: [
    { event: 'celebrity_post', magnitude: M2_CELEBRITY_MESSAGES, name: t('Publicação de conta gigante', 'Giant account posts') },
    { event: 'cache_stampede', target: 'cache_redis', name: t('Cache de timeline esfria', 'Timeline cache goes cold'), plantInDiagnosis: true },
    { event: 'traffic_surge', magnitude: 5, name: t('Noite de festa', 'Party night') },
  ],
  followUps: [
    {
      id: 'ten-x',
      question: t('E se 10×?', 'What if 10×?'),
      setup: { loadMultiplier: 10 },
      check: {
        kind: 'atLoad',
        multiplier: 10,
        then: { kind: 'all', of: [{ kind: 'metric', metric: 'capacityFactor', cmp: 'gte', value: 1 }, { kind: 'noFinding', code: 'QUEUE_BACKLOG' }] },
      },
      teaches: t('O fan-out cresce junto com a leitura, e o custo do push se paga.', 'Fan-out grows with reads, and push pays for itself.'),
    },
    {
      id: 'images',
      question: t('E se metade das publicações tiver imagem?', 'What if half the posts have an image?'),
      setup: {},
      check: {
        kind: 'all',
        of: [
          { kind: 'reach', from: 'app_server', to: 'object_storage' },
          { kind: 'via', from: CLIENT, to: 'object_storage', through: 'cdn' },
        ],
      },
      teaches: t('Mídia fora do banco, servida pela borda.', 'Media out of the database, served from the edge.'),
    },
    {
      id: 'relevance',
      question: t('E se a timeline tiver que ser em ordem de relevância, não de tempo?', 'What if the timeline must be ordered by relevance, not time?'),
      setup: {},
      check: rankingOffPath,
      teaches: t('Pré-calcular: o ranking trabalha antes, quem lê só lê.', 'Precompute: ranking works ahead, readers only read.'),
    },
  ],
  unlocks: { requires: ['chat-system'] },
  contract: {
    functional: [{ step: 'store' }, { step: 'timeline' }, { bonus: 'ranking' }, { step: 'store' }],
    nonFunctional: [
      { step: 'village' },
      { check: { kind: 'metric', metric: 'p99Read', cmp: 'lte', value: M2_TARGETS.p99Read } },
      { step: 'fan-out' },
      { step: 'giant' },
    ],
    decoys: [
      {
        type: 'functional',
        text: t('Recomendar pessoas para seguir com aprendizado de máquina', 'Recommend people to follow with machine learning'),
        why: t(
          'O pedido é a timeline. Recomendação roda à parte, fora do caminho de leitura, e não muda nada nos 300 mil acessos por segundo.',
          'The ask is the timeline. Recommendations run on the side, off the read path, and change nothing about the 300 thousand reads per second.',
        ),
      },
      {
        type: 'nonFunctional',
        text: t('Todos veem a mesma timeline no mesmo instante', 'Everyone sees the same timeline at the same instant'),
        why: t(
          'O próprio pedido aceita até 5 s de atraso. Exigir que todo seguidor veja tudo ao mesmo tempo trava quem posta enquanto a cópia vai para 10 milhões de timelines.',
          'The ask itself accepts up to 5 s of delay. Demanding that every follower sees everything at once blocks the poster while the copy goes out to 10 million timelines.',
        ),
      },
    ],
  },
  problem: M2_PROBLEM,
};
