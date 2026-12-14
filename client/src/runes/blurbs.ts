import { getComponentMeta } from '../../../libs/shared/src/catalog/component-catalog';
import type { ComponentType } from '../../../libs/shared/src/schema/component-types';
import type { Locale } from '../i18n/locale';

export interface RuneBlurb {
  description: string;
  whenToUse: string;
}

/** English short texts of each rune; Portuguese is the catalog's own `description`/`whenToUse` (AD-024). */
const EN: Record<ComponentType, RuneBlurb> = {
  client_web: { description: 'Web front end that calls your APIs and renders content in the browser.', whenToUse: 'SPAs, websites, web dashboards' },
  client_mobile: { description: "Native or hybrid app on the user's phone.", whenToUse: 'Phone apps' },
  dns: { description: 'Turns domain names into the IP addresses of your services.', whenToUse: 'Name resolution' },
  cdn: { description: 'Edge network that caches static content and media close to the user.', whenToUse: 'Cached static files and video' },
  load_balancer: { description: 'Spreads requests across several backend instances.', whenToUse: 'Splitting traffic across replicas' },
  api_gateway: { description: 'Single entry point that handles routing, auth and rate limiting.', whenToUse: 'Routing, auth, rate limits' },
  rate_limiter: { description: 'Caps how many requests each client or endpoint can make.', whenToUse: 'Throttling abuse and bursts' },
  app_server: { description: 'Application service that runs the business logic.', whenToUse: 'A monolith or a single service' },
  worker: { description: 'Runs async jobs off the critical path of requests.', whenToUse: 'Background and async jobs' },
  cache_redis: { description: 'Fast in-memory cache for data that is read often.', whenToUse: 'Hot reads, counters, sessions' },
  sql_db: { description: 'Relational database with ACID transactions and a structured schema.', whenToUse: 'Relational data that needs transactions' },
  object_storage: { description: 'Object store for files, media and backups.', whenToUse: 'Files, raw video, backups' },
  message_queue: { description: 'Message queue that decouples producers from consumers.', whenToUse: 'Taking async work off the request' },
  monitoring: { description: 'Collects metrics and raises alerts, with dashboards of system health.', whenToUse: 'Metrics, alerts and dashboards' },
  auth_service: { description: 'Handles authentication, tokens and user identity.', whenToUse: 'Sign-in and tokens' },
  microservice: { description: 'Small, independent service with a single responsibility and its own deploy.', whenToUse: 'Splitting the system by domain' },
  serverless: { description: 'Function that runs on demand with no servers to manage; you pay per invocation.', whenToUse: 'Spiky or event-driven workloads' },
  nosql_db: { description: 'Flexible document, wide-column or graph database that scales horizontally.', whenToUse: 'Non-relational data at scale' },
  search_engine: { description: 'Inverted index for full-text search and complex filters over large volumes.', whenToUse: 'Search and autocomplete' },
  kafka: { description: 'High-throughput distributed log for streaming events between services.', whenToUse: 'Event streaming, data pipelines' },
  pub_sub: { description: 'Publish-subscribe: one event fans out to many consumers.', whenToUse: 'Notifications, fan-out' },
  notification: { description: 'Sends push, e-mail or SMS to users asynchronously.', whenToUse: 'Alerts, push, e-mail' },
  reverse_proxy: { description: 'Sits in front of internal backends, taking outside requests and forwarding them.', whenToUse: 'TLS termination, routing' },
  waf: { description: 'Web application firewall that filters attacks such as SQL injection and XSS.', whenToUse: 'Protecting the HTTP edge' },
  logging: { description: 'Gathers structured logs for debugging, auditing and tracing incidents.', whenToUse: 'Central log search' },
  websocket_gateway: { description: 'Holds persistent connections for real-time push and event fan-out.', whenToUse: 'Chat, presence, live event streams' },
  outbox_relay: {
    description: 'Reads the database log or outbox table and publishes to the broker the events stored in the same transaction as the write.',
    whenToUse: 'Storing and publishing without a dual write',
  },
  game_server: { description: 'Stateful server that keeps each match in memory and simulates it N ticks per second.', whenToUse: 'Real-time multiplayer matches' },
};

export function runeBlurb(type: ComponentType, locale: Locale): RuneBlurb {
  if (locale === 'en') return EN[type];
  const meta = getComponentMeta(type);
  return { description: meta.description, whenToUse: meta.whenToUse };
}
