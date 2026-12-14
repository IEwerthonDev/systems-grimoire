import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentConfig, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import { normalizeGraph } from '../schema/normalize-graph';
import { analyzeTopology } from './analyze-topology';
import { evaluateSimulation } from './evaluate-simulation';
import { scaleOutLoad } from './game-server';
import { GAME_INPUTS_PER_PLAYER_SEC, GAME_MATCH_MINUTES } from './component-profiles';

/** Auditoria das runas: cada uma sozinha e com as vizinhas típicas, contra o que acontece na vida real. */

function node(id: string, type: ComponentType, replicas = 1, config?: ComponentConfig): ComponentNode {
  return { id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) };
}
const edge = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });
const sim = (rps: number, readRatio: number) => ({ running: true, speed: 1, traffic: 1, rps, readRatio });
const sql = (rf: number): ComponentConfig => ({ kind: 'sql_db', accessPattern: 'read_write', topologyRole: 'primary', replicationFactor: rf, shardCount: 1, keySkew: 0, consistency: 'eventual', indexHealth: 'good' } as unknown as ComponentConfig);
const codes = (g: ArchitectureGraph) => analyzeTopology(g).map((f) => `${f.code}:${f.nodeIds.join(',')}`);

describe('Load Balancer: o health check só vale para quem está atrás dele', () => {
  function lbApp(healthCheck: boolean): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('lb', 'load_balancer', 1, { kind: 'lb', algorithm: 'round_robin', healthCheck }), node('app', 'app_server', 3), node('db', 'sql_db', 1, sql(2))],
      edges: [edge('c', 'lb'), edge('lb', 'app'), edge('app', 'db')],
      simulation: sim(1000, 50),
    };
  }
  it('sem health check, a réplica caída do app continua recebendo tráfego: a disponibilidade cai', () => {
    expect(evaluateSimulation(lbApp(false)).availability).toBeLessThan(evaluateSimulation(lbApp(true)).availability);
  });
  it('o failover do primário SQL (réplica promovida pelo próprio banco) não depende do health check do balanceador', () => {
    const on = evaluateSimulation(lbApp(true));
    const off = evaluateSimulation(lbApp(false));
    const appOnly = (ev: typeof on) => ev.availability;
    // tirar o health check do LB custa só a parte do app (3 réplicas sem failover), nunca a do banco
    const g = lbApp(false);
    g.nodes = g.nodes.map((n) => (n.id === 'db' ? { ...n, config: sql(1) } : n));
    const offNoReplica = evaluateSimulation(g);
    expect(appOnly(off)).toBeGreaterThan(appOnly(offNoReplica));
    expect(on.availability - off.availability).toBeLessThan(0.6);
  });
});

describe('Monitoring e Logging ficam fora do caminho crítico', () => {
  function observed(rps: number): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('lb', 'load_balancer'), node('app', 'app_server', 40), node('cache', 'cache_redis', 3), node('db', 'nosql_db', 1, { kind: 'nosql_db', accessPattern: 'read_write', topologyRole: 'primary', model: 'document', shardCount: 20, consistency: 'quorum' } as unknown as ComponentConfig), node('mon', 'monitoring'), node('log', 'logging')],
      edges: [edge('c', 'lb'), edge('lb', 'app'), edge('app', 'cache'), edge('app', 'db'), edge('lb', 'mon'), edge('app', 'mon'), edge('cache', 'mon'), edge('db', 'mon'), edge('lb', 'log'), edge('app', 'log')],
      simulation: sim(rps, 90),
    };
  }
  it('não somam latência nem derrubam requisição', () => {
    const g = observed(20_000);
    const bare = { ...g, nodes: g.nodes.filter((n) => n.id !== 'mon' && n.id !== 'log'), edges: g.edges.filter((e) => e.to !== 'mon' && e.to !== 'log') };
    expect(evaluateSimulation(g).readLatency).toEqual(evaluateSimulation(bare).readLatency);
    expect(evaluateSimulation(g).availability).toBe(evaluateSimulation(bare).availability);
  });
  it('nunca viram gargalo (BOTTLENECK) só por observar muitas peças sob carga alta', () => {
    const g = observed(60_000);
    expect(codes(g).filter((c) => c.includes(':mon') || c.includes(':log'))).toEqual([]);
    const ev = evaluateSimulation(g);
    expect(ev.nodes.mon).toBe('warn');
    expect(ev.reasonCodes.mon?.code).toBe('observability-sampled');
  });
});

describe('CDN na frente da origem', () => {
  function site(hit: number): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('cdn', 'cdn', 1, { kind: 'cdn', hitRate: hit, ttlSeconds: 3600, edgeRegions: 10 } as unknown as ComponentConfig), node('lb', 'load_balancer'), node('app', 'app_server', 4), node('db', 'sql_db', 1, sql(2))],
      edges: [edge('c', 'cdn'), edge('cdn', 'lb'), edge('lb', 'app'), edge('app', 'db')],
      simulation: sim(10_000, 90),
    };
  }
  it('a origem recebe só as leituras que erram a borda e todas as escritas', () => {
    const g = site(80);
    const ev = evaluateSimulation(g);
    const hit = (normalizeGraph(g).nodes.find((n) => n.id === 'cdn')!.config as { hitRate: number }).hitRate / 100;
    expect(ev.edgeRps['cdn-lb']).toBe(Math.round(9000 * (1 - hit) + 1000));
  });
  it('acerto de borda responde perto do usuário: leitura mediana bem abaixo do RTT até a origem', () => {
    const ev = evaluateSimulation(site(95));
    expect(ev.readLatency.p50).toBeLessThan(30);
    expect(ev.writeLatency.p50).toBeGreaterThan(30);
  });
});

describe('Search Engine indexa fora do caminho da escrita', () => {
  function shop(): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('app', 'app_server', 4), node('db', 'sql_db', 1, sql(2)), node('relay', 'outbox_relay'), node('k', 'kafka'), node('idx', 'worker', 8), node('search', 'search_engine')],
      edges: [edge('c', 'app'), edge('app', 'db'), edge('app', 'search'), edge('db', 'relay'), edge('relay', 'k'), edge('k', 'idx'), edge('idx', 'search')],
      simulation: sim(2000, 80),
    };
  }
  it('o app só lê do índice; quem escreve nele é o indexador, no ritmo dele', () => {
    const ev = evaluateSimulation(shop());
    expect(ev.edgeRps['app-search']).toBe(1600);
    // 3 partitions: the indexers write 300/s; the rest of the 400 events/s waits in the log
    expect(ev.edgeRps['idx-search']).toBe(300);
    expect(ev.runtime.search!.droppedRps).toBe(0);
    expect(ev.runtime.k!.queueLagSeconds).toBeGreaterThan(0);
  });
  it('a escrita do cliente não espera o índice', () => {
    const g = shop();
    const without = { ...g, nodes: g.nodes.filter((n) => !['relay', 'k', 'idx'].includes(n.id)), edges: g.edges.filter((e) => !['db-relay', 'relay-k', 'k-idx', 'idx-search'].includes(e.id)) };
    expect(evaluateSimulation(g).writeLatency.p50).toBeLessThan(evaluateSimulation(without).writeLatency.p50 + 5);
  });
});

describe('Outbox Relay e broker fora', () => {
  it('broker caído vira atraso no relay; a escrita do cliente continua terminando no commit', async () => {
    const { neutralChaosEffects } = await import('../resilience/chaos-modifiers');
    const g: ArchitectureGraph = {
      nodes: [node('c', 'client_web'), node('app', 'app_server', 3), node('db', 'sql_db', 1, sql(2)), node('relay', 'outbox_relay', 2), node('k', 'kafka'), node('w', 'worker', 4)],
      edges: [edge('c', 'app'), edge('app', 'db'), edge('db', 'relay'), edge('relay', 'k'), edge('k', 'w')],
      simulation: sim(1000, 50),
    };
    const fx = neutralChaosEffects();
    fx.capacityMultiplierByNode.k = 0;
    const calm = evaluateSimulation(g);
    const down = evaluateSimulation(g, fx);
    expect(down.availability).toBe(calm.availability);
    expect(down.runtime.relay!.queueLagSeconds).toBeGreaterThan(0);
  });
});

describe('Worker grava num banco mais lento do que ele', () => {
  it('o banco atrás do worker não recusa: o worker anda no ritmo do banco e o resto espera na fila', () => {
    const g: ArchitectureGraph = {
      nodes: [node('c', 'client_web'), node('app', 'app_server', 4), node('q', 'message_queue'), node('w', 'worker', 30, { kind: 'worker', concurrency: 4, dlq: true } as unknown as ComponentConfig), node('db', 'sql_db', 1, sql(1))],
      edges: [edge('c', 'app'), edge('app', 'q'), edge('q', 'w'), edge('w', 'db')],
      simulation: sim(3000, 0),
    };
    const ev = evaluateSimulation(g);
    expect(ev.runtime.db!.droppedRps).toBe(0);
    expect(ev.runtime.db!.utilization).toBe(1);
    expect(ev.nodes.db).toBe('warn');
    expect(ev.runtime.w!.servedRps).toBe(1200);
    expect(ev.pacedBy).toEqual({ w: 'db' });
    expect(ev.reasonCodes.w?.code).toBe('consumer-waits-store');
    expect(ev.runtime.q!.queueLagSeconds).toBeGreaterThan(0);
    const lag = analyzeTopology(g).find((f) => f.code === 'QUEUE_LAG')!;
    expect(lag.nodeIds).toEqual(['q', 'w', 'db']);
    expect(lag.reasonPt).toContain('mais consumidores não drenam');
    expect(codes(g).filter((c) => c.startsWith('BOTTLENECK'))).toEqual([]);
  });
  it('banco compartilhado: as escritas síncronas do app chegam primeiro e o worker usa só a folga', () => {
    const g: ArchitectureGraph = {
      nodes: [node('c', 'client_web'), node('app', 'app_server', 4), node('db', 'sql_db', 1, sql(1)), node('q', 'message_queue'), node('w', 'worker', 30, { kind: 'worker', concurrency: 4, dlq: true } as unknown as ComponentConfig)],
      edges: [edge('c', 'app'), edge('app', 'db'), edge('app', 'q'), edge('q', 'w'), edge('w', 'db')],
      simulation: sim(1000, 0),
    };
    const ev = evaluateSimulation(g);
    expect(ev.runtime.db!.droppedRps).toBe(0);
    expect(ev.edgeRps['w-db']).toBe(200);
    expect(ev.availability).toBeGreaterThan(98);
  });
  it('leitura síncrona que só chega ao banco depois da fila (por um nó que a fila também alimenta) entra na conta antes do worker', () => {
    const g: ArchitectureGraph = {
      nodes: [
        node('c', 'client_web'), node('app', 'app_server', 8), node('tl', 'cache_redis'),
        node('db', 'nosql_db', 1, { kind: 'nosql_db', accessPattern: 'read_write', topologyRole: 'primary', model: 'document', shardCount: 4, consistency: 'quorum' } as unknown as ComponentConfig),
        node('k', 'kafka', 1, { kind: 'kafka', durability: 'disk', partitionCount: 24, retentionHours: 168, replicationFactor: 3 } as unknown as ComponentConfig),
        node('w', 'worker', 40, { kind: 'worker', concurrency: 64, dlq: true } as unknown as ComponentConfig), node('rank', 'microservice', 4),
      ],
      // the rank service writes the timeline cache, which writes through to the database: it reaches the database only after the log
      edges: [edge('c', 'app'), edge('app', 'tl'), edge('tl', 'db'), edge('app', 'k'), edge('k', 'w'), edge('w', 'db'), edge('k', 'rank'), edge('rank', 'tl')],
      simulation: { ...sim(12_000, 50), fanOut: [{ from: 'kafka', to: 'worker', factor: 10 }] },
    };
    const ev = evaluateSimulation(g);
    expect(ev.runtime.db!.droppedRps).toBe(0);
    expect(ev.runtime.db!.utilization).toBeLessThanOrEqual(1);
    expect(ev.pacedBy).toEqual({ w: 'db' });
    expect(ev.edgeRps['rank-tl']).toBeGreaterThan(0);
    expect(ev.runtime.k!.queueLagSeconds).toBeGreaterThan(0);
  });
});

describe('Notification atrás de fila', () => {
  it('o serviço de push puxa no ritmo dele e o excesso espera no tópico', () => {
    const g: ArchitectureGraph = {
      nodes: [node('c', 'client_mobile'), node('app', 'app_server', 4), node('ps', 'pub_sub'), node('push', 'notification')],
      edges: [edge('c', 'app'), edge('app', 'ps'), edge('ps', 'push')],
      simulation: sim(3000, 0),
    };
    const ev = evaluateSimulation(g);
    expect(ev.runtime.push!.droppedRps).toBe(0);
    expect(ev.nodes.push).toBe('warn');
    expect(ev.runtime.ps!.queueLagSeconds).toBeGreaterThan(0);
  });
});

const nosql = (shards: number, consistency: 'one' | 'quorum' | 'all' = 'quorum'): ComponentConfig => ({ kind: 'nosql_db', accessPattern: 'read_write', topologyRole: 'primary', model: 'kv', shardCount: shards, consistency } as unknown as ComponentConfig);
const lbHc = (): ComponentConfig => ({ kind: 'lb', algorithm: 'round_robin', healthCheck: true } as unknown as ComponentConfig);
const compute = (vcpu: number, stateless = true): ComponentConfig => ({ kind: 'compute', stateless, vcpu, maxRpsPerReplica: 0 } as unknown as ComponentConfig);
const cacheCfg = (maxMemoryGb: number, ttlSeconds = 3600): ComponentConfig => ({ kind: 'cache', hitRate: 0, eviction: 'lru', maxMemoryGb, ttlSeconds } as unknown as ComponentConfig);

describe('App Server: computação sem estado que escala em réplicas', () => {
  function web(replicas: number, rps: number, app?: ComponentConfig): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('lb', 'load_balancer', 1, lbHc()), node('app', 'app_server', replicas, app), node('db', 'nosql_db', 1, nosql(16))],
      edges: [edge('c', 'lb'), edge('lb', 'app'), edge('app', 'db')],
      simulation: sim(rps, 90),
    };
  }
  it('o dobro de réplicas atende o dobro antes de recusar; acima da capacidade ele recusa o excesso e vira gargalo', () => {
    const two = evaluateSimulation(web(2, 6000));
    expect(two.runtime.app!.servedRps).toBe(4000);
    expect(two.runtime.app!.droppedRps).toBe(2000);
    expect(two.nodes.app).toBe('hot');
    expect(codes(web(2, 6000))).toContain('BOTTLENECK:app');
    const four = evaluateSimulation(web(4, 6000));
    expect(four.runtime.app!.servedRps).toBe(6000);
    expect(four.availability).toBeGreaterThan(two.availability);
  });
  it('instância maior rende mais por réplica: 8 vCPU atendem o dobro de 4 vCPU', () => {
    expect(evaluateSimulation(web(2, 6000, compute(8))).runtime.app!.servedRps).toBe(6000);
    expect(evaluateSimulation(web(2, 6000, compute(4))).runtime.app!.servedRps).toBe(4000);
  });
  it('perto do limite as requisições esperam na fila: o p95 sobe antes de qualquer recusa', () => {
    const calm = evaluateSimulation(web(4, 3000));
    const busy = evaluateSimulation(web(4, 7600));
    expect(busy.runtime.app!.droppedRps).toBe(0);
    expect(busy.readLatency.p95).toBeGreaterThan(calm.readLatency.p95);
    expect(busy.nodes.app).toBe('warn');
  });
  it('uma réplica só é ponto único de falha; três atrás do balanceador com health check aguentam a queda de uma', () => {
    expect(evaluateSimulation(web(1, 500)).availability).toBeLessThan(evaluateSimulation(web(3, 500)).availability);
    expect(codes(web(1, 500))).toContain('SPOF:app');
    expect(codes(web(3, 500))).not.toContain('SPOF:app');
  });
  it('mais réplicas de app não resolvem um banco no limite: o app só repassa mais carga para ele', () => {
    const slowDb = (replicas: number): ArchitectureGraph => ({ ...web(replicas, 6000), nodes: web(replicas, 6000).nodes.map((n) => (n.id === 'db' ? node('db', 'sql_db', 1, sql(1)) : n)) });
    const few = evaluateSimulation(slowDb(4));
    const many = evaluateSimulation(slowDb(12));
    expect(few.nodes.db).toBe('hot');
    expect(many.nodes.db).toBe('hot');
    expect(many.availability).toBeLessThanOrEqual(few.availability + 0.5);
  });
});

describe('Cache (Redis) na frente do banco', () => {
  function cached(rps: number, opts: { cache?: ComponentConfig; replicas?: number; inSeries?: boolean } = {}): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('app', 'app_server', 8), node('cache', 'cache_redis', opts.replicas ?? 1, opts.cache), node('db', 'sql_db', 1, sql(1))],
      edges: opts.inSeries ? [edge('c', 'app'), edge('app', 'cache'), edge('cache', 'db')] : [edge('c', 'app'), edge('app', 'cache'), edge('app', 'db')],
      simulation: sim(rps, 90),
    };
  }
  const hitOf = (g: ArchitectureGraph) => (normalizeGraph(g).nodes.find((n) => n.id === 'cache')!.config as { hitRate: number }).hitRate / 100;
  it('acerto não chega ao banco: o banco vê só os misses e as escritas', () => {
    const g = cached(8000);
    expect(evaluateSimulation(g).edgeRps['app-db']).toBe(Math.round(7200 * (1 - hitOf(g)) + 800));
  });
  it('cache caído joga todas as leituras no banco (thundering herd): o banco que estava folgado passa do limite', async () => {
    const { neutralChaosEffects } = await import('../resilience/chaos-modifiers');
    const fx = neutralChaosEffects();
    fx.capacityMultiplierByNode.cache = 0;
    const calm = evaluateSimulation(cached(8000));
    const down = evaluateSimulation(cached(8000), fx);
    expect(calm.nodes.db).not.toBe('hot');
    expect(down.edgeRps['app-db']).toBe(8000);
    expect(down.nodes.db).toBe('hot');
    expect(down.availability).toBeLessThan(calm.availability - 20);
  });
  it('cache caído vira miss, nunca erro: com folga no banco a disponibilidade fica igual à de quem não tem cache', async () => {
    const { neutralChaosEffects } = await import('../resilience/chaos-modifiers');
    const fx = neutralChaosEffects();
    fx.capacityMultiplierByNode.cache = 0;
    const g = cached(1000);
    const bare: ArchitectureGraph = { ...g, nodes: g.nodes.filter((n) => n.id !== 'cache'), edges: g.edges.filter((e) => e.to !== 'cache') };
    expect(evaluateSimulation(g, fx).availability).toBe(evaluateSimulation(bare).availability);
  });
  it('banco fora do ar: os acertos continuam respondendo do cache', async () => {
    const { neutralChaosEffects } = await import('../resilience/chaos-modifiers');
    const fx = neutralChaosEffects();
    fx.capacityMultiplierByNode.db = 0;
    const g = cached(1000);
    const ev = evaluateSimulation(g, fx);
    expect(ev.availability).toBeGreaterThan(0.9 * hitOf(g) * 100 - 1);
    expect(ev.availability).toBeLessThan(0.9 * hitOf(g) * 100 + 1);
  });
  it('TTL curto expira as chaves e manda mais leituras ao banco; mais memória guarda mais chaves e manda menos', () => {
    const db = (g: ArchitectureGraph) => evaluateSimulation(g).edgeRps['app-db']!;
    expect(db(cached(8000, { cache: cacheCfg(4, 30) }))).toBeGreaterThan(db(cached(8000, { cache: cacheCfg(4, 3600) })));
    expect(db(cached(8000, { cache: cacheCfg(32) }))).toBeLessThan(db(cached(8000, { cache: cacheCfg(4) })));
  });
  it('réplica de cache é cópia: soma vazão e sobrevive à queda de um nó, mas não soma memória', () => {
    expect(hitOf(cached(8000, { replicas: 3 }))).toBe(hitOf(cached(8000, { replicas: 1 })));
    expect(evaluateSimulation(cached(8000, { replicas: 3 })).runtime.cache!.capacityRps).toBe(3 * evaluateSimulation(cached(8000)).runtime.cache!.capacityRps);
    expect(codes(cached(8000, { replicas: 3 }))).not.toContain('SPOF:cache');
  });
  it('cache em série (write-through) repassa cada escrita ao banco uma vez só', () => {
    const g = cached(8000, { inSeries: true });
    expect(evaluateSimulation(g).edgeRps['cache-db']).toBe(Math.round(7200 * (1 - hitOf(g)) + 800));
  });
});

describe('Banco SQL: primário, réplicas de leitura e shards', () => {
  function db(cfg: Record<string, unknown>, rps: number, readRatio: number): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('app', 'app_server', 10), node('db', 'sql_db', 1, { ...(sql(1) as object), ...cfg } as unknown as ComponentConfig)],
      edges: [edge('c', 'app'), edge('app', 'db')],
      simulation: sim(rps, readRatio),
    };
  }
  it('réplicas de leitura escalam leitura, nunca escrita', () => {
    expect(evaluateSimulation(db({}, 9000, 100)).nodes.db).toBe('hot');
    expect(evaluateSimulation(db({ replicationFactor: 2 }, 9000, 100)).nodes.db).not.toBe('hot');
    const w1 = evaluateSimulation(db({}, 3000, 0));
    const w3 = evaluateSimulation(db({ replicationFactor: 3 }, 3000, 0));
    expect(w3.runtime.db!.servedRps).toBe(w1.runtime.db!.servedRps);
    expect(w3.nodes.db).toBe('hot');
  });
  it('shards dividem as escritas entre primários; chave quente concentra num shard e devolve o gargalo', () => {
    expect(evaluateSimulation(db({ shardCount: 3 }, 3000, 0)).runtime.db!.droppedRps).toBe(0);
    expect(evaluateSimulation(db({ shardCount: 3, keySkew: 80 }, 3000, 0)).nodes.db).toBe('hot');
    expect(codes(db({ shardCount: 3, keySkew: 80 }, 3000, 0))).toContain('HOT_PARTITION:db');
  });
  it('réplica de leitura não aceita escrita: sem primário no caminho, a escrita falha e o juiz aponta', () => {
    const g = db({ topologyRole: 'replica' }, 2000, 50);
    const ev = evaluateSimulation(g);
    expect(ev.edgeRps['app-db']).toBe(1000);
    expect(ev.availability).toBeLessThan(51);
    expect(codes(g)).toContain('WRITE_TO_READ_REPLICA:app,db');
  });
  it('com fator ≥ 2 uma réplica é promovida quando o primário cai: mais disponível e sem SPOF', () => {
    expect(evaluateSimulation(db({ replicationFactor: 2 }, 500, 50)).availability).toBeGreaterThan(evaluateSimulation(db({}, 500, 50)).availability);
    expect(codes(db({}, 500, 50))).toContain('SPOF:db');
    expect(codes(db({ replicationFactor: 2 }, 500, 50))).not.toContain('SPOF:db');
  });
  it('escrita custa mais que leitura, e consistência forte com réplicas espera a cópia antes de confirmar', () => {
    const ev = evaluateSimulation(db({ replicationFactor: 2 }, 500, 50));
    expect(ev.writeLatency.p50).toBeGreaterThan(ev.readLatency.p50);
    expect(evaluateSimulation(db({ replicationFactor: 2, consistency: 'strong' }, 500, 50)).writeLatency.p50).toBeGreaterThan(ev.writeLatency.p50);
  });
});

describe('Banco NoSQL: particionado, consistência ajustável', () => {
  function kv(shards: number, consistency: 'one' | 'quorum' | 'all', rps: number, readRatio: number): ArchitectureGraph {
    return { nodes: [node('c', 'client_web'), node('app', 'app_server', 40), node('db', 'nosql_db', 1, nosql(shards, consistency))], edges: [edge('c', 'app'), edge('app', 'db')], simulation: sim(rps, readRatio) };
  }
  it('shards escalam leitura e escrita juntas', () => {
    expect(evaluateSimulation(kv(1, 'quorum', 8000, 0)).nodes.db).toBe('hot');
    expect(evaluateSimulation(kv(2, 'quorum', 8000, 0)).runtime.db!.droppedRps).toBe(0);
    expect(evaluateSimulation(kv(1, 'quorum', 15_000, 100)).nodes.db).toBe('hot');
    expect(evaluateSimulation(kv(2, 'quorum', 15_000, 100)).runtime.db!.droppedRps).toBe(0);
  });
  it('esperar mais cópias custa latência e disponibilidade: all < quorum ≤ one', () => {
    const one = evaluateSimulation(kv(2, 'one', 2000, 50));
    const quorum = evaluateSimulation(kv(2, 'quorum', 2000, 50));
    const all = evaluateSimulation(kv(2, 'all', 2000, 50));
    expect(all.availability).toBeLessThan(quorum.availability);
    expect(quorum.availability).toBeLessThanOrEqual(one.availability);
    expect(all.writeLatency.p50).toBeGreaterThan(quorum.writeLatency.p50);
    expect(quorum.writeLatency.p50).toBeGreaterThan(one.writeLatency.p50);
  });
});

describe('Peças de passagem na borda: API Gateway, Reverse Proxy e WAF', () => {
  function front(type: ComponentType | null, replicas = 1, config?: ComponentConfig, rps = 2000): ArchitectureGraph {
    const nodes = [node('c', 'client_web'), ...(type ? [node('front', type, replicas, config)] : []), node('app', 'app_server', 4), node('db', 'nosql_db', 1, nosql(4))];
    const edges = type ? [edge('c', 'front'), edge('front', 'app'), edge('app', 'db')] : [edge('c', 'app'), edge('app', 'db')];
    return { nodes, edges, simulation: sim(rps, 80) };
  }
  const gw = (timeoutMs = 3000): ComponentConfig => ({ kind: 'api_gateway', authRequired: true, timeoutMs, retryMax: 0 } as unknown as ComponentConfig);
  it('cada uma soma poucos milissegundos e passa adiante tudo que recebe', () => {
    const bare = evaluateSimulation(front(null));
    for (const [type, cfg] of [['api_gateway', gw()], ['reverse_proxy', undefined], ['waf', undefined]] as const) {
      const ev = evaluateSimulation(front(type, 2, cfg));
      expect(ev.edgeRps['front-app']).toBe(2000);
      expect(ev.readLatency.p50 - bare.readLatency.p50).toBeGreaterThan(0);
      expect(ev.readLatency.p50 - bare.readLatency.p50).toBeLessThanOrEqual(5);
    }
  });
  it('API Gateway rodado por você com uma réplica é ponto único de falha; o WAF gerenciado não derruba nada sozinho', () => {
    expect(evaluateSimulation(front('api_gateway', 1, gw())).availability).toBeLessThan(evaluateSimulation(front('api_gateway', 2, gw())).availability);
    expect(codes(front('api_gateway', 1, gw()))).toContain('SPOF:front');
    expect(evaluateSimulation(front('waf', 1)).availability).toBeGreaterThan(evaluateSimulation(front(null)).availability - 0.02);
  });
  it('timeout do gateway: o que passa do prazo vira erro em vez de ficar pendurado', () => {
    // 6.000 req/s on 4 app replicas (8.000/s) with a database at its limit: slow tail
    const slow = (t: number): ArchitectureGraph => ({ ...front('api_gateway', 2, gw(t), 6000), nodes: front('api_gateway', 2, gw(t), 6000).nodes.map((n) => (n.id === 'db' ? node('db', 'sql_db', 1, sql(2)) : n)) });
    const long = evaluateSimulation(slow(30_000));
    const short = evaluateSimulation(slow(100));
    expect(short.availability).toBeLessThan(long.availability);
    expect(short.readLatency.p99).toBeLessThanOrEqual(100 + 30 + 1);
  });
});

describe('Microservices: cada salto custa', () => {
  it('uma cadeia de serviços soma a latência de cada salto e multiplica a chance de falha de cada um', () => {
    const chain = (n: number, replicas: number): ArchitectureGraph => {
      const ids = Array.from({ length: n }, (_, i) => `s${i}`);
      return {
        nodes: [node('c', 'client_web'), ...ids.map((id) => node(id, 'microservice', replicas)), node('db', 'nosql_db', 1, nosql(2))],
        edges: [edge('c', 's0'), ...ids.slice(1).map((id, i) => edge(ids[i]!, id)), edge(ids[n - 1]!, 'db')],
        simulation: sim(1000, 80),
      };
    };
    const one = evaluateSimulation(chain(1, 1));
    const three = evaluateSimulation(chain(3, 1));
    expect(three.readLatency.p50).toBeGreaterThan(one.readLatency.p50 + 2 * 8);
    expect(three.availability).toBeLessThan(one.availability - 0.5);
    expect(evaluateSimulation(chain(3, 3)).availability).toBeGreaterThan(three.availability);
  });
});

describe('WebSocket Gateway: o limite são as conexões abertas', () => {
  it('poucas mensagens por segundo, mas usuários conectados demais esgotam as réplicas', () => {
    const ws = (users: number, replicas: number): ArchitectureGraph => ({
      nodes: [node('c', 'client_mobile'), node('ws', 'websocket_gateway', replicas), node('ps', 'pub_sub'), node('push', 'worker', 4)],
      edges: [edge('c', 'ws'), edge('ws', 'ps'), edge('ps', 'push')],
      simulation: { ...sim(500, 50), concurrentUsers: users },
    });
    expect(evaluateSimulation(ws(150_000, 2)).nodes.ws).not.toBe('hot');
    expect(evaluateSimulation(ws(500_000, 2)).nodes.ws).toBe('hot');
    expect(evaluateSimulation(ws(500_000, 6)).nodes.ws).not.toBe('hot');
  });
});

describe('Object Storage: barato, durável e mais lento que um banco', () => {
  const store = (cls: 'hot' | 'cold'): ArchitectureGraph => ({
    nodes: [node('c', 'client_web'), node('app', 'app_server', 4), node('s3', 'object_storage', 1, { kind: 'object_storage', storageClass: cls, replication: 'single_region' } as unknown as ComponentConfig)],
    edges: [edge('c', 'app'), edge('app', 's3')],
    simulation: sim(1000, 90),
  });
  it('cada objeto leva dezenas de ms (bem mais que uma leitura de banco) e a classe fria demora mais para ler', () => {
    const hot = evaluateSimulation(store('hot'));
    const db = evaluateSimulation({ ...store('hot'), nodes: [node('c', 'client_web'), node('app', 'app_server', 4), node('s3', 'nosql_db', 1, nosql(1))] });
    expect(hot.readLatency.p50).toBeGreaterThan(db.readLatency.p50 + 20);
    expect(evaluateSimulation(store('cold')).readLatency.p50).toBeGreaterThan(hot.readLatency.p50 + 100);
  });
  it('é gerenciado: uma unidade só não é ponto único de falha', () => {
    expect(codes(store('hot')).filter((c) => c.startsWith('SPOF:s3'))).toEqual([]);
    expect(evaluateSimulation(store('hot')).availability).toBeGreaterThan(99.4);
  });
});

describe('DNS: o cliente guarda a resposta e não pergunta a cada requisição', () => {
  function site(rps: number, withDns: boolean, engineRules?: 'v3'): ArchitectureGraph {
    const tail = [node('lb', 'load_balancer', 8), node('app', 'app_server', 200), node('db', 'nosql_db', 1, nosql(64, 'one'))];
    return {
      nodes: [node('c', 'client_web'), ...(withDns ? [node('dns', 'dns')] : []), ...tail],
      edges: [...(withDns ? [edge('c', 'dns'), edge('dns', 'lb')] : [edge('c', 'lb')]), edge('lb', 'app'), edge('app', 'db')],
      simulation: { ...sim(rps, 95), ...(engineRules ? { engineRules } : {}) },
    };
  }
  it('com 300 mil req/s o DNS só vê as consultas de quem não tem a resposta guardada: não vira gargalo', () => {
    const ev = evaluateSimulation(site(300_000, true));
    expect(ev.nodes.dns).toBe('ok');
    expect(ev.runtime.dns!.utilization).toBeLessThan(0.05);
    expect(ev.edgeRps['dns-lb']).toBe(300_000);
    expect(codes(site(300_000, true)).filter((c) => c.endsWith(':dns'))).toEqual([]);
    expect(ev.availability).toBeCloseTo(evaluateSimulation(site(300_000, false)).availability, 1);
  });
  it('a requisição que já sabe o endereço não paga o DNS: a latência fica igual à de quem não desenhou o DNS', () => {
    const withDns = evaluateSimulation(site(2000, true));
    const without = evaluateSimulation(site(2000, false));
    expect(withDns.readLatency.p50).toBe(without.readLatency.p50);
    expect(withDns.readLatency.p99).toBe(without.readLatency.p99);
  });
  it('DNS fora do ar derruba o site: a queda dura mais que o TTL guardado nos clientes', async () => {
    const { neutralChaosEffects } = await import('../resilience/chaos-modifiers');
    const fx = neutralChaosEffects();
    fx.capacityMultiplierByNode.dns = 0;
    expect(evaluateSimulation(site(2000, true), fx).availability).toBeLessThan(1);
  });
  it('o Ultimato (ruleset v3) mantém o DNS no caminho de toda requisição', () => {
    expect(evaluateSimulation(site(300_000, true, 'v3')).nodes.dns).toBe('hot');
  });
});

describe('Serverless: escala sozinho até o limite de concorrência da conta', () => {
  function fn(rps: number, replicas = 1, engineRules?: 'v3'): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_mobile'), node('f', 'serverless', replicas), node('db', 'nosql_db', 1, nosql(16, 'one'))],
      edges: [edge('c', 'f'), edge('f', 'db')],
      simulation: { ...sim(rps, 100), ...(engineRules ? { engineRules } : {}) },
    };
  }
  it('sobe instâncias sozinho: 30 mil req/s passam sem você escolher réplicas', () => {
    const ev = evaluateSimulation(fn(30_000));
    expect(ev.runtime.f!.droppedRps).toBe(0);
    expect(ev.nodes.f).not.toBe('hot');
  });
  it('réplicas não mudam nada: a plataforma decide quantas instâncias rodam', () => {
    const one = evaluateSimulation(fn(30_000, 1));
    const five = evaluateSimulation(fn(30_000, 5));
    expect(five.runtime.f!.capacityRps).toBe(one.runtime.f!.capacityRps);
    expect(five.availability).toBe(one.availability);
    expect(five.readLatency).toEqual(one.readLatency);
  });
  it('acima do limite de execuções simultâneas a plataforma recusa o excesso (throttling) e o motivo diz que réplica não resolve', () => {
    const ev = evaluateSimulation(fn(60_000, 4));
    expect(ev.nodes.f).toBe('hot');
    expect(ev.runtime.f!.droppedRps).toBeGreaterThan(0);
    expect(ev.reasonCodes.f?.code).toBe('serverless-concurrency');
    expect(codes(fn(60_000, 4))).toContain('BOTTLENECK:f');
  });
  it('sem custo parado: a conta acompanha o número de requisições', () => {
    const cost = (rps: number) => evaluateSimulation(fn(rps)).costByNode!.f!;
    expect(cost(2000)).toBeCloseTo(2 * cost(1000), 0);
  });
  it('o Ultimato (ruleset v3) mantém a capacidade antiga por réplica', () => {
    expect(evaluateSimulation(fn(30_000, 1, 'v3')).nodes.f).toBe('hot');
  });
});

describe('Peças que você roda sozinho: uma réplica só é ponto único de falha', () => {
  const chainOf = (type: ComponentType, replicas: number, engineRules?: 'v3'): ArchitectureGraph => ({
    nodes: [node('c', 'client_web'), node('lb', 'load_balancer', 1, lbHc()), node('x', type, replicas), node('app', 'app_server', 3), node('db', 'nosql_db', 1, nosql(2))],
    edges: [edge('c', 'lb'), edge('lb', 'x'), edge('x', 'app'), edge('app', 'db')],
    simulation: { ...sim(500, 80), ...(engineRules ? { engineRules } : {}) },
  });
  for (const type of ['microservice', 'auth_service', 'websocket_gateway', 'reverse_proxy'] as const) {
    it(`${type}: com 1 réplica derruba o caminho como um App Server sozinho, e o juiz aponta SPOF`, () => {
      expect(evaluateSimulation(chainOf(type, 1)).availability).toBeLessThan(evaluateSimulation(chainOf(type, 2)).availability);
      expect(codes(chainOf(type, 1))).toContain('SPOF:x');
      expect(codes(chainOf(type, 2))).not.toContain('SPOF:x');
    });
  }
  it('o Ultimato (ruleset v3) mantém a lista antiga de SPOF', () => {
    expect(codes(chainOf('reverse_proxy', 1, 'v3'))).not.toContain('SPOF:x');
  });
});

describe('Clientes (web e mobile): de onde vem a carga', () => {
  it('nunca viram gargalo nem SPOF, e dois clientes dividem a carga', () => {
    const g: ArchitectureGraph = {
      nodes: [node('w', 'client_web'), node('m', 'client_mobile'), node('lb', 'load_balancer', 1, lbHc()), node('app', 'app_server', 3), node('db', 'nosql_db', 1, nosql(2))],
      edges: [edge('w', 'lb'), edge('m', 'lb'), edge('lb', 'app'), edge('app', 'db')],
      simulation: sim(3000, 80),
    };
    const ev = evaluateSimulation(g);
    expect(ev.edgeRps['w-lb']).toBe(1500);
    expect(ev.edgeRps['m-lb']).toBe(1500);
    expect(codes(g).filter((c) => c.endsWith(':w') || c.endsWith(':m'))).toEqual([]);
    expect([ev.nodes.w, ev.nodes.m]).toEqual(['ok', 'ok']);
  });
});

describe('Auth Service: JWT valida local, sessão no servidor consulta a cada requisição', () => {
  const auth = (sessionStore: 'jwt' | 'redis' | 'sticky', tokenTtlSec = 3600): ComponentConfig => ({ kind: 'auth', tokenTtlSec, mfa: false, sessionStore } as unknown as ComponentConfig);
  const gw = (): ComponentConfig => ({ kind: 'api_gateway', authRequired: true, timeoutMs: 3000, retryMax: 0 } as unknown as ComponentConfig);
  /** O desenho da ficha: o gateway confere com o auth e encaminha aos serviços. */
  function login(rps: number, cfg: ComponentConfig, opts: { series?: boolean; engineRules?: 'v3' } = {}): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('gw', 'api_gateway', 2, gw()), node('auth', 'auth_service', 2, cfg), node('users', 'sql_db', 1, sql(2)), node('app', 'app_server', 12), node('db', 'nosql_db', 1, nosql(16, 'one'))],
      edges: opts.series
        ? [edge('c', 'gw'), edge('gw', 'auth'), edge('auth', 'users'), edge('auth', 'app'), edge('app', 'db')]
        : [edge('c', 'gw'), edge('gw', 'auth'), edge('auth', 'users'), edge('gw', 'app'), edge('app', 'db')],
      simulation: { ...sim(rps, 80), ...(opts.engineRules ? { engineRules: opts.engineRules } : {}) },
    };
  }
  it('com JWT só login e refresh chegam ao Auth: 20 mil req/s passam por 2 réplicas (10 mil/s) e todas chegam ao app', () => {
    const g = login(20_000, auth('jwt'));
    const ev = evaluateSimulation(g);
    expect(ev.edgeRps['gw-app']).toBe(20_000);
    expect(ev.edgeRps['gw-auth']).toBeLessThan(20_000 * 0.02);
    expect(ev.edgeRps['auth-users']).toBe(ev.edgeRps['gw-auth']);
    expect(ev.nodes.auth).toBe('ok');
    expect(codes(g)).not.toContain('BOTTLENECK:auth');
  });
  it('com sessão no servidor (cache ou sticky) toda requisição consulta a sessão: o Auth vê as 20 mil/s e vira gargalo', () => {
    for (const store of ['redis', 'sticky'] as const) {
      const g = login(20_000, auth(store));
      const ev = evaluateSimulation(g);
      expect(ev.edgeRps['gw-auth']).toBe(20_000);
      expect(ev.nodes.auth).toBe('hot');
      expect(codes(g)).toContain('BOTTLENECK:auth');
    }
  });
  it('consultar a sessão custa um salto a mais em toda requisição; com JWT a mediana não paga o Auth', () => {
    const jwt = evaluateSimulation(login(2000, auth('jwt')));
    const session = evaluateSimulation(login(2000, auth('redis')));
    expect(session.readLatency.p50).toBeGreaterThan(jwt.readLatency.p50 + 3);
  });
  it('token com validade curta faz o app renovar mais: mais carga no Auth', () => {
    const load = (ttl: number) => evaluateSimulation(login(20_000, auth('jwt', ttl))).edgeRps['gw-auth']!;
    expect(load(60)).toBeGreaterThan(5 * load(3600));
  });
  it('Auth fora do ar com JWT: quem já tem token continua usando; com sessão no servidor ninguém passa', async () => {
    const { neutralChaosEffects } = await import('../resilience/chaos-modifiers');
    const fx = neutralChaosEffects();
    fx.capacityMultiplierByNode.auth = 0;
    expect(evaluateSimulation(login(2000, auth('jwt')), fx).availability).toBeGreaterThan(95);
    expect(evaluateSimulation(login(2000, auth('redis')), fx).availability).toBeLessThan(5);
  });
  it('Auth desenhado no meio do caminho (gateway → auth → app) com JWT: tudo segue ao app, só login e refresh pesam nele', () => {
    const g = login(20_000, auth('jwt'), { series: true });
    const ev = evaluateSimulation(g);
    expect(ev.edgeRps['auth-app']).toBe(20_000);
    expect(ev.edgeRps['auth-users']).toBeLessThan(20_000 * 0.02);
    expect(ev.nodes.auth).toBe('ok');
    expect(evaluateSimulation(login(20_000, auth('redis'), { series: true })).nodes.auth).toBe('hot');
  });
  it('o Ultimato (ruleset v3) mantém o Auth como serviço comum: JWT ou sessão dá na mesma', () => {
    const jwt = evaluateSimulation(login(20_000, auth('jwt'), { engineRules: 'v3' }));
    const session = evaluateSimulation(login(20_000, auth('redis'), { engineRules: 'v3' }));
    expect(jwt.edgeRps['gw-auth']).toBe(session.edgeRps['gw-auth']);
    expect(jwt.readLatency).toEqual(session.readLatency);
  });
});

describe('Cache: escrita numa chave guardada invalida (ou atualiza) a entrada', () => {
  function shop(readRatio: number, updatePct?: number, opts: { writeThrough?: boolean; engineRules?: 'v3' } = {}): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('app', 'app_server', 8), node('cache', 'cache_redis', 2), node('db', 'nosql_db', 1, nosql(8))],
      edges: opts.writeThrough ? [edge('c', 'app'), edge('app', 'cache'), edge('cache', 'db')] : [edge('c', 'app'), edge('app', 'cache'), edge('app', 'db')],
      simulation: { ...sim(8000, readRatio), ...(updatePct != null ? { updatePct } : {}), ...(opts.engineRules ? { engineRules: opts.engineRules } : {}) },
    };
  }
  const hitOf = (g: ArchitectureGraph) => (normalizeGraph(g).nodes.find((n) => n.id === 'cache')!.config as { hitRate: number }).hitRate;
  it('cache-aside: cada escrita que altera uma chave lida apaga a entrada e a próxima leitura erra; o banco recebe mais leituras', () => {
    const base = hitOf(shop(90));
    // 800 escritas/s, todas alterando chaves lidas, contra 7.200 leituras/s: 1 invalidação a cada 9 leituras → acerto × 9/10
    expect(hitOf(shop(90, 100))).toBeCloseTo(base * 0.9, 0);
    expect(evaluateSimulation(shop(90, 100)).edgeRps['app-db']).toBeGreaterThan(evaluateSimulation(shop(90)).edgeRps['app-db']!);
  });
  it('mais escrita = menos acerto: com tantas escritas quanto leituras o acerto cai à metade', () => {
    expect(hitOf(shop(50, 100))).toBeCloseTo(hitOf(shop(50)) / 2, 0);
    expect(hitOf(shop(50, 100))).toBeLessThan(hitOf(shop(90, 100)));
  });
  it('escrita que só cria registro novo (padrão) não toca chave guardada: o acerto não muda', () => {
    expect(hitOf(shop(50, 0))).toBe(hitOf(shop(50)));
  });
  it('write-through atualiza a entrada no lugar em vez de apagar: o acerto não cai', () => {
    expect(hitOf(shop(50, 100, { writeThrough: true }))).toBe(hitOf(shop(50, 0, { writeThrough: true })));
  });
  it('o Ultimato (ruleset v3) ignora a invalidação', () => {
    expect(hitOf(shop(50, 100, { engineRules: 'v3' }))).toBe(hitOf(shop(50, 0, { engineRules: 'v3' })));
  });
});

describe('Mobile App: rede móvel tem RTT maior que desktop ou cabo', () => {
  function from(client: 'client_web' | 'client_mobile', engineRules?: 'v3'): ArchitectureGraph {
    return {
      nodes: [node('c', client), node('lb', 'load_balancer', 1, lbHc()), node('app', 'app_server', 4), node('db', 'nosql_db', 1, nosql(4))],
      edges: [edge('c', 'lb'), edge('lb', 'app'), edge('app', 'db')],
      simulation: { ...sim(1000, 80), ...(engineRules ? { engineRules } : {}) },
    };
  }
  it('a mesma requisição saindo do celular demora o trecho de rádio a mais, do p50 ao p99', async () => {
    const { MOBILE_RADIO_RTT_MS } = await import('./component-profiles');
    expect(MOBILE_RADIO_RTT_MS).toBeGreaterThanOrEqual(30);
    const web = evaluateSimulation(from('client_web'));
    const mobile = evaluateSimulation(from('client_mobile'));
    expect(mobile.readLatency.p50).toBeCloseTo(web.readLatency.p50 + MOBILE_RADIO_RTT_MS, 0);
    expect(mobile.readLatency.p99).toBeCloseTo(web.readLatency.p99 + MOBILE_RADIO_RTT_MS, 0);
    expect(mobile.writeLatency.p99).toBeCloseTo(web.writeLatency.p99 + MOBILE_RADIO_RTT_MS, 0);
  });
  it('CDN perto do usuário encurta a ida pela internet, mas não o trecho de rádio', async () => {
    const { MOBILE_RADIO_RTT_MS } = await import('./component-profiles');
    const withCdn = (client: 'client_web' | 'client_mobile'): ArchitectureGraph => {
      const g = from(client);
      return { ...g, nodes: [...g.nodes, node('cdn', 'cdn', 1, { kind: 'cdn', hitRate: 0, ttlSeconds: 86_400, edgeRegions: 10 } as unknown as ComponentConfig)], edges: [edge('c', 'cdn'), edge('cdn', 'lb'), edge('lb', 'app'), edge('app', 'db')] };
    };
    expect(evaluateSimulation(withCdn('client_mobile')).readLatency.p50).toBeCloseTo(evaluateSimulation(withCdn('client_web')).readLatency.p50 + MOBILE_RADIO_RTT_MS, 0);
  });
  it('o Ultimato (ruleset v3) mantém o RTT antigo para o celular', () => {
    expect(evaluateSimulation(from('client_mobile', 'v3')).readLatency).toEqual(evaluateSimulation(from('client_web', 'v3')).readLatency);
  });
});

describe('Load Balancer gerenciado não é ponto único de falha', () => {
  function front(lbReplicas: number, engineRules?: 'v3'): ArchitectureGraph {
    return {
      nodes: [node('c', 'client_web'), node('lb', 'load_balancer', lbReplicas, lbHc()), node('app', 'app_server', 3), node('db', 'nosql_db', 1, nosql(2))],
      edges: [edge('c', 'lb'), edge('lb', 'app'), edge('app', 'db')],
      simulation: { ...sim(1000, 80), ...(engineRules ? { engineRules } : {}) },
    };
  }
  it('o provedor já roda o balanceador em várias zonas: uma unidade no desenho não é SPOF, e réplicas não mudam a disponibilidade', () => {
    expect(codes(front(1))).not.toContain('SPOF:lb');
    expect(evaluateSimulation(front(1)).availability).toBe(evaluateSimulation(front(2)).availability);
  });
  it('o proxy que você roda sozinho continua sendo SPOF com 1 réplica', () => {
    const g = front(1);
    g.nodes = g.nodes.map((n) => (n.id === 'lb' ? node('lb', 'reverse_proxy', 1) : n));
    expect(codes(g)).toContain('SPOF:lb');
  });
  it('o Ultimato (ruleset v3) mantém o SPOF antigo no balanceador (as ofertas leem os achados)', () => {
    expect(codes(front(1, 'v3'))).toContain('SPOF:lb');
  });
});

describe('Game Server: servidor com estado, partida presa a uma réplica (AD-165)', () => {
  const gs = (tickRate = 30, playersPerMatch = 10, vcpu = 4): ComponentConfig => ({ kind: 'game_server', tickRate, playersPerMatch, vcpu });
  const lb = (algorithm: 'round_robin' | 'least_conn' | 'ip_hash' | 'session'): ComponentConfig => ({ kind: 'lb', algorithm, healthCheck: true });
  const nosql = { kind: 'nosql_db', accessPattern: 'read_write', topologyRole: 'primary', model: 'document', shardCount: 4, consistency: 'quorum' } as unknown as ComponentConfig;
  function arena(opts: { replicas?: number; config?: ComponentConfig; front?: ComponentConfig | 'direct'; players?: number; rps?: number } = {}): ArchitectureGraph {
    const front = opts.front ?? 'direct';
    const nodes = [node('c', 'client_mobile'), node('gs', 'game_server', opts.replicas ?? 2, opts.config ?? gs()), node('db', 'nosql_db', 1, nosql)];
    const edges = [edge('gs', 'db')];
    if (front === 'direct') edges.push(edge('c', 'gs'));
    else {
      nodes.push(node('lb', 'load_balancer', 1, front));
      edges.push(edge('c', 'lb'), edge('lb', 'gs'));
    }
    return { nodes, edges, simulation: { ...sim(opts.rps ?? (opts.players ?? 600) * GAME_INPUTS_PER_PLAYER_SEC, 50), ...(opts.players ? { concurrentUsers: opts.players } : {}) } };
  }

  it('capacidade é por partidas inteiras: 4 vCPU a 30 ticks/s com 0,25 ms por jogador por tick cabem 53 partidas de 10 (530 jogadores) por réplica', () => {
    const g = normalizeGraph(arena({ replicas: 1 }));
    const ev = evaluateSimulation(arena({ replicas: 1, players: 265 }));
    expect(g.nodes.find((n) => n.id === 'gs')!.config).toEqual(gs());
    expect(ev.runtime.gs!.capacityRps).toBe(530 * 30);
    expect(ev.runtime.gs!.utilization).toBeCloseTo(0.5, 2);
  });

  it('o custo é o da máquina: vCPU × US$ 15,50 por réplica', () => {
    const ev = evaluateSimulation(arena({ replicas: 3, config: gs(30, 10, 8) }));
    expect(ev.costByNode!.gs).toBe(3 * 8 * 15.5);
  });

  it('sem usuários simultâneos, os jogadores vêm das entradas: cada um manda 30 por segundo', () => {
    const ev = evaluateSimulation(arena({ replicas: 2, rps: 2 * 530 * 30 * 0.5 }));
    expect(ev.runtime.gs!.utilization).toBeCloseTo(0.5, 2);
  });

  it('tick alto satura a CPU: os mesmos jogadores que cabem a 30 ticks/s estouram a 128, e o motivo é a CPU do tick', () => {
    const players = 800;
    const at30 = evaluateSimulation(arena({ players }));
    const at128 = evaluateSimulation(arena({ players, config: gs(128) }));
    expect(at30.nodes.gs).not.toBe('hot');
    expect(at128.nodes.gs).toBe('hot');
    expect(at128.reasonCodes.gs!.code).toBe('game-tick-cpu');
    expect(at128.availability).toBeLessThan(at30.availability);
  });

  it('tick mais alto responde mais rápido: a entrada espera meio tick (16,7 ms a 30, 3,9 ms a 128)', () => {
    const slow = evaluateSimulation(arena({ players: 100 }));
    const fast = evaluateSimulation(arena({ players: 100, config: gs(128) }));
    expect(slow.p99LatencyMs - fast.p99LatencyMs).toBeGreaterThan(10);
  });

  it('partida que não cabe numa máquina não roda: 100 jogadores a 128 ticks/s precisam de 3,2 vCPU e 1 vCPU não hospeda nenhuma', () => {
    const ev = evaluateSimulation(arena({ players: 100, config: gs(128, 100, 1) }));
    expect(ev.runtime.gs!.capacityRps).toBe(0);
    expect(ev.availability).toBeLessThan(1);
    expect(evaluateSimulation(arena({ players: 100, config: gs(128, 100, 4) })).availability).toBeGreaterThan(99);
  });

  it('LB sem afinidade na frente de 4 réplicas: 75 % das entradas caem num servidor sem a partida, e o juiz aponta', () => {
    for (const algorithm of ['round_robin', 'least_conn', 'ip_hash'] as const) {
      const g = arena({ replicas: 4, front: lb(algorithm), players: 400 });
      const ev = evaluateSimulation(g);
      expect(ev.availability, algorithm).toBeLessThan(30);
      expect(codes(g), algorithm).toContain('GAME_SESSION_MISROUTE:lb,gs');
    }
  });

  it('LB Por sessão (matchmaker) ou cliente direto no servidor: nenhuma entrada se perde', () => {
    for (const g of [arena({ replicas: 4, front: lb('session'), players: 400 }), arena({ replicas: 4, players: 400 })]) {
      expect(evaluateSimulation(g).availability).toBeGreaterThan(99);
      expect(codes(g).filter((c) => c.startsWith('GAME_SESSION_MISROUTE'))).toEqual([]);
    }
  });

  it('com 1 réplica não há para onde errar, mas ela é ponto único de falha', () => {
    const g = arena({ replicas: 1, front: lb('round_robin'), players: 100 });
    expect(codes(g)).not.toContain('GAME_SESSION_MISROUTE:lb,gs');
    expect(codes(g)).toContain('SPOF:gs');
  });

  it('instância que cai derruba as partidas dela mesmo com health check: 1 de 4 réplicas = 25 % dos jogadores; um App Server sem estado não perde nada', () => {
    const g = arena({ replicas: 4, front: lb('session'), players: 400 });
    const crash = evaluateSimulation(g, { eventId: 'instance_crash', targetNodeId: 'gs' });
    expect(crash.availability).toBeGreaterThan(70);
    expect(crash.availability).toBeLessThan(80);
    const app = { ...g, nodes: g.nodes.map((n) => (n.id === 'gs' ? node('gs', 'app_server', 12) : n)) };
    expect(evaluateSimulation(app, { eventId: 'instance_crash', targetNodeId: 'gs' }).availability).toBeGreaterThan(99);
  });

  it('escalar no meio não move partidas: de 2 para 4 réplicas a 150 %, as antigas seguem cheias e só esfriam conforme as partidas acabam', () => {
    const playersPerReplica = 530;
    const players = 2 * playersPerReplica * 1.5;
    const at = (minute: number) => scaleOutLoad({ players, fromReplicas: 2, toReplicas: 4, playersPerReplica, matchMinutes: GAME_MATCH_MINUTES, minute });
    expect(at(0).oldReplica).toBeCloseTo(1.5, 5);
    expect(at(0).newReplica).toBe(0);
    expect(at(5).oldReplica).toBeGreaterThan(1);
    expect(at(5).newReplica).toBeGreaterThan(0);
    expect(at(10).oldReplica).toBeCloseTo(0.75, 5);
    expect(at(10).newReplica).toBeCloseTo(0.75, 5);
    // o regime que o motor mostra é esse equilíbrio, depois que as partidas giram
    expect(evaluateSimulation(arena({ replicas: 4, players })).runtime.gs!.utilization).toBeCloseTo(0.75, 2);
  });

  it('o Ultimato (ruleset v3) não conhece a regra de afinidade', () => {
    const g = arena({ replicas: 4, front: lb('round_robin'), players: 400 });
    g.simulation = { ...g.simulation!, engineRules: 'v3' };
    expect(evaluateSimulation(g).availability).toBeGreaterThan(99);
  });
});
