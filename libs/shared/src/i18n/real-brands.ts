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
