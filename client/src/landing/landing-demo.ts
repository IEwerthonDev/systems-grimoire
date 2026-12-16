import type { LandingLocale } from './copy';
import { demoCopy, type DemoCopyKey } from './demo-copy';
import { evaluateDemo } from './demo-engine';
import {
  canAddReplica,
  canRelease,
  DEMO_MAX_REPLICAS,
  DEMO_RPS,
  DEMO_START,
  DEMO_TUTORIAL_ENTRY,
  demoReduce,
  demoStep,
  type DemoAction,
  type DemoPhase,
  type DemoState,
} from './demo-script';

/** O que o e2e e quem depura leem (AD-185): estado, não pixels. */
export interface LandingDemoSnapshot {
  loaded: true;
  phase: DemoPhase;
  step: 1 | 2 | 3;
  replicas: number;
  releases: number;
  rps: number;
  servedRps: number | null;
  holds: boolean | null;
  hot: string[];
  app: { level: string; utilPct: number } | null;
  ctaHref: string | null;
  locale: LandingLocale;
}

declare global {
  interface Window {
    __LANDING_DEMO__?: LandingDemoSnapshot;
  }
}

export interface LandingDemo {
  dispatch(action: DemoAction): void;
  setLocale(locale: LandingLocale): void;
  snapshot(): LandingDemoSnapshot;
  destroy(): void;
}

const ACTS: Record<string, DemoAction> = { release: { type: 'release' }, replica: { type: 'addReplica' }, reset: { type: 'reset' } };

export function actionOf(el: Element | null): DemoAction | null {
  const name = el?.closest<HTMLElement>('[data-demo-act]')?.dataset.demoAct;
  return name ? (ACTS[name] ?? null) : null;
}

/**
 * A demo jogável da landing (AD-185) sobre o markup pré-renderizado de `renderDemoMarkup`.
 * Carregada por `import()` quando a seção chega perto da tela ou no primeiro toque nela.
 */
export function mountLandingDemo(section: HTMLElement, options: { locale: LandingLocale }): LandingDemo {
  let locale = options.locale;
  let state: DemoState = DEMO_START;
  const q = <T extends HTMLElement>(sel: string): T => section.querySelector<T>(sel)!;
  const say = q<HTMLElement>('.lp-demo__say');
  const todo = q<HTMLElement>('.lp-demo__do');
  for (const el of [say, todo]) {
    delete el.dataset.pt;
    delete el.dataset.en;
  }
  const release = q<HTMLButtonElement>('[data-demo-act="release"]');
  const replica = q<HTMLButtonElement>('[data-demo-act="replica"]');
  const reset = q<HTMLButtonElement>('[data-demo-act="reset"]');
  const cta = q<HTMLAnchorElement>('[data-testid="landing-demo-cta"]');
  const reps = q<HTMLElement>('.lp-demo__reps');
  const node = (id: string): HTMLElement => q<HTMLElement>(`.lp-demo__node[data-id="${id}"]`);

  const nf = (): Intl.NumberFormat => new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR');
  const tx = (key: DemoCopyKey, vars: Record<string, string | number> = {}): string => demoCopy(locale, key, vars);

  const snapshot = (): LandingDemoSnapshot => {
    const r = state.reading;
    return {
      loaded: true,
      phase: state.phase,
      step: demoStep(state.phase),
      replicas: state.replicas,
      releases: state.releases,
      rps: DEMO_RPS,
      servedRps: r?.servedRps ?? null,
      holds: r ? r.holds : null,
      hot: r ? [...r.hot] : [],
      app: r ? { ...r.nodes.app } : null,
      ctaHref: state.phase === 'won' ? DEMO_TUTORIAL_ENTRY : null,
      locale,
    };
  };

  function render(): void {
    const f = nf();
    const r = state.reading;
    section.dataset.phase = state.phase;
    section.dataset.horde = r ? 'on' : 'off';
    for (const li of section.querySelectorAll<HTMLElement>('.lp-demo__steps li')) {
      const n = Number(li.dataset.step);
      const cur = demoStep(state.phase);
      if (n === cur) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
      li.dataset.done = String(n < cur || state.phase === 'won');
    }
    reps.textContent = `×${state.replicas}`;
    const users = node('users');
    users.dataset.state = r ? 'ok' : 'idle';
    users.querySelector<HTMLElement>('.lp-demo__num')!.textContent = `${f.format(r ? r.rps : 0)} req/s`;
    users.querySelector<HTMLElement>('.lp-meter')!.style.setProperty('--v', r ? '100%' : '3%');
    for (const id of ['lb', 'app', 'db'] as const) {
      const el = node(id);
      const n = r?.nodes[id];
      el.dataset.state = n ? n.level : 'idle';
      el.dataset.down = String(n?.level === 'hot');
      const meter = el.querySelector<HTMLElement>('.lp-meter')!;
      meter.style.setProperty('--v', `${Math.min(100, Math.max(3, n?.utilPct ?? 0))}%`);
      meter.style.setProperty('--c', n?.level === 'hot' ? 'var(--g-hot)' : n?.level === 'warn' ? 'var(--g-warn)' : 'var(--g-ok)');
      el.querySelector<HTMLElement>('.lp-demo__num')!.textContent = `${f.format(n?.utilPct ?? 0)}%`;
      el.querySelector<HTMLElement>('.lp-demo__flag')!.hidden = n?.level !== 'hot';
    }
    for (const w of section.querySelectorAll<HTMLElement>('.lp-demo__wire')) {
      const edge = w.dataset.edge as 'users-lb' | 'lb-app' | 'app-db';
      const to = edge.split('-')[1] as 'lb' | 'app' | 'db';
      w.dataset.hot = String(r?.nodes[to].level === 'hot');
      w.querySelector<HTMLElement>('.lp-demo__wrps')!.textContent = r ? `${f.format(r.edgeRps[edge])}/s` : '';
    }
    const app = r?.nodes.app;
    const vars = { rps: f.format(DEMO_RPS), u: f.format(app?.utilPct ?? 0), served: f.format(r?.servedRps ?? 0), n: state.replicas };
    if (state.phase === 'idle') {
      say.textContent = tx('idleSay', vars);
      todo.textContent = tx('idleDo');
    } else if (state.phase === 'down') {
      say.textContent = tx('downSay', vars);
      todo.textContent = tx(state.releases > 1 ? 'downAgainDo' : 'downDo');
    } else if (state.phase === 'fixed') {
      say.textContent = tx('fixedSay', vars);
      todo.textContent = tx('fixedDo');
    } else {
      say.textContent = tx('wonSay', vars);
      todo.textContent = tx('wonDo');
    }
    release.disabled = !canRelease(state);
    release.hidden = state.phase === 'won';
    replica.disabled = !canAddReplica(state);
    replica.hidden = state.phase === 'won' || state.phase === 'idle';
    replica.title = state.replicas >= DEMO_MAX_REPLICAS ? tx('maxed') : '';
    cta.hidden = state.phase !== 'won';
    reset.hidden = state.phase === 'idle';
    window.__LANDING_DEMO__ = snapshot();
  }

  /* o botão apertado pode sumir ou travar: o foco vai para o próximo passo, não para o <body> */
  function moveFocus(from: Element | null): void {
    if (!from || !section.contains(from)) return;
    const stuck = (from as HTMLElement).hidden || (from as HTMLButtonElement).disabled;
    const next = state.phase === 'won' ? cta : state.phase === 'idle' ? release : state.phase === 'down' ? replica : stuck ? release : null;
    if (next && next !== from) next.focus();
  }

  const dispatch = (action: DemoAction): void => {
    const active = document.activeElement;
    const next = demoReduce(state, action, (replicas) => evaluateDemo(replicas));
    if (next === state) return;
    state = next;
    render();
    moveFocus(active);
  };

  const onClick = (ev: MouseEvent): void => {
    const action = actionOf(ev.target as Element);
    if (!action) return;
    ev.preventDefault();
    dispatch(action);
  };
  section.addEventListener('click', onClick);
  render();

  return {
    dispatch,
    setLocale(next) {
      locale = next;
      render();
    },
    snapshot,
    destroy() {
      section.removeEventListener('click', onClick);
    },
  };
}
