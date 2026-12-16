import { copy, copyHtml, isLandingLocale, type CopyKey, type LandingLocale } from './copy';
import { ULTIMATUM_ENABLED } from './facts';
import { mountHordeStage, type HordeStage } from './horde-stage';
import type { LandingDemo } from './landing-demo';
import { initialOf, safePictureUrl, type LandingUser } from './session';
import { landingPath } from '../routing/routes';
import { bindPaletteButton } from '../ui/palette-button';

export interface LandingOptions {
  locale: LandingLocale;
  /** "Jogar agora" / "Continuar jogando": vai pra /play. */
  onPlay(): void;
  /** "Ultimato": vai pra /play com o Ultimato do dia. */
  onPlayUltimato?(href: string): void;
  /** CTA da demo (AD-185): vai pra /play com o tutorial da missão 1 (`href` traz o `?tutorial=`). */
  onPlayHref?(href: string): void;
  /** Hover ou foco no CTA: baixa o jogo antes do clique. */
  onPrefetch?(): void;
  onLocaleChange?(locale: LandingLocale): void;
  /** Visita anterior neste navegador (troca o rótulo do CTA). */
  returning?: boolean;
  /** Sessão do Google; resolve depois do primeiro paint. `null` = deslogado. */
  checkAuth?(): Promise<LandingUser | null>;
  /** Testes: sem quadros de animação. */
  still?: boolean;
}

export interface Landing {
  root: HTMLElement;
  setLocale(locale: LandingLocale): void;
  /** Voltou do jogo: o CTA vira "Continuar jogando". */
  setReturning(returning: boolean): void;
  show(): void;
  stage(): HordeStage;
  /** Carrega e monta a demo jogável (AD-185); a landing também faz isso sozinha quando ela chega perto da tela. */
  demo(): Promise<LandingDemo | null>;
  destroy(): void;
}

const META: Array<[string, CopyKey]> = [
  ['meta[name="description"]', 'meta.description'],
  ['meta[property="og:title"]', 'meta.title'],
  ['meta[property="og:description"]', 'meta.ogDescription'],
  ['meta[property="og:image:alt"]', 'meta.ogAlt'],
  ['meta[name="twitter:title"]', 'meta.title'],
  ['meta[name="twitter:description"]', 'meta.ogDescription'],
];

/**
 * Hidrata a landing. O HTML vem pronto do build (prerender do `vite.config.ts`); sem ele
 * (testes, dev sem plugin) o markup é gerado aqui.
 */
export async function mountLanding(root: HTMLElement, options: LandingOptions): Promise<Landing> {
  if (!root.querySelector('.lp-hero')) {
    const { renderLandingMarkup } = await import('./markup');
    root.innerHTML = renderLandingMarkup({ locale: 'pt-BR', ultimatumEnabled: ULTIMATUM_ENABLED });
    root.dataset.locale = 'pt-BR';
  }
  root.setAttribute('data-testid', 'landing');
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.dataset.motion = reduced || options.still ? 'off' : 'on';

  let locale: LandingLocale = isLandingLocale(root.dataset.locale) ? root.dataset.locale : 'pt-BR';
  let ctaKey: CopyKey = options.returning ? 'cta.continue' : 'cta.play';

  const applyCta = (): void => {
    for (const span of root.querySelectorAll<HTMLElement>('[data-cta]')) {
      span.dataset.k = ctaKey;
      span.textContent = copy(locale, ctaKey);
    }
  };

  const applyLocale = (next: LandingLocale): void => {
    locale = next;
    root.dataset.locale = next;
    for (const el of root.querySelectorAll<HTMLElement>('[data-k]')) {
      el.innerHTML = copyHtml(next, el.dataset.k as CopyKey);
    }
    for (const el of root.querySelectorAll<HTMLElement>('[data-k-aria]')) {
      el.setAttribute('aria-label', copy(next, el.dataset.kAria as CopyKey));
      if (el.hasAttribute('title')) el.title = copy(next, el.dataset.kAria as CopyKey);
    }
    for (const el of root.querySelectorAll<HTMLElement>('[data-pt][data-en]')) {
      el.textContent = next === 'en' ? el.dataset.en! : el.dataset.pt!;
    }
    for (const a of root.querySelectorAll<HTMLAnchorElement>('[data-href-pt][data-href-en]')) {
      a.setAttribute('href', next === 'en' ? a.dataset.hrefEn! : a.dataset.hrefPt!);
    }
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
      b.setAttribute('aria-pressed', String(b.dataset.lang === next));
    }
    const fmt = new Intl.NumberFormat(next === 'en' ? 'en-US' : 'pt-BR');
    for (const el of root.querySelectorAll<HTMLElement>('.lp-ladder .lp-mono')) {
      const n = Number(el.textContent?.replace(/\D/g, '') ?? 0);
      el.textContent = `${fmt.format(n)} XP`;
    }
    const v = root.querySelectorAll<HTMLElement>('.lp-incp .lp-v');
    if (v[0]) v[0].textContent = next === 'en' ? '96.2%' : '96,2%';
    const slo = root.querySelector<HTMLElement>('.lp-incp .lp-slo');
    if (slo) slo.textContent = `SLO ${next === 'en' ? '99.9%' : '99,9%'}`;
    document.documentElement.lang = next;
    document.title = copy(next, 'meta.title');
    for (const [sel, key] of META) document.head.querySelector(sel)?.setAttribute('content', copy(next, key));
    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) {
      const url = new URL(landingPath(next), canonical.href).href;
      canonical.href = url;
      document.head.querySelector('meta[property="og:url"]')?.setAttribute('content', url);
    }
    applyCta();
    labelAvatar();
    stage?.setLocale(next);
    demo?.setLocale(next);
  };

  let stage: HordeStage | null = null;
  let demo: LandingDemo | null = null;
  let demoLoad: Promise<LandingDemo | null> | null = null;
  let destroyed = false;
  const demoSection = root.querySelector<HTMLElement>('[data-demo]');
  /* AD-185: a demo (controle + motor) é import dinâmico, como o motor do palco (AD-160) */
  const loadDemo = (): Promise<LandingDemo | null> =>
    (demoLoad ??= demoSection
      ? import('./landing-demo').then((m) => {
          if (destroyed) return null;
          demo = m.mountLandingDemo(demoSection, { locale });
          return demo;
        })
      : Promise.resolve(null));
  let user: LandingUser | null = null;

  const avatar = root.querySelector<HTMLAnchorElement>('[data-avatar]');
  const labelAvatar = (): void => {
    if (!avatar || !user) return;
    const label = user.name ? copy(locale, 'top.account', { name: user.name }) : copy(locale, 'top.accountAnon');
    avatar.setAttribute('aria-label', label);
    avatar.title = label;
  };
  /* foto do Google; sem foto (ou se ela não carregar) fica a inicial */
  const showAvatar = (): void => {
    if (!avatar || !user) return;
    const initial = avatar.querySelector<HTMLElement>('.lp-avatar__initial');
    if (initial) initial.textContent = initialOf(user.name) || '•';
    avatar.querySelector('img')?.remove();
    const src = safePictureUrl(user.pictureUrl);
    if (src) {
      const img = document.createElement('img');
      img.alt = '';
      img.width = 40;
      img.height = 40;
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => {
        img.remove();
        delete avatar.dataset.photo;
      }, { once: true });
      img.src = src;
      avatar.dataset.photo = 'true';
      avatar.prepend(img);
    }
    labelAvatar();
    avatar.hidden = false;
  };

  const onClick = (ev: MouseEvent): void => {
    const target = ev.target as Element;
    const plain = ev.button === 0 && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey;
    const ultimato = target.closest<HTMLAnchorElement>('[data-play-ultimato]');
    if (ultimato && plain && options.onPlayUltimato) {
      ev.preventDefault();
      options.onPlayUltimato(ultimato.getAttribute('href') ?? '/play');
      return;
    }
    const href = target.closest<HTMLAnchorElement>('[data-play-href]');
    if (href && plain && options.onPlayHref) {
      ev.preventDefault();
      options.onPlayHref(href.getAttribute('href') ?? '/play');
      return;
    }
    if (!demo && demoSection?.contains(target)) {
      const act = target.closest<HTMLElement>('[data-demo-act]');
      if (act) {
        ev.preventDefault();
        void loadDemo().then((d) => d?.dispatch(act.dataset.demoAct === 'release' ? { type: 'release' } : act.dataset.demoAct === 'replica' ? { type: 'addReplica' } : { type: 'reset' }));
        return;
      }
    }
    const play = target.closest<HTMLAnchorElement>('[data-play]');
    if (play && plain) {
      ev.preventDefault();
      options.onPlay();
      return;
    }
    const lang = target.closest<HTMLButtonElement>('[data-lang]');
    if (lang && isLandingLocale(lang.dataset.lang) && lang.dataset.lang !== locale) {
      applyLocale(lang.dataset.lang);
      options.onLocaleChange?.(lang.dataset.lang);
    }
  };
  let prefetched = false;
  const onIntent = (ev: Event): void => {
    if (prefetched || !(ev.target as Element).closest?.('[data-play], [data-play-ultimato], [data-play-href]')) return;
    prefetched = true;
    options.onPrefetch?.();
  };
  root.addEventListener('click', onClick);
  const paletteBtn = root.querySelector<HTMLButtonElement>('[data-palette-open]');
  const unbindPalette = paletteBtn ? bindPaletteButton(paletteBtn, { locale: () => locale }) : () => undefined;
  root.addEventListener('pointerover', onIntent);
  root.addEventListener('focusin', onIntent);
  root.addEventListener('touchstart', onIntent, { passive: true });

  if (locale !== options.locale) applyLocale(options.locale);
  else {
    document.documentElement.lang = locale;
    applyCta();
  }

  stage = mountHordeStage(root, { locale, still: options.still });

  let demoIo: IntersectionObserver | null = null;
  const onDemoIntent = (): void => void loadDemo();
  if (demoSection) {
    demoSection.addEventListener('focusin', onDemoIntent);
    demoSection.addEventListener('pointerdown', onDemoIntent);
    if (typeof IntersectionObserver === 'function') {
      demoIo = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        demoIo?.disconnect();
        void loadDemo();
      }, { rootMargin: '0px 0px 320px 0px' });
      demoIo.observe(demoSection);
    }
  }

  /* a carta "Escolhida" sobe 10px quando a seção entra na tela, uma vez */
  const curses = root.querySelector<HTMLElement>('.lp-curses');
  let curseIo: IntersectionObserver | null = null;
  if (curses) {
    if (root.dataset.motion === 'off' || typeof IntersectionObserver !== 'function') curses.dataset.seen = 'true';
    else {
      curseIo = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          curses.dataset.seen = 'true';
          curseIo?.disconnect();
        }
      }, { threshold: 0.4 });
      curseIo.observe(curses);
    }
  }

  void options.checkAuth?.().then(
    (signedIn) => {
      if (!signedIn || !root.isConnected) return;
      user = signedIn;
      document.documentElement.dataset.auth = 'in';
      ctaKey = 'cta.continue';
      applyCta();
      showAvatar();
    },
    () => undefined,
  );

  return {
    root,
    setLocale: (next) => {
      if (next !== locale) applyLocale(next);
    },
    setReturning: (returning) => {
      if (!returning || ctaKey === 'cta.continue') return;
      ctaKey = 'cta.continue';
      applyCta();
    },
    show: () => stage?.relayout(),
    stage: () => stage!,
    demo: loadDemo,
    destroy() {
      destroyed = true;
      demoIo?.disconnect();
      demoSection?.removeEventListener('focusin', onDemoIntent);
      demoSection?.removeEventListener('pointerdown', onDemoIntent);
      demo?.destroy();
      root.removeEventListener('click', onClick);
      unbindPalette();
      root.removeEventListener('pointerover', onIntent);
      root.removeEventListener('focusin', onIntent);
      root.removeEventListener('touchstart', onIntent);
      curseIo?.disconnect();
      stage?.destroy();
    },
  };
}
