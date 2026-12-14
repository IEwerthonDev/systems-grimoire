/**
 * Texto das páginas estáticas (Termos, Privacidade, Status, 404) em PT e EN. HTML escrito aqui, nunca
 * vindo do usuário. Mudou o que o jogo guarda ou para onde manda dado? Mude a Privacidade junto.
 */
export type PageLocale = 'pt-BR' | 'en';
export type PageId = 'terms' | 'privacy' | 'status' | 'notFound';

export const AUTHOR_URL = 'https://github.com/IEwerthonDev';
export const REPO_URL = 'https://github.com/IEwerthonDev/systems-grimoire';
export const ISSUES_URL = `${REPO_URL}/issues`;
export const LEGAL_UPDATED = '2026-12-06';

export interface PageSection {
  h: string;
  p?: string[];
  ul?: string[];
}

export interface PageCopy {
  title: string;
  description: string;
  h1: string;
  lead: string;
  sections: PageSection[];
}

export const PAGE_PATHS: Record<PageId, Record<PageLocale, string>> = {
  terms: { 'pt-BR': '/termos', en: '/en/terms' },
  privacy: { 'pt-BR': '/privacidade', en: '/en/privacy' },
  status: { 'pt-BR': '/status', en: '/en/status' },
  notFound: { 'pt-BR': '/404', en: '/404' },
};

/** Arquivo gerado no build para cada página e idioma (o rewrite do vercel.json aponta para eles). */
export const PAGE_FILES: Record<Exclude<PageId, 'notFound'>, Record<PageLocale, string>> = {
  terms: { 'pt-BR': 'termos.html', en: 'en/terms.html' },
  privacy: { 'pt-BR': 'privacidade.html', en: 'en/privacy.html' },
  status: { 'pt-BR': 'status.html', en: 'en/status.html' },
};

const ext = (href: string, label: string): string => `<a class="pg-link" href="${href}" rel="noopener" target="_blank">${label}</a>`;

export const CHROME = {
  'pt-BR': {
    home: 'Início',
    play: 'Jogar',
    terms: 'Termos de uso',
    privacy: 'Privacidade',
    status: 'Status',
    code: 'Código no GitHub',
    switchLang: 'English',
    switchLangLabel: 'Read in English',
    palette: 'Trocar a paleta de cores',
    updated: 'Atualizado em 6 de dezembro de 2026',
    skip: 'Pular para o conteúdo',
  },
  en: {
    home: 'Home',
    play: 'Play',
    terms: 'Terms of use',
    privacy: 'Privacy',
    status: 'Status',
    code: 'Code on GitHub',
    switchLang: 'Português',
    switchLangLabel: 'Ler em português',
    palette: 'Change the color palette',
    updated: 'Updated on December 6, 2026',
    skip: 'Skip to content',
  },
} as const;

const TERMS: Record<PageLocale, PageCopy> = {
  'pt-BR': {
    title: 'Termos de uso · Systems Grimoire',
    description: 'Regras simples para jogar o Systems Grimoire: grátis, sem garantia, com limites de uso justos.',
    h1: 'Termos de uso',
    lead: 'O Systems Grimoire é um jogo grátis para aprender system design no navegador. É um projeto pessoal de código aberto, mantido por uma pessoa só. Ao usar o jogo você concorda com o que está aqui.',
    sections: [
      {
        h: 'O que você pode fazer',
        ul: [
          'Jogar sem conta. Desenhos e progresso ficam no seu navegador.',
          'Entrar com o Google, se quiser, para guardar desenhos, sincronizar o progresso e aparecer no ranking do Ultimato.',
          `Ler, copiar e modificar o código, que está sob a licença MIT (${ext(REPO_URL, 'repositório')}).`,
        ],
      },
      {
        h: 'O que não vale',
        ul: [
          'Apelido ofensivo, que finge ser outra pessoa ou que mostra dado pessoal (telefone, documento, endereço).',
          'Automatizar requisições, tentar burlar o ranking ou os limites de uso, ou atacar o serviço.',
          'Escrever dado pessoal ou segredo nos campos do jogo: o que você escreve pode ir para o juiz de IA.',
        ],
        p: ['Apelidos e entradas de ranking que quebrarem essas regras podem ser removidos, e quem abusar pode ser bloqueado.'],
      },
      {
        h: 'Juiz e mentor de IA',
        p: [
          'As notas e os conselhos são automáticos. Servem para estudar e podem errar; não são consultoria nem avaliação profissional. Quando a IA está ocupada ou fora do ar, o jogo usa uma avaliação local, sem IA.',
          'Se você usar a sua própria chave de IA no mentor, ela fica só no seu navegador e o custo com o provedor é seu.',
        ],
      },
      {
        h: 'Limites e disponibilidade',
        p: [
          'O jogo roda em planos gratuitos de hospedagem. Há limites de uso por pessoa e o serviço pode ficar lento, sair do ar, mudar ou acabar sem aviso. Ele é oferecido como está, sem garantia de nenhum tipo.',
          'Desenhos guardados na conta que ficam 90 dias sem atualização são apagados automaticamente.',
        ],
      },
      {
        h: 'Mudanças e contato',
        p: [
          'Quando estes termos mudarem, a data no fim da página muda junto.',
          `Dúvidas ou problemas: abra uma ${ext(ISSUES_URL, 'issue no GitHub')} ou fale com o autor pelo ${ext(AUTHOR_URL, 'perfil no GitHub')}.`,
        ],
      },
    ],
  },
  en: {
    title: 'Terms of use · Systems Grimoire',
    description: 'Simple rules for playing Systems Grimoire: free, no warranty, fair usage limits.',
    h1: 'Terms of use',
    lead: 'Systems Grimoire is a free browser game for learning system design. It is a personal open-source project kept by one person. By using the game you agree to what is written here.',
    sections: [
      {
        h: 'What you can do',
        ul: [
          'Play without an account. Designs and progress stay in your browser.',
          'Sign in with Google, if you want, to keep designs, sync progress and show up on the Ultimatum leaderboard.',
          `Read, copy and change the code, released under the MIT license (${ext(REPO_URL, 'repository')}).`,
        ],
      },
      {
        h: 'What is not allowed',
        ul: [
          'Nicknames that are offensive, impersonate someone or show personal data (phone, ID, address).',
          'Automating requests, trying to game the leaderboard or the usage limits, or attacking the service.',
          'Typing personal data or secrets into the game: what you write may be sent to the AI judge.',
        ],
        p: ['Nicknames and leaderboard entries that break these rules may be removed, and abusers may be blocked.'],
      },
      {
        h: 'AI judge and mentor',
        p: [
          'Scores and advice are automatic. They are for learning and can be wrong; they are not consulting or a professional assessment. When the AI is busy or down, the game uses a local assessment without AI.',
          'If you use your own AI key in the mentor, it stays in your browser and any cost with the provider is yours.',
        ],
      },
      {
        h: 'Limits and availability',
        p: [
          'The game runs on free hosting plans. There are per-person usage limits, and the service may slow down, go offline, change or end without notice. It is provided as is, without warranty of any kind.',
          'Designs saved to an account that go 90 days without an update are deleted automatically.',
        ],
      },
      {
        h: 'Changes and contact',
        p: [
          'When these terms change, the date at the end of the page changes too.',
          `Questions or problems: open an ${ext(ISSUES_URL, 'issue on GitHub')} or reach the author through the ${ext(AUTHOR_URL, 'GitHub profile')}.`,
        ],
      },
    ],
  },
};

const PRIVACY: Record<PageLocale, PageCopy> = {
  'pt-BR': {
    title: 'Política de privacidade · Systems Grimoire',
    description: 'O que o Systems Grimoire guarda, por quê, onde, e como pedir para apagar (LGPD).',
    h1: 'Política de privacidade',
    lead: 'Resumo: dá para jogar sem conta e sem mandar nada pessoal. Se você entrar com o Google, guardamos o mínimo para a conta funcionar. Não há anúncios e nada é vendido.',
    sections: [
      {
        h: 'Sem conta',
        p: [
          'Desenhos, rascunhos, progresso, apelido e idioma ficam no armazenamento local do seu navegador (localStorage). Apagar os dados do site no navegador apaga tudo isso.',
          'Quando você submete um desenho ao juiz ou pede ajuda ao mentor, o desenho (componentes, ligações, configurações e os requisitos que você escreveu) vai ao servidor para ser avaliado e não é guardado. Se o juiz estiver usando IA, esse desenho também vai ao provedor de IA configurado pelo autor.',
        ],
      },
      {
        h: 'Com conta Google',
        p: ['O login usa o Google (escopos openid, email e profile). Guardamos:'],
        ul: [
          'identificador da conta Google, e-mail, nome e foto do perfil;',
          'o apelido público que você escolher;',
          'desenhos que você salvar (apagados depois de 90 dias sem atualização);',
          'progresso: melhor nota e XP de cada missão, estrelas, perguntas do entrevistador, conquistas, corridas do Ultimato e dias do Diagnóstico consertados;',
          'resultados no ranking do Ultimato (apelido, pontuação, resultado, rodadas e semente). O ranking do dia some depois de 30 dias e o de semente livre depois de 90; a marca de que você já correu o Ultimato do dia some em 30 dias;',
          'um cookie de sessão (<code>sdq_session</code>, HttpOnly, 30 dias) para você continuar logado.',
        ],
      },
      {
        h: 'O que fica público',
        p: ['Só o apelido e os resultados no ranking do Ultimato. E-mail, nome e foto do Google não aparecem para outros jogadores.'],
      },
      {
        h: 'Métricas e segurança',
        ul: [
          'Vercel Web Analytics e Speed Insights contam visitas e medem a velocidade das páginas, sem cookies e sem identificar quem você é.',
          'O endereço IP e a conta são usados para limitar abuso: os contadores de requisições expiram em até uma hora. O jogo também conta, sem saber quem é, quantas corridas do Ultimato terminaram de cada jeito e quais maldições e Bênçãos foram escolhidas (os totais somem em 40 dias). A hospedagem mantém registros técnicos por pouco tempo.',
          'Se você usar a sua própria chave de IA no mentor, ela fica só no seu navegador e nunca passa pelo servidor do jogo.',
        ],
      },
      {
        h: 'Quem processa os dados',
        p: [
          'Vercel (hospedagem e métricas), Upstash (banco chave-valor), Google (login) e o provedor de IA do juiz, quando há um configurado. Esses serviços podem guardar dados fora do Brasil.',
        ],
      },
      {
        h: 'Seus direitos (LGPD)',
        p: [
          'Pela Lei Geral de Proteção de Dados (Lei 13.709/2018) você pode pedir para ver, corrigir, levar ou apagar seus dados, e retirar o consentimento a qualquer momento. Os dados da conta existem porque você pediu a conta; os registros de IP, para manter o serviço seguro.',
          `Para pedir, abra uma ${ext(ISSUES_URL, 'issue no GitHub')} dizendo só que quer falar sobre privacidade (sem colocar dado pessoal nela) ou fale com o autor pelo ${ext(AUTHOR_URL, 'perfil no GitHub')}. A resposta sai em até 15 dias.`,
          'Quem tem menos de 18 anos deve entrar com o Google só com autorização de um responsável.',
        ],
      },
      {
        h: 'Mudanças',
        p: ['Quando esta política mudar, a data no fim da página muda junto. Mudança que amplie o que é guardado será avisada no jogo.'],
      },
    ],
  },
  en: {
    title: 'Privacy policy · Systems Grimoire',
    description: 'What Systems Grimoire stores, why, where, and how to ask for deletion (LGPD).',
    h1: 'Privacy policy',
    lead: 'In short: you can play without an account and without sending anything personal. If you sign in with Google, we keep the minimum the account needs. There are no ads and nothing is sold.',
    sections: [
      {
        h: 'Without an account',
        p: [
          'Designs, drafts, progress, nickname and language stay in your browser storage (localStorage). Clearing the site data in your browser deletes all of it.',
          'When you submit a design to the judge or ask the mentor, the design (components, links, settings and the requirements you wrote) goes to the server to be assessed and is not kept. If the judge is using AI, the design also goes to the AI provider set up by the author.',
        ],
      },
      {
        h: 'With a Google account',
        p: ['Sign-in uses Google (openid, email and profile scopes). We keep:'],
        ul: [
          'your Google account identifier, email, name and profile picture;',
          'the public nickname you choose;',
          'designs you save (deleted after 90 days without an update);',
          'progress: best score and XP of each quest, stars, interviewer questions, achievements, Ultimatum runs and the daily diagnoses you fixed;',
          'Ultimatum leaderboard results (nickname, score, outcome, rounds and seed). Daily boards expire after 30 days and free-seed boards after 90; the mark that you already ran the daily Ultimatum expires in 30 days;',
          'a session cookie (<code>sdq_session</code>, HttpOnly, 30 days) so you stay signed in.',
        ],
      },
      {
        h: 'What is public',
        p: ['Only your nickname and Ultimatum leaderboard results. Your Google email, name and picture are not shown to other players.'],
      },
      {
        h: 'Metrics and security',
        ul: [
          'Vercel Web Analytics and Speed Insights count visits and measure page speed, without cookies and without identifying you.',
          'Your IP address and account are used to limit abuse: the request counters expire within an hour. The game also counts, without knowing who you are, how many Ultimatum runs ended each way and which curses and boons were picked (the totals are gone after 40 days). The host keeps technical logs for a short time.',
          'If you use your own AI key in the mentor, it stays in your browser and never goes through the game server.',
        ],
      },
      {
        h: 'Who processes the data',
        p: [
          'Vercel (hosting and metrics), Upstash (key-value database), Google (sign-in) and the judge AI provider, when one is set up. These services may store data outside Brazil.',
        ],
      },
      {
        h: 'Your rights (LGPD)',
        p: [
          'Under Brazil’s General Data Protection Law (Law 13,709/2018) you can ask to see, correct, export or delete your data, and withdraw consent at any time. Account data exists because you asked for the account; IP records, to keep the service safe.',
          `To ask, open an ${ext(ISSUES_URL, 'issue on GitHub')} saying only that you want to talk about privacy (no personal data in it) or reach the author through the ${ext(AUTHOR_URL, 'GitHub profile')}. You get an answer within 15 days.`,
          'If you are under 18, sign in with Google only with permission from a parent or guardian.',
        ],
      },
      {
        h: 'Changes',
        p: ['When this policy changes, the date at the end of the page changes too. Any change that widens what is stored will be announced in the game.'],
      },
    ],
  },
};

const STATUS: Record<PageLocale, PageCopy> = {
  'pt-BR': {
    title: 'Status · Systems Grimoire',
    description: 'Se a API, o banco, o login e o juiz do Systems Grimoire estão respondendo agora.',
    h1: 'Status',
    lead: 'O que está respondendo agora. A página checa a API ao abrir; o resultado pode ter até 15 segundos de atraso.',
    sections: [],
  },
  en: {
    title: 'Status · Systems Grimoire',
    description: 'Whether the Systems Grimoire API, database, sign-in and judge are responding right now.',
    h1: 'Status',
    lead: 'What is responding right now. The page checks the API when it opens; the result may be up to 15 seconds old.',
    sections: [],
  },
};

const NOT_FOUND: Record<PageLocale, PageCopy> = {
  'pt-BR': {
    title: 'Página não encontrada · Systems Grimoire',
    description: 'Este endereço não existe no Systems Grimoire.',
    h1: 'Página não encontrada',
    lead: 'Esta página não está em nenhum capítulo do grimório. O endereço pode ter mudado ou ter sido digitado errado.',
    sections: [],
  },
  en: {
    title: 'Page not found · Systems Grimoire',
    description: 'This address does not exist on Systems Grimoire.',
    h1: 'Page not found',
    lead: 'This page is not in any chapter of the grimoire. The address may have changed or been mistyped.',
    sections: [],
  },
};

export const PAGES: Record<PageId, Record<PageLocale, PageCopy>> = {
  terms: TERMS,
  privacy: PRIVACY,
  status: STATUS,
  notFound: NOT_FOUND,
};

export const STATUS_COPY = {
  'pt-BR': {
    check: 'Checar de novo',
    checking: 'Checando…',
    checkedAt: 'Checado às {time}',
    api: 'API',
    kv: 'Banco de dados',
    auth: 'Login com Google',
    judge: 'Juiz',
    leaderboard: 'Ranking',
    ok: 'Funcionando',
    degraded: 'Instável',
    down: 'Fora do ar',
    off: 'Desligado',
    judgeAi: 'Com IA',
    judgeLocal: 'Avaliação local, sem IA',
    busy: 'Muitas checagens; tente em instantes',
    allOk: 'Tudo funcionando.',
    someDown: 'Algo não está respondendo. O jogo continua funcionando no navegador; o que depende do servidor pode falhar.',
  },
  en: {
    check: 'Check again',
    checking: 'Checking…',
    checkedAt: 'Checked at {time}',
    api: 'API',
    kv: 'Database',
    auth: 'Google sign-in',
    judge: 'Judge',
    leaderboard: 'Leaderboard',
    ok: 'Working',
    degraded: 'Unstable',
    down: 'Down',
    off: 'Turned off',
    judgeAi: 'With AI',
    judgeLocal: 'Local assessment, no AI',
    busy: 'Too many checks; try again shortly',
    allOk: 'Everything is working.',
    someDown: 'Something is not responding. The game keeps working in the browser; what depends on the server may fail.',
  },
} as const;
