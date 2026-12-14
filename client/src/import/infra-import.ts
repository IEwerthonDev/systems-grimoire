import {
  getComponentMeta,
  mentionsRealBrand,
  neutralizeRealBrands,
  type ArchitectureGraph,
  type ComponentNode,
  type ComponentType,
  type ConnectionEdge,
} from '@sdq/shared';
import { flowLayout } from '../blueprint/flow-layout';
import { parseYamlDocuments, YamlError } from './mini-yaml';

/** AD-173: compose ou manifestos viram runas; o texto do jogador nunca vira marca na tela. */
export type InfraFormat = 'compose' | 'manifests';
export type ImportLocale = 'pt-BR' | 'en';
export type PieceReason = 'image' | 'port' | 'name' | 'build' | 'kind' | 'fallback';

export interface ImportedPiece {
  id: string;
  /** Nome que o jogador deu (serviço, Deployment, Ingress), já sem marca real. */
  label: string;
  type: ComponentType;
  replicas: number;
  reason: PieceReason;
}

export type ImportWarning =
  | { code: 'unknown'; label: string }
  | { code: 'tool'; label: string }
  | { code: 'autoscale'; label: string; max: number }
  | { code: 'truncated'; kept: number; total: number };

export type InfraImportResult =
  | { ok: true; format: InfraFormat; graph: ArchitectureGraph; pieces: ImportedPiece[]; warnings: ImportWarning[] }
  | { ok: false; error: 'empty' | 'too-big' | 'syntax' | 'not-infra' | 'no-pieces'; line?: number };

export const MAX_IMPORT_CHARS = 200_000;
export const MAX_IMPORT_PIECES = 40;

type Classified = { type: ComponentType; reason: PieceReason } | { tool: true } | null;

/** Pedaços do nome da imagem (sem registro, versão nem digest) que dizem a runa. Ordem importa: o primeiro que bate vence. */
const IMAGE_RULES: ReadonlyArray<readonly [RegExp, ComponentType | 'tool']> = [
  [/zookeeper|adminer|pgadmin|phpmyadmin|redis-?commander|redisinsight|kafka-?ui|kafdrop|akhq|mailhog|mailpit|portainer|watchtower|certbot|flyway|liquibase|wait-for/, 'tool'],
  [/postgres|postgis|timescale|mysql|mariadb|percona|cockroach|mssql|sqlserver|oracle|yugabyte|tidb/, 'sql_db'],
  [/redis|valkey|keydb|dragonfly|memcache|hazelcast|varnish/, 'cache_redis'],
  [/mongo|cassandra|scylla|dynamo|couch|neo4j|arangodb|riak|aerospike|hbase|ravendb|surrealdb/, 'nosql_db'],
  [/kafka|redpanda|pulsar|kinesis|eventstore/, 'kafka'],
  [/rabbit|activemq|artemis|nats|elasticmq|sqs|beanstalk|nsq/, 'message_queue'],
  [/elasticsearch|opensearch|solr|meilisearch|typesense|manticore|sonic/, 'search_engine'],
  [/minio|seaweed|ceph|localstack|azurite|garage/, 'object_storage'],
  [/loki|fluentd|fluent-bit|logstash|kibana|vector|graylog|filebeat|promtail|splunk/, 'logging'],
  [/prometheus|grafana|jaeger|zipkin|otel|opentelemetry|tempo|alertmanager|node-exporter|cadvisor|datadog|newrelic|signoz|victoriametrics/, 'monitoring'],
  [/keycloak|authelia|authentik|hydra|kratos|dex|oauth2-proxy|zitadel|casdoor|supertokens|logto/, 'auth_service'],
  [/kong|tyk|krakend|apisix|gravitee|api-?gateway|zuul|ocelot/, 'api_gateway'],
  [/nginx|haproxy|traefik|caddy|envoy|httpd|apache|openresty|lighttpd|pomerium/, 'reverse_proxy'],
  [/modsecurity|coraza|naxsi|waf/, 'waf'],
  [/coredns|bind9|dnsmasq|powerdns|unbound/, 'dns'],
  [/centrifugo|soketi|socket\.?io|mercure|websocket/, 'websocket_gateway'],
  [/debezium|maxwell|outbox/, 'outbox_relay'],
  [/celery|sidekiq|rq-worker|resque|faktory|temporal-worker/, 'worker'],
  [/gotify|ntfy|novu|notification/, 'notification'],
];

/** Portas conhecidas, para imagem própria (ex.: `minha-org/banco`) que expõe a porta do banco. */
const PORT_RULES: Readonly<Record<number, ComponentType>> = {
  5432: 'sql_db', 3306: 'sql_db', 1433: 'sql_db', 1521: 'sql_db', 26257: 'sql_db',
  6379: 'cache_redis', 11211: 'cache_redis',
  27017: 'nosql_db', 9042: 'nosql_db', 7687: 'nosql_db',
  9092: 'kafka', 5672: 'message_queue', 4222: 'message_queue',
  9200: 'search_engine', 7700: 'search_engine', 9000: 'object_storage',
  9090: 'monitoring', 3100: 'logging', 53: 'dns',
};

/** Palavras do nome do serviço quando a imagem não diz (código próprio, `build:`). */
const NAME_RULES: ReadonlyArray<readonly [RegExp, ComponentType]> = [
  [/^(worker|workers|consumer|consumers|jobs?|queue-?worker|processor|scheduler|cron)$/, 'worker'],
  [/^(gateway|api-?gateway|edge)$/, 'api_gateway'],
  [/^(auth|identity|iam|login|sso)$/, 'auth_service'],
  [/^(proxy|ingress|lb|balancer|loadbalancer)$/, 'reverse_proxy'],
  [/^(notifications?|notifier|push|mailer|email)$/, 'notification'],
  [/^(search)$/, 'search_engine'],
  [/^(cache)$/, 'cache_redis'],
  [/^(db|database|sql|rdbms)$/, 'sql_db'],
  [/^(queue|mq|broker)$/, 'message_queue'],
  [/^(events?|stream|streams|log-?stream)$/, 'kafka'],
  [/^(storage|blobs?|files|uploads|bucket|objects)$/, 'object_storage'],
  [/^(ws|websockets?|realtime|socket)$/, 'websocket_gateway'],
  [/^(functions?|lambda|serverless|faas)$/, 'serverless'],
  [/^(web|www|frontend|front|ui|app|api|backend|back|server|service|svc|site|portal|admin|dashboard|core|main|monolith|vote|result|orders?|users?|payments?|catalog|cart|checkout|inventory|shipping|billing|accounts?|products?)$/, 'app_server'],
];

const STORES = new Set<ComponentType>(['sql_db', 'nosql_db', 'cache_redis', 'object_storage', 'search_engine']);
const QUEUES = new Set<ComponentType>(['message_queue', 'kafka', 'pub_sub']);
const OBSERVABILITY = new Set<ComponentType>(['monitoring', 'logging']);
const NOT_ENTRY = new Set<ComponentType>([...STORES, ...QUEUES, ...OBSERVABILITY, 'worker', 'outbox_relay', 'notification', 'dns', 'auth_service']);

function imageName(image: string): string {
  const noDigest = image.split('@')[0]!.toLowerCase();
  const last = noDigest.split('/').pop() ?? noDigest;
  return last.replace(/:[^:]*$/, '');
}

function classify(hint: { image?: string; name: string; ports: number[]; build: boolean; command?: string }): Classified {
  const imageFull = hint.image ? hint.image.toLowerCase().split('@')[0]!.replace(/:[^:/]*$/, '') : '';
  const image = hint.image ? imageName(hint.image) : '';
  for (const [re, type] of IMAGE_RULES) {
    if (image && re.test(image)) return type === 'tool' ? { tool: true } : { type, reason: 'image' };
  }
  for (const [re, type] of IMAGE_RULES) {
    if (imageFull && re.test(imageFull)) return type === 'tool' ? { tool: true } : { type, reason: 'image' };
  }
  const command = (hint.command ?? '').toLowerCase();
  if (/\b(celery|sidekiq|rq)\b.*\bworker\b|\bworker\b/.test(command)) return { type: 'worker', reason: 'name' };
  for (const port of hint.ports) {
    const type = PORT_RULES[port];
    if (type) return { type, reason: 'port' };
  }
  const tokens = hint.name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const [re, type] of NAME_RULES) {
    if (re.test(hint.name.toLowerCase()) || tokens.some((tk) => re.test(tk))) return { type, reason: 'name' };
  }
  if (hint.build) return { type: 'app_server', reason: 'build' };
  return null;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';
}

function positiveInt(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/** Nome do jogador na peça, sem marca real ("redis-leader" → "Cache-leader"); se ainda sobrar marca, o nome da runa. */
function safeLabel(name: string, type: ComponentType, locale: ImportLocale): string {
  const trimmed = name.trim().slice(0, 40);
  if (!trimmed) return getComponentMeta(type).label;
  const neutral = neutralizeRealBrands(trimmed, locale);
  return mentionsRealBrand(neutral) ? getComponentMeta(type).label : neutral;
}

/** Hosts citados num texto de configuração (URL, `host:porta` ou o nome sozinho). */
function mentionsHost(text: string, host: string): boolean {
  if (!host) return false;
  const h = host.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[\\s/@=,;"'(])${h}(?=$|[\\s:/,;"')]|\\.[a-z0-9-]+\\.svc)`, 'i').test(text);
}

interface Draft {
  key: string;
  name: string;
  type: ComponentType;
  replicas: number;
  reason: PieceReason;
  hosts: string[];
  config: string;
  entry: boolean;
  links: string[];
}

class Builder {
  readonly drafts: Draft[] = [];
  readonly warnings: ImportWarning[] = [];
  private readonly extraEdges: Array<[string, string]> = [];

  add(hint: { name: string; image?: string; ports: number[]; build: boolean; command?: string }, extra: Partial<Draft>): Draft | null {
    const c = classify(hint);
    if (c && 'tool' in c) {
      this.warnings.push({ code: 'tool', label: hint.name });
      return null;
    }
    const draft: Draft = {
      key: hint.name,
      name: hint.name,
      type: c?.type ?? 'app_server',
      reason: c?.reason ?? 'fallback',
      replicas: 1,
      hosts: [hint.name],
      config: '',
      entry: false,
      links: [],
      ...extra,
    };
    if (!c) this.warnings.push({ code: 'unknown', label: hint.name });
    this.drafts.push(draft);
    return draft;
  }

  addFixed(name: string, type: ComponentType, extra: Partial<Draft>): Draft {
    const draft: Draft = { key: name, name, type, reason: 'kind', replicas: 1, hosts: [], config: '', entry: false, links: [], ...extra };
    this.drafts.push(draft);
    return draft;
  }

  edge(from: Draft, to: Draft): void {
    this.extraEdges.push([from.key, to.key]);
  }

  build(format: InfraFormat, locale: ImportLocale): InfraImportResult {
    if (this.drafts.length === 0) return { ok: false, error: 'no-pieces' };
    const total = this.drafts.length;
    const kept = this.drafts.slice(0, MAX_IMPORT_PIECES);
    if (total > kept.length) this.warnings.push({ code: 'truncated', kept: kept.length, total });
    const ids = new Map<string, string>();
    const used = new Set<string>(['client']);
    for (const d of kept) {
      const base = `imp-${d.key.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'peca'}`;
      let id = base;
      for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
      used.add(id);
      ids.set(d.key, id);
    }
    const byKey = new Map(kept.map((d) => [d.key, d]));
    const pairs = new Set<string>();
    const edges: ConnectionEdge[] = [];
    const connect = (fromKey: string, toKey: string): void => {
      const a = byKey.get(fromKey);
      const b = byKey.get(toKey);
      if (!a || !b || a === b) return;
      let [from, to] = [a, b];
      if (QUEUES.has(b.type) && (a.type === 'worker' || a.type === 'serverless')) [from, to] = [b, a];
      else if (OBSERVABILITY.has(a.type) && !OBSERVABILITY.has(b.type)) [from, to] = [b, a];
      if (STORES.has(from.type)) return;
      const pair = `${from.key}\u0000${to.key}`;
      if (pairs.has(pair) || pairs.has(`${to.key}\u0000${from.key}`)) return;
      pairs.add(pair);
      edges.push({ id: `e-${ids.get(from.key)}-${ids.get(to.key)}`, from: ids.get(from.key)!, to: ids.get(to.key)!, direction: 'forward' });
    };
    for (const d of kept) {
      for (const link of d.links) connect(d.key, link);
      if (!d.config) continue;
      for (const other of kept) {
        if (other === d) continue;
        if (other.hosts.some((h) => mentionsHost(d.config, h))) connect(d.key, other.key);
      }
    }
    for (const [a, b] of this.extraEdges) connect(a, b);

    let entries = kept.filter((d) => d.entry);
    if (entries.length === 0) {
      const called = new Set(edges.map((e) => e.to));
      entries = kept.filter((d) => !NOT_ENTRY.has(d.type) && !called.has(ids.get(d.key)!));
    }
    const nodes: ComponentNode[] = kept.map((d) => ({
      id: ids.get(d.key)!,
      type: d.type,
      label: safeLabel(d.name, d.type, locale),
      replicas: Math.max(1, d.replicas),
      position: { x: 0, y: 0 },
    }));
    if (entries.length > 0) {
      nodes.unshift({ id: 'client', type: 'client_web', label: locale === 'en' ? 'Users' : 'Usuários', replicas: 1, position: { x: 0, y: 0 } });
      for (const d of entries) edges.unshift({ id: `e-client-${ids.get(d.key)}`, from: 'client', to: ids.get(d.key)!, direction: 'forward' });
    }
    const graph = flowLayout({ nodes, edges });
    const pieces: ImportedPiece[] = kept.map((d) => {
      const node = nodes.find((n) => n.id === ids.get(d.key))!;
      return { id: node.id, label: node.label, type: d.type, replicas: node.replicas ?? 1, reason: d.reason };
    });
    const warnings = this.warnings.map((w) => ('label' in w ? { ...w, label: safeLabel(w.label, 'app_server', locale) } : w));
    return { ok: true, format, graph, pieces, warnings };
  }
}

function envText(env: unknown): string {
  if (Array.isArray(env)) return env.map(str).join('\n');
  const rec = asRecord(env);
  return rec ? Object.entries(rec).map(([k, v]) => `${k}=${str(v)}`).join('\n') : '';
}

function composePorts(ports: unknown, expose: unknown): number[] {
  const out: number[] = [];
  for (const p of [...asArray(ports), ...asArray(expose)]) {
    const rec = asRecord(p);
    const text = rec ? str(rec['target']) : str(p);
    const target = text.split('/')[0]!.split(':').pop() ?? '';
    const n = Number(target.split('-')[0]);
    if (Number.isFinite(n) && n > 0) out.push(n);
  }
  return out;
}

function fromCompose(services: Record<string, unknown>, locale: ImportLocale): InfraImportResult {
  const b = new Builder();
  for (const [name, raw] of Object.entries(services)) {
    const svc = asRecord(raw) ?? {};
    const deploy = asRecord(svc['deploy']);
    const replicas = positiveInt(deploy?.['replicas']) ?? positiveInt(svc['scale']) ?? 1;
    const dependsOn = Array.isArray(svc['depends_on']) ? svc['depends_on'].map(str) : Object.keys(asRecord(svc['depends_on']) ?? {});
    const links = asArray(svc['links']).map((l) => str(l).split(':')[0]!);
    const command = Array.isArray(svc['command']) ? svc['command'].map(str).join(' ') : str(svc['command']);
    const draft = b.add(
      { name, image: str(svc['image']) || undefined, ports: composePorts(svc['ports'], svc['expose']), build: svc['build'] != null, command },
      {
        replicas: replicas === 0 ? 1 : replicas,
        links: [...dependsOn, ...links],
        config: [envText(svc['environment']), command, str(svc['entrypoint'])].join('\n'),
        hosts: [name, str(svc['container_name']), str(svc['hostname'])].filter(Boolean),
      },
    );
    if (draft && asArray(svc['ports']).length > 0 && !NOT_ENTRY.has(draft.type)) draft.entry = true;
  }
  return b.build('compose', locale);
}

interface K8sObject {
  kind: string;
  name: string;
  spec: Record<string, unknown>;
  data: Record<string, unknown>;
  labels: Record<string, unknown>;
}

const WORKLOADS = new Set(['Deployment', 'StatefulSet', 'DaemonSet', 'ReplicaSet', 'ReplicationController', 'Pod', 'Job', 'CronJob', 'DeploymentConfig', 'Rollout']);

function podSpecOf(obj: K8sObject): { spec: Record<string, unknown>; labels: Record<string, unknown> } {
  if (obj.kind === 'Pod') return { spec: obj.spec, labels: obj.labels };
  let template = asRecord(obj.spec['template']);
  if (obj.kind === 'CronJob') template = asRecord(asRecord(asRecord(obj.spec['jobTemplate'])?.['spec'])?.['template']);
  const meta = asRecord(template?.['metadata']);
  return { spec: asRecord(template?.['spec']) ?? {}, labels: asRecord(meta?.['labels']) ?? {} };
}

function selectorMatches(selector: Record<string, unknown> | null, labels: Record<string, unknown>): boolean {
  if (!selector) return false;
  const want = asRecord(selector['matchLabels']) ?? selector;
  const entries = Object.entries(want).filter(([, v]) => typeof v !== 'object');
  return entries.length > 0 && entries.every(([k, v]) => str(labels[k]) === str(v));
}

function backendServices(spec: Record<string, unknown>): string[] {
  const out: string[] = [];
  const read = (backend: unknown): void => {
    const be = asRecord(backend);
    if (!be) return;
    const name = str(asRecord(be['service'])?.['name']) || str(be['serviceName']);
    if (name) out.push(name);
  };
  read(spec['defaultBackend']);
  read(spec['backend']);
  for (const rule of asArray(spec['rules'])) {
    for (const path of asArray(asRecord(asRecord(rule)?.['http'])?.['paths'])) read(asRecord(path)?.['backend']);
  }
  return out;
}

function fromManifests(objects: K8sObject[], locale: ImportLocale): InfraImportResult {
  const b = new Builder();
  const configMaps = new Map(objects.filter((o) => o.kind === 'ConfigMap').map((o) => [o.name, o.data]));
  const workloads: Array<{ obj: K8sObject; draft: Draft; labels: Record<string, unknown> }> = [];
  for (const obj of objects.filter((o) => WORKLOADS.has(o.kind))) {
    const { spec, labels } = podSpecOf(obj);
    const containers = asArray(spec['containers']).map(asRecord).filter((c): c is Record<string, unknown> => c !== null);
    const main = containers.find((c) => classify({ image: str(c['image']), name: '', ports: [], build: false })) ?? containers[0] ?? {};
    const ports = containers.flatMap((c) => asArray(c['ports']).map((p) => positiveInt(asRecord(p)?.['containerPort']) ?? 0)).filter((p) => p > 0);
    const config = containers
      .map((c) => {
        const env = asArray(c['env'])
          .map((e) => {
            const rec = asRecord(e);
            const ref = asRecord(asRecord(rec?.['valueFrom'])?.['configMapKeyRef']);
            return ref ? str(configMaps.get(str(ref['name']))?.[str(ref['key'])]) : str(rec?.['value']);
          })
          .join('\n');
        const from = asArray(c['envFrom'])
          .map((e) => Object.values(configMaps.get(str(asRecord(asRecord(e)?.['configMapRef'])?.['name'])) ?? {}).map(str).join('\n'))
          .join('\n');
        const cmd = [...asArray(c['command']), ...asArray(c['args'])].map(str).join(' ');
        return [env, from, cmd].join('\n');
      })
      .join('\n');
    const isJob = obj.kind === 'Job' || obj.kind === 'CronJob';
    const draft = b.add(
      { name: obj.name, image: str(main['image']) || undefined, ports, build: false, command: isJob ? 'worker' : [...asArray(main['command']), ...asArray(main['args'])].map(str).join(' ') },
      { replicas: positiveInt(obj.spec['replicas']) || 1, config, hosts: [obj.name] },
    );
    if (draft) workloads.push({ obj, draft, labels });
  }
  const serviceTargets = new Map<string, Draft[]>();
  for (const svc of objects.filter((o) => o.kind === 'Service')) {
    const type = str(svc.spec['type']);
    if (type === 'ExternalName') continue;
    const selector = asRecord(svc.spec['selector']);
    let targets = workloads.filter((w) => selectorMatches(selector, w.labels)).map((w) => w.draft);
    if (targets.length === 0) targets = workloads.filter((w) => w.obj.name === svc.name).map((w) => w.draft);
    if (targets.length === 0) {
      const ports = asArray(svc.spec['ports']).map((p) => positiveInt(asRecord(p)?.['targetPort']) ?? positiveInt(asRecord(p)?.['port']) ?? 0);
      const own = b.add({ name: svc.name, ports, build: false }, { hosts: [svc.name] });
      if (own) targets = [own];
    }
    serviceTargets.set(svc.name, targets);
    for (const t of targets) if (!t.hosts.includes(svc.name)) t.hosts.push(svc.name);
    if (type === 'LoadBalancer') {
      const lb = b.addFixed(`${svc.name}-lb`, 'load_balancer', { name: svc.name, entry: true });
      for (const t of targets) b.edge(lb, t);
    } else if (type === 'NodePort') for (const t of targets) if (!NOT_ENTRY.has(t.type)) t.entry = true;
  }
  for (const ing of objects.filter((o) => o.kind === 'Ingress' || o.kind === 'HTTPRoute')) {
    const lb = b.addFixed(`${ing.name}-ingress`, 'load_balancer', { name: ing.name, entry: true });
    const refs = ing.kind === 'HTTPRoute'
      ? asArray(ing.spec['rules']).flatMap((r) => asArray(asRecord(r)?.['backendRefs']).map((x) => str(asRecord(x)?.['name'])))
      : backendServices(ing.spec);
    for (const name of refs) for (const t of serviceTargets.get(name) ?? workloads.filter((w) => w.obj.name === name).map((w) => w.draft)) b.edge(lb, t);
  }
  for (const hpa of objects.filter((o) => o.kind === 'HorizontalPodAutoscaler')) {
    const target = str(asRecord(hpa.spec['scaleTargetRef'])?.['name']);
    const max = positiveInt(hpa.spec['maxReplicas']);
    const w = workloads.find((x) => x.obj.name === target);
    if (w && max) {
      w.draft.replicas = Math.max(w.draft.replicas, max);
      b.warnings.push({ code: 'autoscale', label: w.obj.name, max });
    }
  }
  return b.build('manifests', locale);
}

function k8sObjects(docs: unknown[]): K8sObject[] {
  const out: K8sObject[] = [];
  const visit = (doc: unknown): void => {
    const rec = asRecord(doc);
    if (!rec) return;
    const kind = str(rec['kind']);
    if (kind === 'List' || kind.endsWith('List')) {
      asArray(rec['items']).forEach(visit);
      return;
    }
    if (!kind || !rec['apiVersion']) return;
    const meta = asRecord(rec['metadata']) ?? {};
    out.push({ kind, name: str(meta['name']) || kind.toLowerCase(), spec: asRecord(rec['spec']) ?? {}, data: asRecord(rec['data']) ?? {}, labels: asRecord(meta['labels']) ?? {} });
  };
  docs.forEach(visit);
  return out;
}

/** Lê o texto colado ou solto pelo jogador e devolve o desenho (sem simulação: quem chama mantém a do canvas). */
export function importInfra(text: string, locale: ImportLocale): InfraImportResult {
  if (!text.trim()) return { ok: false, error: 'empty' };
  if (text.length > MAX_IMPORT_CHARS) return { ok: false, error: 'too-big' };
  let docs: unknown[];
  try {
    docs = parseYamlDocuments(text);
  } catch (e) {
    if (e instanceof YamlError) return { ok: false, error: 'syntax', line: e.line };
    throw e;
  }
  const compose = docs.map(asRecord).find((d) => d && asRecord(d['services']));
  if (compose) return fromCompose(asRecord(compose['services'])!, locale);
  const objects = k8sObjects(docs);
  if (objects.length > 0) return fromManifests(objects, locale);
  const legacy = asRecord(docs[0]);
  if (legacy && Object.values(legacy).length > 0 && Object.values(legacy).every((v) => asRecord(v) && (asRecord(v)!['image'] || asRecord(v)!['build']))) {
    return fromCompose(legacy, locale);
  }
  return { ok: false, error: 'not-infra' };
}
