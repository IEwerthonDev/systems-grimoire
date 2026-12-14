import { describe, expect, it } from 'vitest';
import { mentionsRealBrand, normalizeGraph } from '@sdq/shared';
import { importInfra, MAX_IMPORT_PIECES, type InfraImportResult } from './infra-import';

type Ok = Extract<InfraImportResult, { ok: true }>;

function ok(text: string, locale: 'pt-BR' | 'en' = 'pt-BR'): Ok {
  const r = importInfra(text, locale);
  if (!r.ok) throw new Error(`import falhou: ${r.error}`);
  return r;
}

const typeOf = (r: Ok, label: string) => r.graph.nodes.find((n) => n.label === label)?.type;
const arrows = (r: Ok) => {
  const label = new Map(r.graph.nodes.map((n) => [n.id, n.label]));
  return r.graph.edges.map((e) => `${label.get(e.from)} -> ${label.get(e.to)}`).sort();
};

/* o compose do app de votação de exemplo (5 serviços, depends_on com condição) */
const VOTING_APP = `
services:
  vote:
    build: ./vote
    command: python app.py
    depends_on:
      redis:
        condition: service_healthy
    ports:
      - "5000:80"
    networks:
      - front-tier
      - back-tier
  result:
    build: ./result
    entrypoint: nodemon --inspect=0.0.0.0 server.js
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "5001:80"
      - "127.0.0.1:9229:9229"
  worker:
    build:
      context: ./worker
    depends_on:
      redis:
        condition: service_healthy
      db:
        condition: service_healthy
  redis:
    image: redis:alpine
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
  db:
    image: postgres:15-alpine
    environment:
      POSTGRES_USER: "postgres"
      POSTGRES_PASSWORD: "postgres"
    volumes:
      - "db-data:/var/lib/postgresql/data"
volumes:
  db-data:
networks:
  front-tier:
  back-tier:
`;

/* loja com proxy, fila de eventos, apoio (zookeeper, adminer), URLs no ambiente, réplicas e uma imagem desconhecida */
const SHOP = `
version: "3.8"
x-env: &env
  LOG_LEVEL: info
services:
  proxy:
    image: nginx:1.25-alpine
    ports: ["80:80", "443:443"]
    depends_on: [api]
  api:
    image: ghcr.io/acme/shop-api:2.3.1
    deploy:
      replicas: 4
    environment:
      <<: *env
      DATABASE_URL: postgres://shop:secret@orders-db:5432/shop
      CACHE_HOST: cache
      KAFKA_BROKERS: events:9092
  consumer:
    image: ghcr.io/acme/shop-consumer:2.3.1
    environment:
      - BROKERS=events:9092
      - MONGO_URL=mongodb://catalog:27017/catalog
  orders-db:
    image: mysql:8
  cache:
    image: bitnami/memcached
  catalog:
    image: mongo:7
  events:
    image: confluentinc/cp-kafka:7.6.0
    depends_on: [zookeeper]
  zookeeper:
    image: confluentinc/cp-zookeeper:7.6.0
  adminer:
    image: adminer
    ports: ["8081:8080"]
  thing:
    image: acme/mystery:latest
`;

/* o guestbook clássico de manifestos: líder e seguidores de cache, frontend atrás de LoadBalancer */
const GUESTBOOK = `
apiVersion: apps/v1
kind: Deployment
metadata:
  name: redis-leader
  labels:
    app: redis
spec:
  replicas: 1
  selector:
    matchLabels:
      app: redis
      role: leader
  template:
    metadata:
      labels:
        app: redis
        role: leader
        tier: backend
    spec:
      containers:
      - name: leader
        image: "docker.io/redis:6.0.5"
        resources:
          requests:
            cpu: 100m
        ports:
        - containerPort: 6379
---
apiVersion: v1
kind: Service
metadata:
  name: redis-leader
spec:
  ports:
  - port: 6379
    targetPort: 6379
  selector:
    app: redis
    role: leader
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: redis-follower
spec:
  replicas: 2
  selector:
    matchLabels:
      app: redis
      role: follower
  template:
    metadata:
      labels:
        app: redis
        role: follower
    spec:
      containers:
      - name: follower
        image: us-docker.pkg.dev/google-samples/containers/gke/gb-redis-follower:v2
        ports:
        - containerPort: 6379
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: frontend
spec:
  replicas: 3
  selector:
    matchLabels:
      app: guestbook
      tier: frontend
  template:
    metadata:
      labels:
        app: guestbook
        tier: frontend
    spec:
      containers:
      - name: php-redis
        image: us-docker.pkg.dev/google-samples/containers/gke/gb-frontend:v5
        env:
        - name: GET_HOSTS_FROM
          value: "dns"
        - name: REDIS_LEADER
          value: redis-leader
        ports:
        - containerPort: 80
---
apiVersion: v1
kind: Service
metadata:
  name: frontend
spec:
  type: LoadBalancer
  ports:
  - port: 80
  selector:
    app: guestbook
    tier: frontend
`;

/* Ingress, HPA, StatefulSet de banco e URL vinda de ConfigMap */
const INGRESS_APP = `
apiVersion: v1
kind: ConfigMap
metadata: {name: api-config}
data:
  DATABASE_URL: "postgresql://app@pg.default.svc.cluster.local:5432/app"
  QUEUE_URL: amqp://broker:5672
---
apiVersion: apps/v1
kind: Deployment
metadata: {name: api}
spec:
  replicas: 2
  selector: {matchLabels: {app: api}}
  template:
    metadata: {labels: {app: api}}
    spec:
      containers:
        - name: api
          image: registry.example.com/team/api@sha256:abc123
          envFrom:
            - configMapRef: {name: api-config}
        - name: istio-proxy
          image: docker.io/istio/proxyv2:1.20.0
---
apiVersion: v1
kind: Service
metadata: {name: api}
spec:
  selector: {app: api}
  ports: [{port: 80, targetPort: 8080}]
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata: {name: edge}
spec:
  rules:
    - host: app.example.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service: {name: api, port: {number: 80}}
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: {name: api}
spec:
  scaleTargetRef: {apiVersion: apps/v1, kind: Deployment, name: api}
  minReplicas: 2
  maxReplicas: 10
---
apiVersion: apps/v1
kind: StatefulSet
metadata: {name: pg}
spec:
  serviceName: pg
  replicas: 3
  selector: {matchLabels: {app: pg}}
  template:
    metadata: {labels: {app: pg}}
    spec:
      containers:
        - name: pg
          image: postgres:16
---
apiVersion: v1
kind: Service
metadata: {name: pg}
spec:
  clusterIP: None
  selector: {app: pg}
  ports: [{port: 5432}]
---
apiVersion: apps/v1
kind: Deployment
metadata: {name: broker}
spec:
  selector: {matchLabels: {app: broker}}
  template:
    metadata: {labels: {app: broker}}
    spec:
      containers: [{name: rabbit, image: "rabbitmq:3-management"}]
---
apiVersion: batch/v1
kind: CronJob
metadata: {name: report}
spec:
  schedule: "0 * * * *"
  jobTemplate:
    spec:
      template:
        spec:
          containers:
            - name: report
              image: registry.example.com/team/report:1
              env: [{name: BROKER, value: "broker:5672"}]
`;

describe('importar compose (AD-173)', () => {
  it('app de votação: runas pela imagem, pelo build e pelo nome; setas do depends_on; usuários nas portas publicadas', () => {
    const r = ok(VOTING_APP);
    expect(r.format).toBe('compose');
    expect(typeOf(r, 'vote')).toBe('app_server');
    expect(typeOf(r, 'result')).toBe('app_server');
    expect(typeOf(r, 'worker')).toBe('worker');
    expect(typeOf(r, 'Cache')).toBe('cache_redis');
    expect(typeOf(r, 'db')).toBe('sql_db');
    expect(arrows(r)).toEqual(['Usuários -> result', 'Usuários -> vote', 'result -> db', 'vote -> Cache', 'worker -> Cache', 'worker -> db'].sort());
    expect(r.warnings).toEqual([]);
  });

  it('loja: URL no ambiente vira seta, fila entrega ao consumidor, réplicas, apoio fica de fora e desconhecida vira App Server com aviso', () => {
    const r = ok(SHOP);
    expect(typeOf(r, 'proxy')).toBe('reverse_proxy');
    expect(typeOf(r, 'events')).toBe('kafka');
    expect(typeOf(r, 'cache')).toBe('cache_redis');
    expect(typeOf(r, 'catalog')).toBe('nosql_db');
    expect(typeOf(r, 'orders-db')).toBe('sql_db');
    expect(typeOf(r, 'thing')).toBe('app_server');
    expect(r.graph.nodes.find((n) => n.label === 'api')?.replicas).toBe(4);
    expect(arrows(r)).toEqual(
      ['Usuários -> proxy', 'proxy -> api', 'api -> orders-db', 'api -> cache', 'api -> events', 'events -> consumer', 'consumer -> catalog'].sort(),
    );
    expect(r.graph.nodes.some((n) => /zookeeper|adminer/.test(n.label))).toBe(false);
    expect(r.warnings).toEqual(
      expect.arrayContaining([{ code: 'tool', label: 'zookeeper' }, { code: 'tool', label: 'adminer' }, { code: 'unknown', label: 'thing' }]),
    );
  });

  it('nenhuma marca real chega à tela: nem o nome da imagem nem o serviço com nome de marca', () => {
    for (const text of [VOTING_APP, SHOP, GUESTBOOK, INGRESS_APP]) {
      const r = ok(text);
      const shown = [...r.graph.nodes.map((n) => n.label), ...r.pieces.map((p) => p.label), ...r.warnings.flatMap((w) => ('label' in w ? [w.label] : []))];
      expect(shown.filter(mentionsRealBrand)).toEqual([]);
    }
  });

  it('o desenho importado é um grafo válido do jogo, ao longo do fluxo', () => {
    const r = ok(SHOP);
    const normalized = normalizeGraph({ ...r.graph, simulation: undefined });
    expect(normalized.nodes).toHaveLength(r.graph.nodes.length);
    const x = (label: string) => r.graph.nodes.find((n) => n.label === label)!.position.x;
    expect(x('Usuários')).toBeLessThan(x('proxy'));
    expect(x('proxy')).toBeLessThan(x('api'));
    expect(new Set(r.graph.nodes.map((n) => n.id)).size).toBe(r.graph.nodes.length);
  });
});

describe('importar manifestos (AD-173)', () => {
  it('guestbook: Deployments pela imagem, réplicas, Service LoadBalancer vira Load Balancer na frente', () => {
    const r = ok(GUESTBOOK, 'en');
    expect(r.format).toBe('manifests');
    expect(typeOf(r, 'Cache-leader')).toBe('cache_redis');
    expect(typeOf(r, 'Cache-follower')).toBe('cache_redis');
    expect(r.graph.nodes.find((n) => n.label === 'Cache-follower')?.replicas).toBe(2);
    expect(r.graph.nodes.find((n) => n.label === 'frontend')).toMatchObject({ type: 'app_server', replicas: 3 });
    const kind = new Map(r.graph.nodes.map((n) => [n.id, `${n.type}:${n.label}`]));
    expect(r.graph.edges.map((e) => `${kind.get(e.from)} -> ${kind.get(e.to)}`).sort()).toEqual(
      ['client_web:Users -> load_balancer:frontend', 'load_balancer:frontend -> app_server:frontend', 'app_server:frontend -> cache_redis:Cache-leader'].sort(),
    );
  });

  it('Ingress na frente, HPA usa o máximo de réplicas com aviso, ConfigMap liga ao banco, CronJob vira Worker da fila', () => {
    const r = ok(INGRESS_APP);
    expect(typeOf(r, 'edge')).toBe('load_balancer');
    expect(r.graph.nodes.find((n) => n.label === 'api')).toMatchObject({ type: 'app_server', replicas: 10 });
    expect(r.graph.nodes.find((n) => n.label === 'pg')).toMatchObject({ type: 'sql_db', replicas: 3 });
    expect(typeOf(r, 'broker')).toBe('message_queue');
    expect(typeOf(r, 'report')).toBe('worker');
    expect(arrows(r)).toEqual(['Usuários -> edge', 'edge -> api', 'api -> pg', 'api -> broker', 'broker -> report'].sort());
    expect(r.warnings).toContainEqual({ code: 'autoscale', label: 'api', max: 10 });
  });
});

describe('entradas que não viram desenho', () => {
  it('vazio, YAML quebrado (com a linha), YAML que não é infraestrutura e grande demais', () => {
    expect(importInfra('   ', 'pt-BR')).toEqual({ ok: false, error: 'empty' });
    expect(importInfra('services:\n  a:\n\timage: x', 'pt-BR')).toMatchObject({ ok: false, error: 'syntax', line: 3 });
    expect(importInfra('nome: Ana\nidade: 30', 'pt-BR')).toEqual({ ok: false, error: 'not-infra' });
    expect(importInfra(`services:\n${'  a:\n    image: x\n'.repeat(1)}${'#'.repeat(200_001)}`, 'pt-BR')).toEqual({ ok: false, error: 'too-big' });
  });

  it(`mais de ${MAX_IMPORT_PIECES} peças: fica com as primeiras e avisa`, () => {
    const text = `services:\n${Array.from({ length: 50 }, (_, i) => `  svc${i}:\n    build: .\n`).join('')}`;
    const r = ok(text);
    expect(r.pieces).toHaveLength(MAX_IMPORT_PIECES);
    expect(r.warnings).toContainEqual({ code: 'truncated', kept: MAX_IMPORT_PIECES, total: 50 });
  });
});
