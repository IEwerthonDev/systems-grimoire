import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountLanding, type Landing } from './landing-page';

/** AD-185: a demo jogável da landing de ponta a ponta no DOM, com o motor real. */
describe('demo jogável da landing (AD-185)', () => {
  let host: HTMLElement;
  let landing: Landing | null = null;
  beforeEach(() => {
    host = document.createElement('div');
    host.id = 'landing';
    document.body.append(host);
    delete window.__LANDING_DEMO__;
  });
  afterEach(() => {
    landing?.destroy();
    landing = null;
    host.remove();
  });

  const mount = async (extra: Partial<Parameters<typeof mountLanding>[1]> = {}): Promise<Landing> => {
    landing = await mountLanding(host, { locale: 'pt-BR', onPlay: vi.fn(), still: true, ...extra });
    await landing.stage().ready;
    return landing;
  };
  const el = (id: string): HTMLElement => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  const state = () => window.__LANDING_DEMO__!;
  /* teclado: foco no botão e Enter (o clique de um botão focado) */
  const press = (id: string): void => {
    el(id).focus();
    el(id).click();
  };

  it('fica logo depois do topo, ensina o tráfego e só deixa soltar a horda', async () => {
    await mount();
    const demo = el('landing-demo');
    expect(demo.previousElementSibling?.classList.contains('lp-hero')).toBe(true);
    expect(el('landing-demo-say').textContent).toContain('requisições por segundo (req/s)');
    expect((el('landing-demo-replica') as HTMLButtonElement).disabled).toBe(true);
    expect(el('landing-demo-cta').hidden).toBe(true);
  });

  it('o primeiro clique antes do chunk chegar não se perde: horda → cai → réplica → aguenta → CTA', async () => {
    const onPlayHref = vi.fn();
    const l = await mount({ onPlayHref });
    press('landing-demo-release');
    await l.demo();
    expect(state()).toMatchObject({ loaded: true, phase: 'down', step: 2, hot: ['app'], holds: false });
    expect(state().app!.utilPct).toBeGreaterThan(100);
    expect(el('landing-demo-node-app').dataset.state).toBe('hot');
    expect(el('landing-demo-say').textContent).toContain('é o gargalo');
    expect(el('landing-demo-do').textContent).toContain('+ réplica');
    expect(document.activeElement).toBe(el('landing-demo-replica'));

    press('landing-demo-replica');
    expect(state()).toMatchObject({ phase: 'fixed', replicas: 2, step: 3 });
    expect(el('landing-demo-reps').textContent).toBe('×2');

    press('landing-demo-release');
    expect(state()).toMatchObject({ phase: 'won', holds: true, hot: [], ctaHref: '/play?tutorial=f1' });
    const cta = el('landing-demo-cta') as HTMLAnchorElement;
    expect(cta.hidden).toBe(false);
    expect(document.activeElement).toBe(cta);
    cta.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    expect(onPlayHref).toHaveBeenCalledWith('/play?tutorial=f1');
  });

  it('PT/EN: a troca de idioma vale para o texto estático e para o passo atual', async () => {
    const l = await mount();
    const d = (await l.demo())!;
    d.dispatch({ type: 'release' });
    l.setLocale('en');
    expect(host.querySelector('#lp-h-demo')!.textContent).toBe('Get the game in 1 minute');
    expect(el('landing-demo-say').textContent).toContain('bottleneck');
    expect(el('landing-demo-say').textContent).toContain('3,000');
    expect(state().locale).toBe('en');
    d.dispatch({ type: 'reset' });
    expect(state().phase).toBe('idle');
    expect(el('landing-demo-say').textContent).toContain('requests per second');
  });
});
