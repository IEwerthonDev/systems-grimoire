import type { ComponentCategory, ComponentType, ComponentTypeMeta } from '@sdq/shared';
import type { Locale } from '../i18n/locale';
import { t } from '../i18n/t';
import { runeBlurb } from '../runes/blurbs';

interface UseEntry {
  /** Short phrase shown under a search result ("cache na borda"). */
  use: string;
  /** Extra words people type when they know the job, not the name. */
  words: string[];
}

/** What each component is for, in words a junior dev would search with (CANVAS-V2 §1.1). */
const USES: Record<string, Record<Locale, UseEntry>> = {
  client_web: { 'pt-BR': { use: 'navegador, SPA', words: ['site', 'frontend', 'usuario', 'web'] }, en: { use: 'browser, SPA', words: ['site', 'frontend', 'user', 'web'] } },
  client_mobile: { 'pt-BR': { use: 'app no celular', words: ['ios', 'android', 'celular', 'usuario'] }, en: { use: 'phone app', words: ['ios', 'android', 'phone', 'user'] } },
  dns: { 'pt-BR': { use: 'resolve nomes', words: ['dominio', 'ip', 'nome'] }, en: { use: 'resolves names', words: ['domain', 'ip', 'name'] } },
  cdn: { 'pt-BR': { use: 'cache na borda', words: ['estatico', 'imagem', 'video', 'borda', 'cache'] }, en: { use: 'edge cache', words: ['static', 'image', 'video', 'edge', 'cache'] } },
  load_balancer: { 'pt-BR': { use: 'divide o tráfego', words: ['balanceador', 'distribuir', 'lb', 'replicas'] }, en: { use: 'spreads traffic', words: ['balancer', 'distribute', 'lb', 'replicas'] } },
  api_gateway: { 'pt-BR': { use: 'porta de entrada da API', words: ['roteamento', 'auth', 'entrada', 'chave', 'quota'] }, en: { use: 'API front door', words: ['routing', 'auth', 'entry', 'key', 'quota'] } },
  rate_limiter: { 'pt-BR': { use: 'limita requisições', words: ['contador', '429', 'quota', 'limite', 'throttle', 'token bucket', 'pico'] }, en: { use: 'limits requests', words: ['counter', '429', 'quota', 'limit', 'throttle', 'token bucket', 'spike'] } },
  app_server: { 'pt-BR': { use: 'roda a lógica', words: ['servidor', 'backend', 'api', 'monolito'] }, en: { use: 'runs the logic', words: ['server', 'backend', 'api', 'monolith'] } },
  worker: { 'pt-BR': { use: 'tarefas em segundo plano', words: ['job', 'assincrono', 'fila', 'processamento'] }, en: { use: 'background jobs', words: ['job', 'async', 'queue', 'processing'] } },
  cache_redis: { 'pt-BR': { use: 'cache em memória', words: ['memoria', 'ttl', 'contador', 'sessao', 'chave valor', 'cache'] }, en: { use: 'in-memory cache', words: ['memory', 'ttl', 'counter', 'session', 'key value', 'cache'] } },
  sql_db: { 'pt-BR': { use: 'dados relacionais', words: ['banco', 'tabela', 'transacao', 'sql', 'relacional'] }, en: { use: 'relational data', words: ['database', 'table', 'transaction', 'sql', 'relational'] } },
  object_storage: { 'pt-BR': { use: 'arquivos e mídia', words: ['arquivo', 'blob', 'upload', 'video', 'imagem', 'bucket'] }, en: { use: 'files and media', words: ['file', 'blob', 'upload', 'video', 'image', 'bucket'] } },
  message_queue: { 'pt-BR': { use: 'fila de mensagens', words: ['fila', 'assincrono', 'desacoplar', 'mensagem'] }, en: { use: 'message queue', words: ['queue', 'async', 'decouple', 'message'] } },
  monitoring: { 'pt-BR': { use: 'métricas e alertas', words: ['metricas', 'alerta', 'p99', 'latencia', 'painel'] }, en: { use: 'metrics and alerts', words: ['metrics', 'alert', 'p99', 'latency', 'dashboard'] } },
  auth_service: { 'pt-BR': { use: 'login e tokens', words: ['login', 'token', 'senha', 'autenticacao', 'sessao'] }, en: { use: 'login and tokens', words: ['login', 'token', 'password', 'authentication', 'session'] } },
  microservice: { 'pt-BR': { use: 'serviço de um domínio', words: ['servico', 'dominio', 'backend'] }, en: { use: 'one-domain service', words: ['service', 'domain', 'backend'] } },
  serverless: { 'pt-BR': { use: 'função sob demanda', words: ['funcao', 'evento', 'sob demanda', 'lambda'] }, en: { use: 'on-demand function', words: ['function', 'event', 'on demand', 'lambda'] } },
  nosql_db: { 'pt-BR': { use: 'dados sem esquema fixo', words: ['banco', 'documento', 'chave valor', 'escala', 'nosql'] }, en: { use: 'schemaless data', words: ['database', 'document', 'key value', 'scale', 'nosql'] } },
  search_engine: { 'pt-BR': { use: 'busca e autocompletar', words: ['busca', 'indice', 'autocomplete', 'texto'] }, en: { use: 'search and autocomplete', words: ['search', 'index', 'autocomplete', 'text'] } },
  kafka: { 'pt-BR': { use: 'fluxo de eventos', words: ['evento', 'stream', 'log', 'fila', 'particao'] }, en: { use: 'event stream', words: ['event', 'stream', 'log', 'queue', 'partition'] } },
  pub_sub: { 'pt-BR': { use: 'um evento, muitos leitores', words: ['fan-out', 'assinatura', 'evento', 'notificacao'] }, en: { use: 'one event, many readers', words: ['fan-out', 'subscription', 'event', 'notification'] } },
  notification: { 'pt-BR': { use: 'push, e-mail, SMS', words: ['push', 'email', 'sms', 'alerta', 'aviso'] }, en: { use: 'push, e-mail, SMS', words: ['push', 'email', 'sms', 'alert'] } },
  reverse_proxy: { 'pt-BR': { use: 'TLS e roteamento', words: ['proxy', 'tls', 'https', 'roteamento'] }, en: { use: 'TLS and routing', words: ['proxy', 'tls', 'https', 'routing'] } },
  waf: { 'pt-BR': { use: 'barra ataques HTTP', words: ['firewall', 'ataque', 'seguranca', 'bot'] }, en: { use: 'blocks HTTP attacks', words: ['firewall', 'attack', 'security', 'bot'] } },
  logging: { 'pt-BR': { use: 'registro de eventos', words: ['log', 'auditoria', 'erro', 'rastreio'] }, en: { use: 'event records', words: ['log', 'audit', 'error', 'trace'] } },
  outbox_relay: { 'pt-BR': { use: 'publica o que o banco gravou', words: ['outbox', 'cdc', 'dual write', 'evento', 'log do banco', 'transacao'] }, en: { use: 'publishes what the database stored', words: ['outbox', 'cdc', 'dual write', 'event', 'database log', 'transaction'] } },
  game_server: { 'pt-BR': { use: 'partida em tempo real', words: ['jogo', 'partida', 'multijogador', 'tick', 'matchmaker', 'sessao', 'estado'] }, en: { use: 'real-time match', words: ['game', 'match', 'multiplayer', 'tick', 'matchmaker', 'session', 'state'] } },
  websocket_gateway: { 'pt-BR': { use: 'conexão em tempo real', words: ['tempo real', 'chat', 'presenca', 'socket', 'push'] }, en: { use: 'real-time connection', words: ['real time', 'chat', 'presence', 'socket', 'push'] } },
};

export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function componentUse(type: ComponentType | string, locale: Locale): string {
  return USES[type]?.[locale]?.use ?? '';
}

export interface SearchableComponent {
  type: ComponentType;
  label: string;
  category: ComponentCategory;
  description?: string;
  whenToUse?: string;
}

/**
 * Matches name, type id, school and use ("contador", "fila", "429") in both languages.
 * Every word typed must appear somewhere; name hits rank above use hits.
 */
export function searchComponents(
  query: string,
  components: readonly (SearchableComponent | ComponentTypeMeta)[],
): ComponentType[] {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored: Array<{ type: ComponentType; score: number; order: number }> = [];
  components.forEach((meta, order) => {
    const name = normalizeSearch(meta.label);
    const id = normalizeSearch(String(meta.type).replace(/_/g, ' '));
    const uses = USES[meta.type];
    const useText = normalizeSearch(
      [uses?.['pt-BR'].use, uses?.en.use, ...(uses?.['pt-BR'].words ?? []), ...(uses?.en.words ?? [])].join(' '),
    );
    const school = normalizeSearch(`${t(`category.${meta.category}`, 'pt-BR')} ${t(`category.${meta.category}`, 'en')}`);
    const en = runeBlurb(meta.type, 'en');
    const prose = normalizeSearch(`${meta.description ?? ''} ${meta.whenToUse ?? ''} ${en.description} ${en.whenToUse}`);
    let score = 0;
    for (const word of words) {
      if (name.startsWith(word) || name.split(/\s+/).some((w) => w.startsWith(word))) score += 8;
      else if (name.includes(word) || id.includes(word)) score += 6;
      else if (useText.includes(word)) score += 4;
      else if (school.includes(word)) score += 2;
      else if (prose.includes(word)) score += 1;
      else return;
    }
    if (score > 0) scored.push({ type: meta.type, score, order });
  });
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).map((s) => s.type);
}
