import './theme/global.css';
import './landing/landing.css';
import { adoptViewerLocale, getLocale, setLocale } from './i18n/locale';
import { isLandingLocale, type LandingLocale } from './landing/copy';
import { enableDeferredCss } from './landing/deferred-css';
import { mountLanding, type Landing } from './landing/landing-page';
import { fetchLandingUser, type LandingUser } from './landing/session';
import { landingLocaleOf, landingPath, PLAY_PATH } from './routing/routes';
import { startRouter, type Router } from './routing/router';
import { hasPriorVisit, markIntroSeen } from './storage/intro';
import { injectWebMetrics } from './analytics/web-metrics';

type GameModule = typeof import('./game/start-game');

/** Trocado no build pela lista de arquivos do chunk do jogo (plugin `game-preload` do vite.config). */
const GAME_PRELOAD = '__SG_GAME_PRELOAD__';

let game: Promise<GameModule> | null = null;
const loadGame = (): Promise<GameModule> => (game ??= import('./game/start-game'));

function preloadGame(): void {
  if (game) return;
  if (GAME_PRELOAD.startsWith('__')) {
    void loadGame();
    return;
  }
  for (const file of GAME_PRELOAD.split(',')) {
    if (!file || document.head.querySelector(`link[href="/${file}"]`)) continue;
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.href = `/${file}`;
    document.head.append(link);
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function initialLocale(storage: Storage | undefined): LandingLocale {
  if (landingLocaleOf(location.pathname) === 'en') {
    if (storage) setLocale('en', storage);
    return 'en';
  }
  const param = new URLSearchParams(location.search).get('lang');
  const fromParam = param === 'pt' ? 'pt-BR' : param;
  if (isLandingLocale(fromParam)) {
    if (storage) setLocale(fromParam, storage);
    return fromParam;
  }
  if (!storage) return 'pt-BR';
  const stored = getLocale(storage);
  return isLandingLocale(stored) ? stored : 'pt-BR';
}

async function checkAuth(): Promise<LandingUser | null> {
  await new Promise((r) => setTimeout(r, 0));
  return fetchLandingUser();
}

enableDeferredCss();

const storage = safeStorage();
const landingRoot = document.getElementById('landing');
const app = document.getElementById('app');
let landing: Promise<Landing> | null = null;
let router: Router | null = null;

/** A URL da landing acompanha o idioma mostrado: EN em `/en`, PT em `/`. */
function syncLandingUrl(locale: LandingLocale): void {
  const path = landingPath(locale);
  if (location.pathname !== path) history.replaceState(history.state, '', `${path}${location.search}${location.hash}`);
}

function showLanding(): void {
  if (!landingRoot) return;
  if (landing) {
    const locale = initialLocale(storage);
    syncLandingUrl(locale);
    void landing.then((l) => {
      l.setLocale(locale);
      l.setReturning(hasPriorVisit(storage));
      l.show();
    });
    return;
  }
  const locale = initialLocale(storage);
  syncLandingUrl(locale);
  landing = mountLanding(landingRoot, {
    locale,
    returning: hasPriorVisit(storage),
    checkAuth,
    onPlay: () => {
      markIntroSeen(storage);
      router?.navigate(PLAY_PATH);
    },
    onPlayUltimato: (href) => {
      markIntroSeen(storage);
      router?.navigate(href);
    },
    onPlayHref: (href) => {
      markIntroSeen(storage);
      router?.navigate(href);
    },
    onPrefetch: preloadGame,
    onLocaleChange: (next) => {
      if (storage) setLocale(next, storage);
      syncLandingUrl(next);
    },
  });
}

function showGame(): void {
  if (!app) return;
  void loadGame().then((m) => m.startGame(app));
}

/* link compartilhado: painel, tour, veredito e convite do X no idioma de quem vê, não do autor (AD-135) */
if (location.pathname.startsWith(PLAY_PATH) && /[?&](d|duel)=/.test(location.search)) adoptViewerLocale(storage);

function leaveGame(): void {
  if (!app || !game) return;
  void game.then((m) => m.leaveGame(app));
}

router = startRouter({
  onRoute: (route) => {
    if (route === 'landing') {
      leaveGame();
      showLanding();
    } else showGame();
  },
});

injectWebMetrics();
/* Convite do X (AD-127) fora do chunk de entrada: carrega depois do load, o modal só abre segundos depois. */
const bootFollowX = (): void => {
  void import('./follow-x/follow-x-boot').then((m) => m.startFollowX(storage, import.meta.env.VITE_FOLLOW_X === 'off'));
};
if (document.readyState === 'complete') bootFollowX();
else addEventListener('load', bootFollowX, { once: true });
