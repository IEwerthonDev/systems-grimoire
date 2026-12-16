import type { LandingLocale } from './copy';

/**
 * Textos da demo da landing (AD-185). Fora de `copy.ts` de propósito: o markup pré-renderizado leva os
 * dois idiomas em `data-pt`/`data-en` (a troca de idioma da landing já cuida deles) e o resto só chega
 * com o chunk da demo, então nada disto pesa no chunk de entrada.
 */
const PT = {
  h2: 'Entenda o jogo em 1 minuto',
  lede: 'Uma versão crua, aqui mesmo, sem login. Os números saem do mesmo motor do jogo.',
  s1: 'Tráfego',
  s2: 'Conserto',
  s3: 'De novo',
  users: 'Usuários',
  db: 'Banco SQL',
  release: 'Soltar a horda',
  replica: '+ réplica',
  reset: 'Recomeçar',
  cta: 'Jogar a missão 1 (tutorial)',
  legend: 'req/s = requisições por segundo · a barra é a carga: verde folga, amarela perto do limite, vermelha passou de 100\u00a0% e a peça cai',
  idleSay: 'Isso é o tráfego: {rps} requisições por segundo (req/s) que os usuários mandam de uma vez. É a horda.',
  idleDo: 'Solte a horda e veja quem aguenta.',
  downSay: 'O App Server recebeu {rps} req/s, {u}\u00a0% do que ele aguenta, e caiu: é o gargalo. Só {served} req/s foram atendidas.',
  downDo: 'Conserte: clique em + réplica. Cada réplica é mais uma cópia do App Server, e o Load Balancer divide o tráfego entre elas.',
  downAgainDo: 'Ainda não deu. Ponha mais uma réplica.',
  fixedSay: 'App Server com {n} réplicas. O Load Balancer vai repartir a horda entre elas.',
  fixedDo: 'Solte a horda de novo.',
  wonSay: 'Aguentou: {served} de {rps} req/s atendidas, App Server a {u}\u00a0%.',
  wonDo: 'O jogo é isso: desenhar, soltar a horda, achar o gargalo e consertar. A missão 1 começa com esse desenho quebrado, sem o Load Balancer.',
  down: 'Caiu',
  maxed: 'Máximo de réplicas na demo',
} as const;

export type DemoCopyKey = keyof typeof PT;

const EN: Record<DemoCopyKey, string> = {
  h2: 'Get the game in 1 minute',
  lede: 'A raw version, right here, no sign-in. The numbers come from the same engine as the game.',
  s1: 'Traffic',
  s2: 'Fix',
  s3: 'Again',
  users: 'Users',
  db: 'SQL database',
  release: 'Release the horde',
  replica: '+ replica',
  reset: 'Start over',
  cta: 'Play mission 1 (tutorial)',
  legend: 'req/s = requests per second · the bar is load: green has room, yellow is near the limit, red is past 100% and the piece goes down',
  idleSay: 'This is traffic: {rps} requests per second (req/s) sent by users at once. That is the horde.',
  idleDo: 'Release the horde and see what holds.',
  downSay: 'The App Server got {rps} req/s, {u}% of what it can take, and went down: it is the bottleneck. Only {served} req/s were served.',
  downDo: 'Fix it: click + replica. Each replica is one more copy of the App Server, and the Load Balancer splits the traffic between them.',
  downAgainDo: 'Not yet. Add one more replica.',
  fixedSay: 'App Server with {n} replicas. The Load Balancer will split the horde between them.',
  fixedDo: 'Release the horde again.',
  wonSay: 'It held: {served} of {rps} req/s served, App Server at {u}%.',
  wonDo: 'That is the game: draw, release the horde, find the bottleneck and fix it. Mission 1 starts with this broken drawing, without the Load Balancer.',
  down: 'Down',
  maxed: 'Demo replica limit',
};

export function demoCopy(locale: LandingLocale, key: DemoCopyKey, vars: Record<string, string | number> = {}): string {
  const raw: string = locale === 'en' ? EN[key] : PT[key];
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}

