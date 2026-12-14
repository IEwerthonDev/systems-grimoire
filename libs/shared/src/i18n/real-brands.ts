/** Real brands and products that never reach the player (MISSOES-V2 §0.2): the game names pieces generically. */
export const REAL_BRANDS: readonly string[] = [
  'S3', 'AWS', 'Amazon', 'Azure', 'GCP', 'Google', 'Redis', 'Memcached', 'Kafka', 'RabbitMQ', 'Postgres', 'PostgreSQL', 'MySQL',
  'Cassandra', 'DynamoDB', 'MongoDB', 'Elasticsearch', 'Nginx', 'Cloudflare', 'CloudFront', 'Akamai', 'Stripe', 'PayPal', 'Twitter',
  'Facebook', 'Instagram', 'WhatsApp', 'Telegram', 'Discord', 'TikTok', 'YouTube', 'Netflix', 'Spotify',
  'iFood', 'Rappi', 'Uber', 'Lyft', 'DoorDash', 'Bitly', 'Bit.ly', 'TinyURL', 'Ticketmaster', 'Airbnb', 'Zoom', 'LinkedIn', 'Pinterest',
  'Reddit', 'Snapchat', 'Dropbox', 'Yelp', 'Twilio', 'Firebase', 'Prometheus', 'Grafana', 'ELK', 'Kibana', 'CloudWatch', 'Lambda',
  'Datadog', 'Splunk', 'Debezium', 'HAProxy', 'Kubernetes', 'Docker', 'iOS', 'Android',
];

const PATTERN = new RegExp(
  `(^|[^\\p{L}\\p{N}])(${REAL_BRANDS.map((b) => b.replace(/\./g, '\\.')).join('|')})(?=$|[^\\p{L}\\p{N}])`,
  'iu',
);

/** True when the text names a real brand as a whole word, in any case. */
export function mentionsRealBrand(text: string): boolean {
  return PATTERN.test(text);
}

type Generic = { 'pt-BR': string; en: string };
const same = (name: string): Generic => ({ 'pt-BR': name, en: name });
const CLOUD: Generic = { 'pt-BR': 'provedor de nuvem', en: 'cloud provider' };
const SOCIAL: Generic = { 'pt-BR': 'rede social', en: 'social network' };
const CHAT: Generic = { 'pt-BR': 'app de mensagens', en: 'messaging app' };
const STREAMING: Generic = { 'pt-BR': 'app de streaming', en: 'streaming app' };
const DELIVERY: Generic = { 'pt-BR': 'app de delivery', en: 'delivery app' };
const RIDES: Generic = { 'pt-BR': 'app de corridas', en: 'ride-hailing app' };
const SHORTENER: Generic = { 'pt-BR': 'encurtador de links', en: 'URL shortener' };
const PAYMENTS: Generic = { 'pt-BR': 'provedor de pagamento', en: 'payment provider' };
const CONTAINERS: Generic = { 'pt-BR': 'orquestrador de contêineres', en: 'container orchestrator' };

/** The generic piece (rune) or kind of product that stands in for each real brand; keys in lower case. */
export const REAL_BRAND_GENERIC: Readonly<Record<string, Generic>> = {
  s3: same('Object Storage'), aws: CLOUD, amazon: { 'pt-BR': 'loja online', en: 'online store' }, azure: CLOUD, gcp: CLOUD,
  google: { 'pt-BR': 'buscador', en: 'search site' }, redis: same('Cache'), memcached: same('Cache'), kafka: same('Event Log'),
  rabbitmq: same('Message Queue'), postgres: same('SQL Database'), postgresql: same('SQL Database'), mysql: same('SQL Database'),
  cassandra: same('NoSQL Database'), dynamodb: same('NoSQL Database'), mongodb: same('NoSQL Database'),
  elasticsearch: same('Search Engine'), nginx: same('Reverse Proxy'), cloudflare: same('CDN'), cloudfront: same('CDN'), akamai: same('CDN'),
  stripe: PAYMENTS, paypal: PAYMENTS, twitter: SOCIAL, facebook: SOCIAL, instagram: SOCIAL, whatsapp: CHAT, telegram: CHAT, discord: CHAT,
  tiktok: SOCIAL, youtube: STREAMING, netflix: STREAMING, spotify: STREAMING, ifood: DELIVERY, rappi: DELIVERY, uber: RIDES, lyft: RIDES,
  doordash: DELIVERY, bitly: SHORTENER, 'bit.ly': SHORTENER, tinyurl: SHORTENER,
  ticketmaster: { 'pt-BR': 'site de ingressos', en: 'ticketing site' }, airbnb: { 'pt-BR': 'app de hospedagem', en: 'lodging app' },
  zoom: { 'pt-BR': 'app de videochamada', en: 'video-call app' }, linkedin: SOCIAL, pinterest: SOCIAL, reddit: SOCIAL, snapchat: SOCIAL,
  dropbox: { 'pt-BR': 'app de arquivos', en: 'file-sharing app' }, yelp: { 'pt-BR': 'site de avaliações', en: 'review site' },
  twilio: same('Notification Service'), firebase: { 'pt-BR': 'backend gerenciado', en: 'managed backend' }, prometheus: same('Monitoring'),
  grafana: same('Monitoring'), elk: same('Logging'), kibana: same('Logging'), cloudwatch: same('Monitoring'), lambda: same('Serverless Function'),
  datadog: same('Monitoring'), splunk: same('Logging'), debezium: same('Outbox Relay (CDC)'), haproxy: same('Load Balancer'),
  kubernetes: CONTAINERS, docker: CONTAINERS, ios: same('Mobile App'), android: same('Mobile App'),
};

/** Brands that are also everyday words ("zoom in", "a lambda", "discord", "a telegram"): only the capitalised brand counts. */
const COMMON_WORDS = new Set(['zoom', 'lambda', 'discord', 'telegram']);
const escape = (b: string) => b.replace(/\./g, '\\.');
const VENDOR_PREFIX = new RegExp(`(^|[^\\p{L}\\p{N}])(?:AWS|Amazon|Azure|GCP|Google(?: Cloud)?)\\s+(?=(?:${REAL_BRANDS.map(escape).join('|')})(?:$|[^\\p{L}\\p{N}]))`, 'giu');
const ANY_BRAND = new RegExp(`(^|[^\\p{L}\\p{N}])(${REAL_BRANDS.map(escape).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'giu');

/**
 * Last line of defence for AI text (judge and mentor): every real brand that slipped past the prompt becomes the
 * generic piece or kind of product the game uses ("Redis" → "Cache", "iFood" → "app de delivery"). "Amazon S3" is
 * one brand, not two: the vendor before another brand goes away.
 */
export function neutralizeRealBrands(text: string, locale: 'pt-BR' | 'en'): string {
  if (!text) return text;
  return text.replace(/Google Cloud(?: Platform)?/g, 'GCP').replace(VENDOR_PREFIX, '$1').replace(ANY_BRAND, (match, lead: string, brand: string) => {
    const key = brand.toLowerCase();
    if (COMMON_WORDS.has(key) && brand !== REAL_BRANDS.find((b) => b.toLowerCase() === key)) return match;
    const generic = REAL_BRAND_GENERIC[key];
    return generic ? `${lead}${generic[locale]}` : match;
  });
}

/** The rule for the AI prompts (judge and mentor), in the answer's language, with the whole list. */
export function realBrandsInstruction(locale: 'pt-BR' | 'en'): string {
  const list = REAL_BRANDS.join(', ');
  return locale === 'en'
    ? `Never name real brands, companies or products (${list}, or any other). The game names its pieces (runes) generically: say Cache, Message Queue, Event Log, Object Storage, SQL Database, NoSQL Database, CDN, Load Balancer and so on, and describe apps and companies by their kind (social network, delivery app, URL shortener). If the player used a brand in a label, call that piece by its generic name.`
    : `Nunca cite marcas, empresas ou produtos reais (${list}, nem qualquer outro). O jogo dá nomes genéricos às peças (runas): diga Cache, Message Queue, Event Log, Object Storage, SQL Database, NoSQL Database, CDN, Load Balancer e afins, e descreva apps e empresas pelo tipo (rede social, app de delivery, encurtador de links). Se o jogador usou uma marca num nome, chame a peça pelo nome genérico.`;
}
