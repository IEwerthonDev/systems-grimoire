import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountLanding, type Landing } from './landing-page';

describe('landing v2 (LANDING-V2 §3–§10)', () => {
  let host: HTMLElement;
  let landing: Landing | null;
  beforeEach(() => {
    host = document.createElement('div');
    host.id = 'landing';
    document.body.append(host);
    document.documentElement.removeAttribute('data-auth');
    landing = null;
  });
  afterEach(() => {
    landing?.destroy();
    host.remove();
  });

  const mount = async (extra: Partial<Parameters<typeof mountLanding>[1]> = {}): Promise<Landing> => {
    landing = await mountLanding(host, { locale: 'pt-BR', onPlay: vi.fn(), still: true, ...extra });
    await landing.stage().ready;
    return landing;
  };

  it('one h1 with the 3-second sentence, the approved logo and both actions', async () => {
    await mount();
    const h1s = host.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(h1s[0]!.textContent).toBe('Monte o sistema. Aguente a horda.');
    const img = host.querySelector<HTMLImageElement>('.lp-brand img')!;
    expect(img.alt).toBe('Systems Grimoire');
    expect(img.getAttribute('src')).toBe('/brand/logo-horizontal-compacto.svg');
    expect(host.querySelector('.lp-brand source')?.getAttribute('srcset')).toBe('/brand/selo.svg');
    const play = host.querySelector<HTMLAnchorElement>('[data-testid="landing-play-guest"]')!;
    expect(play.textContent).toBe('Jogar agora, sem login');
    expect(play.closest('a')!.getAttribute('href')).toBe('/play');
    expect(host.querySelector('[data-testid="landing-signin"]')?.getAttribute('href')).toBe('/api/auth/google');
    expect(host.textContent).not.toContain('System Design Quest');
  });

  it('AD-067: Missões and Ultimato sit side by side with the same weight; Ultimato opens the daily run', async () => {
    const onPlay = vi.fn();
    const onPlayUltimato = vi.fn();
    host.innerHTML = (await import('./markup')).renderLandingMarkup({ locale: 'pt-BR', ultimatumEnabled: true });
    host.dataset.locale = 'pt-BR';
    await mount({ onPlay, onPlayUltimato });
    const missions = host.querySelector<HTMLAnchorElement>('[data-testid="landing-mode-missions"]')!;
    const ult = host.querySelector<HTMLAnchorElement>('[data-testid="landing-mode-ultimatum"]')!;
    expect(missions.parentElement).toBe(ult.parentElement);
    expect(missions.className).toBe(ult.className);
    expect(missions.querySelector('b')!.textContent).toBe('Missões');
    expect(ult.querySelector('b')!.textContent).toBe('Ultimato');
    ult.click();
    expect(onPlayUltimato).toHaveBeenCalledWith('/play?ultimato=daily');
    expect(onPlay).not.toHaveBeenCalled();
    missions.click();
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('AD-067: with the flag off the Ultimato slot stays, says "Em breve" and is not a link', async () => {
    await mount();
    const ult = host.querySelector<HTMLElement>('[data-testid="landing-mode-ultimatum"]')!;
    expect(ult.tagName).toBe('SPAN');
    expect(ult.getAttribute('aria-disabled')).toBe('true');
    expect(ult.textContent).toContain('Em breve');
  });

  it('"Jogar agora" goes to /play through the app router', async () => {
    const onPlay = vi.fn();
    await mount({ onPlay });
    host.querySelector<HTMLElement>('[data-testid="landing-play-guest-bottom"]')!.click();
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  const ME = { name: 'Ewerthon Silva', pictureUrl: 'https://lh3.googleusercontent.com/a/photo=s96-c' };

  it('returning players see "Continuar jogando"; signed-in players lose the sign-in buttons', async () => {
    let resolveAuth: (v: typeof ME | null) => void = () => undefined;
    await mount({ returning: true, checkAuth: () => new Promise((r) => (resolveAuth = r)) });
    expect(host.querySelector('[data-testid="landing-play-guest"]')?.textContent).toBe('Continuar jogando');
    resolveAuth(ME);
    await settle();
    expect(document.documentElement.dataset.auth).toBe('in');
    for (const id of ['landing-signin', 'landing-signin-top']) {
      expect(host.querySelector(`[data-testid="${id}"]`)?.hasAttribute('data-signin')).toBe(true);
    }
  });

  it('signed in on a first visit also turns the CTA into "Continuar jogando"', async () => {
    await mount({ checkAuth: async () => ME });
    await settle();
    expect(host.querySelector('[data-testid="landing-play-guest"]')?.textContent).toBe('Continuar jogando');
  });

  it('signed in: the Google photo takes the place of "Entrar com Google" and leads to the game', async () => {
    const onPlay = vi.fn();
    let resolveAuth: (v: typeof ME) => void = () => undefined;
    await mount({ onPlay, checkAuth: () => new Promise((r) => (resolveAuth = r)) });
    const avatar = host.querySelector<HTMLAnchorElement>('[data-testid="landing-avatar"]')!;
    expect(avatar.hidden).toBe(true);
    resolveAuth(ME);
    await settle();
    expect(avatar.hidden).toBe(false);
    const img = avatar.querySelector('img')!;
    expect(img.getAttribute('src')).toBe(ME.pictureUrl);
    expect(img.alt).toBe('');
    expect(img.referrerPolicy).toBe('no-referrer');
    expect(avatar.getAttribute('aria-label')).toBe('Continuar jogando como Ewerthon Silva');
    expect(avatar.getAttribute('href')).toBe('/play');
    avatar.click();
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('without a photo, or when it fails to load, the avatar shows the initial', async () => {
    await mount({ checkAuth: async () => ({ name: 'ewerthon' }) });
    await settle();
    const avatar = host.querySelector<HTMLAnchorElement>('[data-testid="landing-avatar"]')!;
    expect(avatar.querySelector('img')).toBeNull();
    expect(avatar.querySelector('.lp-avatar__initial')?.textContent).toBe('E');
    landing!.destroy();
    host.innerHTML = '';
    await mount({ checkAuth: async () => ME });
    await settle();
    const again = host.querySelector<HTMLAnchorElement>('[data-testid="landing-avatar"]')!;
    again.querySelector('img')!.dispatchEvent(new Event('error'));
    expect(again.querySelector('img')).toBeNull();
    expect(again.hasAttribute('data-photo')).toBe(false);
    expect(again.querySelector('.lp-avatar__initial')?.textContent).toBe('E');
  });

  it('a picture URL from outside Google never reaches the page', async () => {
    await mount({ checkAuth: async () => ({ name: 'X', pictureUrl: 'https://evil.example/p.png' }) });
    await settle();
    expect(host.querySelector('[data-testid="landing-avatar"] img')).toBeNull();
  });

  it('signed out: no avatar, sign-in buttons stay, first visit keeps "Jogar agora"', async () => {
    await mount({ checkAuth: async () => null });
    await settle();
    expect(host.querySelector<HTMLElement>('[data-testid="landing-avatar"]')!.hidden).toBe(true);
    expect(document.documentElement.dataset.auth).toBeUndefined();
    expect(host.querySelector('[data-testid="landing-play-guest"]')?.textContent).toBe('Jogar agora, sem login');
  });

  it('the avatar label follows the language switch', async () => {
    await mount({ checkAuth: async () => ME });
    await settle();
    host.querySelector<HTMLButtonElement>('[data-testid="landing-locale-en"]')!.click();
    expect(host.querySelector('[data-testid="landing-avatar"]')!.getAttribute('aria-label')).toBe('Keep playing as Ewerthon Silva');
  });

  it('EN switch rewrites the page, the title and the html lang, and reports the choice', async () => {
    const onLocaleChange = vi.fn();
    await mount({ onLocaleChange });
    host.querySelector<HTMLButtonElement>('[data-testid="landing-locale-en"]')!.click();
    expect(host.querySelector('h1')!.textContent).toBe('Build the system. Survive the horde.');
    expect(document.title).toBe('Systems Grimoire · build the system, survive the horde');
    expect(document.documentElement.lang).toBe('en');
    expect(host.querySelector('[data-testid="landing-locale-en"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(onLocaleChange).toHaveBeenCalledWith('en');
    expect(host.querySelector('[data-testid="landing-readout"]')!.textContent).toMatch(/bottleneck/);
  });

  it('footer links to Terms and Privacy in the shown language', async () => {
    await mount();
    const hrefs = () => [...host.querySelectorAll<HTMLAnchorElement>('.lp-foot a')].map((a) => a.getAttribute('href'));
    expect(hrefs()).toEqual(expect.arrayContaining(['/termos', '/privacidade']));
    host.querySelector<HTMLButtonElement>('[data-testid="landing-locale-en"]')!.click();
    expect(hrefs()).toEqual(expect.arrayContaining(['/en/terms', '/en/privacy']));
    expect(host.querySelector('.lp-foot')!.textContent).toMatch(/Terms of use.*Privacy/);
  });

  it('switching language moves canonical and og:url between / and /en', async () => {
    const link = document.createElement('link');
    link.rel = 'canonical';
    link.href = 'https://systems-grimoire.vercel.app/';
    const og = document.createElement('meta');
    og.setAttribute('property', 'og:url');
    og.setAttribute('content', 'https://systems-grimoire.vercel.app/');
    document.head.append(link, og);
    try {
      await mount();
      host.querySelector<HTMLButtonElement>('[data-testid="landing-locale-en"]')!.click();
      expect(link.href).toBe('https://systems-grimoire.vercel.app/en');
      expect(og.getAttribute('content')).toBe('https://systems-grimoire.vercel.app/en');
      host.querySelector<HTMLButtonElement>('[data-testid="landing-locale-pt-BR"]')!.click();
      expect(link.href).toBe('https://systems-grimoire.vercel.app/');
    } finally {
      link.remove();
      og.remove();
    }
  });

  it('Ultimatum is behind the flag: "Em breve", no button or link in the section', async () => {
    await mount();
    const section = host.querySelector('[data-testid="landing-ultimatum"]')!;
    expect(host.querySelector('[data-testid="landing-ultimatum-tag"]')?.textContent).toBe('Em breve');
    expect(section.querySelectorAll('a, button')).toHaveLength(0);
  });

  it('with the flag on the tag reads "Modo novo", still without a link', async () => {
    const { renderLandingMarkup } = await import('./markup');
    const html = renderLandingMarkup({ locale: 'pt-BR', ultimatumEnabled: true });
    expect(html).toContain('>Modo novo<');
    expect(html).not.toContain('>Em breve<');
  });

  it('incident panel and judges are labelled as examples', async () => {
    await mount();
    expect(host.querySelector('.lp-incp')?.getAttribute('aria-label')).toMatch(/^Exemplo/);
    expect(host.querySelector('.lp-court')?.getAttribute('aria-label')).toMatch(/^Exemplo/);
  });

  it('stage is decorative; the slider has a value text and the bottleneck sentence is live', async () => {
    await mount();
    expect(host.querySelector('.lp-field')?.getAttribute('aria-hidden')).toBe('true');
    const slider = host.querySelector<HTMLInputElement>('[data-testid="landing-traffic"]')!;
    expect(host.querySelector(`label[for="${slider.id}"]`)).not.toBeNull();
    expect(slider.getAttribute('aria-valuetext')).toBe('8.000 RPS');
    const readout = host.querySelector('[data-testid="landing-readout"]')!;
    expect(readout.getAttribute('aria-live')).toBe('polite');
    expect(readout.textContent).toContain('App Server é o gargalo');
  });

  it('the slider drives the real engine: at 80.000 RPS the load balancer is hot too', async () => {
    const l = await mount();
    l.stage().setRps(80_000);
    expect(host.querySelector('[data-testid="landing-readout"]')!.textContent).toContain('Load Balancer');
    expect(host.querySelector('[data-testid="landing-node-lb"]')!.getAttribute('data-state')).toBe('hot');
    expect(host.querySelector<HTMLInputElement>('[data-testid="landing-traffic"]')!.getAttribute('aria-valuetext')).toBe('80.000 RPS');
  });

  it('facts show counted numbers', async () => {
    await mount();
    const nums = [...host.querySelectorAll('[data-testid="landing-facts"] dt')].map((d) => d.textContent);
    expect(nums).toEqual(['5', '28', '18', '23', 'PT/EN', 'MIT']);
  });

  it('hydrates prerendered HTML instead of rendering it again', async () => {
    await mount();
    const h1 = host.querySelector('h1');
    landing!.destroy();
    landing = await mountLanding(host, { locale: 'pt-BR', onPlay: vi.fn(), still: true });
    expect(host.querySelector('h1')).toBe(h1);
  });
});
