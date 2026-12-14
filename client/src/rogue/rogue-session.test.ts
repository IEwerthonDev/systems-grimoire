import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROGUE_START_GRAPH, type ArchitectureGraph } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { PALETTE_DROP_EVENT } from '../ui/palette';
import { mountBlueprintCanvas } from '../blueprint/blueprint-canvas';
import { mountPhaseNavigation, type PhaseNavigation } from '../session/phase-navigation';
import { getGraph, getSession, resetSessionStore, setGraph } from '../session/session-store';
import { initGameState } from '../test-hook';
import { createRogueController, type RogueController } from './rogue-controller';
import type { RogueChrome } from './rogue-session';
import { rogueEndScreen } from '../ui/rogue-screens';
import { loadStoredRun } from './rogue-storage';
import { DRAFT_STORAGE_KEY } from '../storage/keys';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

describe('Ultimato session on the canvas', () => {
  let container: HTMLDivElement;
  let storage: Storage;
  let nav: PhaseNavigation | null = null;
  const q = <T extends Element = HTMLElement>(sel: string): T | null => container.querySelector<T>(sel);
  const mount = (c: RogueController): PhaseNavigation => (nav = mountPhaseNavigation(container, { mode: 'rogue', problemId: '__sandbox__', rogue: c, storage }));

  beforeEach(() => {
    setLocale('pt-BR');
    resetSessionStore();
    initGameState();
    storage = memoryStorage();
    container = document.createElement('div');
    document.body.append(container);
  });

  afterEach(() => {
    nav?.destroy();
    nav = null;
    container.remove();
  });

  it('T16: opens on the canvas with the start drawing at the round load, titled by the run', () => {
    mount(createRogueController({ start: { kind: 'free', seed: 123 }, mode: 'rogue', storage }));
    expect(getSession()).toMatchObject({ mode: 'rogue', phase: 'canvas' });
    expect(getGraph().nodes.map((n) => n.id)).toEqual(ROGUE_START_GRAPH.nodes.map((n) => n.id));
    expect(getGraph().simulation?.rps).toBe(1000);
    expect(q('[data-testid="session-title"]')!.textContent).toBe('Ultimato · semente 123');
    expect(window.__GAME_STATE__.rogue).toMatchObject({ seed: 123, round: 1 });
  });

  it('has no Mentor, no Desastre and no Submeter: the run is not judged', () => {
    mount(createRogueController({ start: { kind: 'free', seed: 1 }, mode: 'rogue', storage }));
    expect(q('[data-testid="mentor-fab"]')).toBeNull();
    expect(q('[data-testid="chaos-lab-fab"]')).toBeNull();
    expect(q('[data-testid="submit-button"]')).toBeNull();
    expect(q('[data-testid="live-metrics-fab"]')).not.toBeNull();
  });

  it('keeps the drawing in progress in the saved run, never in the lab draft', () => {
    mount(createRogueController({ start: { kind: 'free', seed: 2 }, mode: 'rogue', storage }));
    const g = getGraph();
    setGraph({ ...g, nodes: g.nodes.map((n) => (n.id === 'app' ? { ...n, replicas: 4 } : n)) });
    expect(loadStoredRun(storage)?.draft?.nodes.find((n) => n.id === 'app')?.replicas).toBe(4);
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
  });

  it('the interview mode never mounts the Ultimato', () => {
    nav = mountPhaseNavigation(container, { mode: 'interview', storage });
    expect(window.__GAME_STATE__.rogue ?? null).toBeNull();
    expect(q('[data-testid="rogue-hud"]')).toBeNull();
  });
});

describe('Ultimato session: restricted Grimório (T17)', () => {
  let container: HTMLDivElement;
  let nav: PhaseNavigation | null = null;
  beforeEach(() => {
    setLocale('pt-BR');
    resetSessionStore();
    initGameState();
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    nav?.destroy();
    nav = null;
    container.remove();
  });

  it('a locked type dropped on the canvas by any path never reaches it and the player is told why', () => {
    const canvas = document.createElement('div');
    container.append(canvas);
    const storage = memoryStorage();
    nav = mountPhaseNavigation(container, { mode: 'rogue', problemId: '__sandbox__', canvas, storage, rogue: createRogueController({ start: { kind: 'free', seed: 11 }, mode: 'rogue', storage }) });
    const reached = vi.fn();
    canvas.addEventListener(PALETTE_DROP_EVENT, reached);
    canvas.dispatchEvent(new CustomEvent(PALETTE_DROP_EVENT, { detail: { type: 'cache_redis', clientX: 10, clientY: 10 }, bubbles: true }));
    expect(reached).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="rogue-locked-refused"]')!.textContent).toContain('Cache está bloqueada nesta corrida');
    expect(container.querySelector('[data-testid="rogue-locked-refused"]')!.classList.contains('sdq-app-notice--canvas')).toBe(true);
    const css = document.getElementById('sdq-rogue-hud-styles')?.textContent ?? '';
    expect(css).toMatch(/\.sdq-app-notice--canvas \{\s*top: calc\(var\(--cv-top\) \+ var\(--cv-hud, 0px\) \+ max\(var\(--cv-incident, 44px\), var\(--rogue-wave-h, 0px\)\) \+ 12px\)/);
    canvas.dispatchEvent(new CustomEvent(PALETTE_DROP_EVENT, { detail: { type: 'app_server', clientX: 10, clientY: 10 }, bubbles: true }));
    expect(reached).toHaveBeenCalledTimes(1);
  });

  it('the Grimório shows the run locks', () => {
    const storage = memoryStorage();
    nav = mountPhaseNavigation(container, { mode: 'rogue', problemId: '__sandbox__', storage, rogue: createRogueController({ start: { kind: 'free', seed: 12 }, mode: 'rogue', storage }) });
    expect(container.querySelector('.sdq-palette__browse [data-component-type="cache_redis"]')!.getAttribute('aria-disabled')).toBe('true');
    expect(container.querySelector('.sdq-palette__browse [data-component-type="sql_db"]')!.hasAttribute('aria-disabled')).toBe(false);
  });
});

describe('Ultimato HUD, tab and waves (T18)', () => {
  let container: HTMLDivElement;
  let nav: PhaseNavigation | null = null;
  let pending: (() => void) | null = null;
  const timer = { setTimeout: (fn: () => void) => ((pending = fn), 1), clearTimeout: () => void (pending = null) };
  /** The wave clock never runs by itself here: the test moves it with chrome.advance (1 s real = the whole wave). */
  const still = { setTimeout: () => 0, clearTimeout: () => undefined };
  const live = { reducedMotion: () => true, timer: still, realMs: 1000, lingerMs: 0 };
  let chrome: RogueChrome | null = null;
  const q = <T extends Element = HTMLElement>(sel: string): T | null => document.querySelector<T>(sel);
  const mountRun = (seed: number): RogueController => {
    const storage = memoryStorage();
    const c = createRogueController({ start: { kind: 'free', seed }, mode: 'rogue', storage });
    nav = mountPhaseNavigation(container, { mode: 'rogue', problemId: '__sandbox__', storage, rogue: c, rogueTimer: timer, rogueWave: live, onRogueChrome: (ch) => (chrome = ch) });
    return c;
  };
  /** "Iniciar onda", then the wave runs to its last second. */
  const wholeWave = (): void => {
    q<HTMLButtonElement>('[data-testid="rogue-start-wave"]')!.click();
    chrome!.advance(1100);
  };
  beforeEach(() => {
    setLocale('pt-BR');
    resetSessionStore();
    initGameState();
    pending = null;
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    nav?.destroy();
    nav = null;
    container.remove();
    document.querySelectorAll('[data-testid^="rogue-"]').forEach((el) => el.remove());
  });

  it('HUD shows round, Integridade as a meter, Espólio, next load and cost against the ceiling', () => {
    mountRun(21);
    const integrity = q('[data-testid="rogue-hud-integrity"]')!;
    expect(integrity.getAttribute('role')).toBe('meter');
    expect(integrity.getAttribute('aria-valuenow')).toBe('100');
    expect(integrity.getAttribute('aria-valuemax')).toBe('100');
    expect(q('[data-testid="rogue-hud-round"]')!.textContent).toContain('1/10');
    expect(q('[data-testid="rogue-hud-spoils"]')!.textContent).toContain('Espólio');
    expect(q('[data-testid="rogue-hud-wave"]')!.textContent).toBe('1.000 RPS · 80% leitura');
    expect(q('[data-testid="rogue-wave-load"]')!.textContent).toContain('Carga da onda 1 (fixa)');
    const purse = q('[data-testid="budget-purse"]')!;
    expect(purse.getAttribute('role')).toBe('meter');
    expect(purse.hidden).toBe(false);
    expect(Number(purse.getAttribute('aria-valuemax'))).toBeGreaterThan(0);
    expect(q('[data-testid="rogue-strip"]')!.textContent).toContain('Maldições:');
  });

  it('"Iniciar onda" is the main action; Submeter and Mentor are not there', () => {
    mountRun(22);
    const start = q<HTMLButtonElement>('[data-testid="rogue-start-wave"]')!;
    expect(start.textContent).toBe('Iniciar onda');
    expect(start.closest('[data-testid="session-header-trailing"]')).not.toBeNull();
    expect(q('[data-testid="submit-button"]')).toBeNull();
    expect(q('[data-testid="canvas-tab-mentor"]')).toBeNull();
    expect(q('[data-testid="canvas-tab-rogue"]')).not.toBeNull();
  });

  it('the Ultimato tab says "sem mudanças, esta onda: …" and refreshes after the debounce', () => {
    mountRun(23);
    const forecast = q('[data-testid="rogue-forecast"]')!;
    expect(forecast.textContent).toBe('Sem mudanças, esta onda: Limpa.');
    const g = getGraph();
    setGraph({ ...g, nodes: g.nodes.map((n) => (n.id === 'app' ? { ...n, replicas: 3 } : n)) });
    expect(forecast.textContent).toBe('Recalculando a previsão');
    pending!();
    expect(forecast.textContent).toMatch(/^Sem mudanças, esta onda: (Limpa\.|Ferida, −\d+ de Integridade\.)$/);
  });

  it('a whole cycle: two waves, the Crossroads placeholder, a choice, and the curse shows in the HUD', () => {
    const c = mountRun(24);
    wholeWave();
    expect(window.__GAME_STATE__.rogue).toMatchObject({ round: 2, status: 'building', lastWave: { round: 1 } });
    expect(q('[data-testid="rogue-last-wave"]')!.textContent).toContain('Onda 1');
    expect(q('[data-testid="rogue-wave-result"]')).toBeNull();
    expect(getGraph().simulation?.rps).toBe(1450);
    wholeWave();
    expect(c.status()).toBe('crossroads');
    const screen = q('[data-testid="rogue-crossroads"]')!;
    expect(screen.getAttribute('role')).toBe('dialog');
    expect(screen.getAttribute('aria-modal')).toBe('true');
    expect(screen.querySelectorAll('[role="radiogroup"] [role="radio"]')).toHaveLength(3);
    expect(q<HTMLButtonElement>('[data-testid="rogue-start-wave"]')!.disabled).toBe(true);
    const choose = q<HTMLButtonElement>('[data-testid="rogue-crossroads-choose"]')!;
    expect(choose.disabled).toBe(true);
    expect(q('[data-testid="rogue-crossroads-cashout"]')!.textContent).toContain('Sacar e encerrar');
    q('[data-testid="rogue-card-0"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(q('[data-testid="rogue-card-1"]')!.getAttribute('aria-checked')).toBe('true');
    choose.click();
    expect(q('[data-testid="rogue-crossroads"]')).toBeNull();
    const curse = c.state().curses[0]!.curseId;
    expect(window.__GAME_STATE__.rogue).toMatchObject({ round: 3, status: 'building', curses: [{ id: curse }] });
    expect(q(`[data-testid="rogue-chip-${curse}"]`)).not.toBeNull();
  });

  it('cashing out ends the run on the end screen: "Jogar de novo" replays the same seed, the back button goes to the board', async () => {
    const storage = memoryStorage();
    const c = createRogueController({ start: { kind: 'free', seed: 25 }, mode: 'rogue', storage });
    const restart = vi.fn();
    const exit = vi.fn();
    const api = { submit: vi.fn(async () => ({ status: 'network' as const })), board: vi.fn(async () => ({ ok: false as const, status: 'network' as const })) };
    nav = mountPhaseNavigation(container, {
      mode: 'rogue',
      problemId: '__sandbox__',
      storage,
      rogue: c,
      rogueTimer: timer,
      rogueWave: live,
      onRogueChrome: (ch) => (chrome = ch),
      onRogueRestart: restart,
      onExitToLibrary: exit,
      rogueScreens: { end: rogueEndScreen({ api, recordProgress: () => null, track: vi.fn() }, () => 'ana') },
    });
    wholeWave();
    wholeWave();
    q<HTMLButtonElement>('[data-testid="rogue-crossroads-cashout"]')!.click();
    expect(c.state()).toMatchObject({ status: 'ended', result: 'cashout' });
    expect(q('[data-testid="rogue-end"]')).not.toBeNull();
    expect(q('[data-testid="rogue-end-score-value"]')!.textContent).toBe(c.state().finalScore!.toLocaleString('pt-BR'));
    expect(api.submit).toHaveBeenCalledTimes(1);
    q<HTMLButtonElement>('[data-testid="rogue-end-again"]')!.click();
    expect(restart).toHaveBeenCalledWith({ kind: 'free', seed: 25 });
    q<HTMLButtonElement>('[data-testid="rogue-end-back"]')!.click();
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('live wave (AD-110): one button starts it, then toggles Acelerar ↔ Velocidade normal; the speed only changes how fast it runs', () => {
    const c = mountRun(24);
    const start = q<HTMLButtonElement>('[data-testid="rogue-start-wave"]')!;
    start.click();
    expect(c.status()).toBe('wave');
    expect(start.disabled).toBe(false);
    expect(start.textContent).toBe('Acelerar');
    expect(q<HTMLButtonElement>('[data-testid="rogue-wave-pause"]')!.hidden).toBe(false);
    chrome!.advance(250);
    expect(window.__GAME_STATE__.rogue!.live).toMatchObject({ speed: 'normal', paused: false });
    expect(window.__GAME_STATE__.rogue!.live!.clock).toBeCloseTo(15, 0);
    start.click();
    expect(start.textContent).toBe('Velocidade normal');
    chrome!.advance(50);
    expect(window.__GAME_STATE__.rogue!.live!.clock).toBeCloseTo(33, 0);
    start.click();
    expect(start.textContent).toBe('Acelerar');
    q<HTMLButtonElement>('[data-testid="rogue-wave-pause"]')!.click();
    chrome!.advance(500);
    expect(window.__GAME_STATE__.rogue!.live).toMatchObject({ paused: true });
    expect(window.__GAME_STATE__.rogue!.live!.clock).toBeCloseTo(33, 0);
    expect(q('[data-testid="rogue-wave-clock"]')!.textContent).toContain('pausada');
    q<HTMLButtonElement>('[data-testid="rogue-wave-pause"]')!.click();
    chrome!.advance(1000);
    expect(c.status()).not.toBe('wave');
    expect(start.textContent).toBe('Iniciar onda');
    expect(q('[data-testid="rogue-wave-pause"]')!.hidden).toBe(true);
    expect(c.speed()).toBe('normal');
  });

  it('the speed choice stays for the next wave of the run, and V is the shortcut', () => {
    const c = mountRun(27);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }));
    expect(c.status()).toBe('wave');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }));
    expect(c.speed()).toBe('fast');
    chrome!.advance(200);
    expect(c.status()).not.toBe('wave');
    q<HTMLButtonElement>('[data-testid="rogue-start-wave"]')!.click();
    expect(q('[data-testid="rogue-start-wave"]')!.textContent).toBe('Velocidade normal');
  });

  it('fixing the bottleneck in the middle of the wave: the fix enters at that second, the damage stops growing and the status says it held', () => {
    const c = mountRun(28);
    const wounding = { ...c.state(), round: 4 };
    void wounding;
    const g = getGraph();
    setGraph({ ...g, nodes: g.nodes.map((n) => (n.id === 'app' ? { ...n, replicas: 1 } : n)) });
    pending?.();
    q<HTMLButtonElement>('[data-testid="rogue-start-wave"]')!.click();
    chrome!.advance(300);
    const before = window.__GAME_STATE__.rogue!.live!.damageSoFar;
    const now = getGraph();
    setGraph({ ...now, nodes: now.nodes.map((n) => (n.id === 'app' ? { ...n, replicas: 4 } : n)) });
    chrome!.flush();
    expect(c.log().commands.filter((cmd) => cmd.kind === 'edit')).toEqual([expect.objectContaining({ kind: 'edit', at: 18 })]);
    expect(window.__GAME_STATE__.rogue!.live!.resolved).toBe('Gargalo resolvido: App Server aguentou.');
    const after = window.__GAME_STATE__.rogue!.live!.damageSoFar;
    expect(after).toBeGreaterThanOrEqual(before);
    chrome!.advance(800);
    expect(c.lastRound()!.wave.segments.some((s) => s.rev === 1)).toBe(true);
    expect(c.lastRound()!.damage).toBeLessThanOrEqual(after);
  });

  it('a refused wave tells why (locked type in the drawing)', () => {
    mountRun(26);
    const g = getGraph();
    setGraph({ ...g, nodes: [...g.nodes, { id: 'x', type: 'cache_redis', label: 'Cache', position: { x: 0, y: 300 } }] });
    q<HTMLButtonElement>('[data-testid="rogue-start-wave"]')!.click();
    expect(q('[data-testid="rogue-wave-rejected"]')!.textContent).toContain('componente bloqueado (cache_redis)');
    expect(window.__GAME_STATE__.rogue!.round).toBe(1);
  });
});

describe('Ultimato session: right panel fits one row on desktop', () => {
  let container: HTMLDivElement;
  let nav: PhaseNavigation | null = null;
  beforeEach(() => {
    setLocale('pt-BR');
    resetSessionStore();
    initGameState();
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    nav?.destroy();
    nav = null;
    (window as { __BLUEPRINT__?: { destroy(): void } }).__BLUEPRINT__?.destroy();
    delete (window as { __BLUEPRINT__?: unknown }).__BLUEPRINT__;
    container.remove();
  });

  it('Inspetor only joins Ultimato · Códex · Achados · Métricas while a node is selected, then the row tightens', () => {
    const host = document.createElement('div');
    container.append(host);
    const blueprint = mountBlueprintCanvas(host);
    (window as { __BLUEPRINT__?: unknown }).__BLUEPRINT__ = blueprint;
    const select = (id: string | null): void => blueprint.selectNode!(id);
    const storage = memoryStorage();
    nav = mountPhaseNavigation(container, { mode: 'rogue', problemId: '__sandbox__', storage, rogue: createRogueController({ start: { kind: 'free', seed: 5 }, mode: 'rogue', storage }) });
    const row = container.querySelector<HTMLElement>('[data-testid="canvas-tabs-main"]')!;
    const visible = (): string[] => [...row.querySelectorAll<HTMLElement>('[role="tab"]')].filter((b) => !b.hidden).map((b) => b.dataset.tab!);
    const current = (): string | undefined => row.querySelector<HTMLElement>('[aria-selected="true"]')?.dataset.tab;
    expect(visible()).not.toContain('inspector');
    expect(visible()).toEqual(expect.arrayContaining(['rogue', 'codex', 'findings', 'metrics']));
    expect(row.dataset.dense).toBe('false');
    select('app');
    expect(visible()).toContain('inspector');
    expect(current()).toBe('inspector');
    expect(row.dataset.dense).toBe('true');
    select(null);
    expect(visible()).not.toContain('inspector');
    expect(current()).toBe('rogue');
    expect(row.dataset.dense).toBe('false');
  });

  it('AD-139: no Ultimato a prévia ao vivo ignora o Circuit breaker do gateway e o campo aparece desabilitado; no Laboratório não', () => {
    const host = document.createElement('div');
    container.append(host);
    const blueprint = mountBlueprintCanvas(host);
    (window as { __BLUEPRINT__?: unknown }).__BLUEPRINT__ = blueprint;
    const gateway = (circuitBreaker: boolean): ArchitectureGraph => ({
      nodes: [
        { id: 'client', type: 'client_web', label: 'Cliente', position: { x: 0, y: 0 } },
        { id: 'gw', type: 'api_gateway', label: 'API Gateway', position: { x: 200, y: 0 }, config: { kind: 'api_gateway', authRequired: false, timeoutMs: 3000, retryMax: 3, retryBudgetPct: 300, circuitBreaker } },
        { id: 'app', type: 'app_server', label: 'App Server', position: { x: 400, y: 0 } },
      ],
      edges: [
        { id: 'e1', from: 'client', to: 'gw', direction: 'forward' },
        { id: 'e2', from: 'gw', to: 'app', direction: 'forward' },
      ],
      simulation: { running: true, speed: 1, traffic: 2, readRatio: 90 },
    });
    const preview = (circuitBreaker: boolean): unknown => {
      blueprint.setGraph(gateway(circuitBreaker));
      blueprint.refreshPressures();
      const gs = window.__GAME_STATE__ as { pressures?: Record<string, string>; pressureReasons?: Record<string, string> };
      return { pressures: { ...gs.pressures }, reasons: { ...gs.pressureReasons } };
    };
    const breakerBox = (): HTMLInputElement | null => {
      blueprint.openNodeConfig!('gw');
      return document.querySelector<HTMLInputElement>('[data-testid="config-api-circuit-breaker"]');
    };
    const storage = memoryStorage();
    nav = mountPhaseNavigation(container, { mode: 'rogue', problemId: '__sandbox__', storage, rogue: createRogueController({ start: { kind: 'free', seed: 5 }, mode: 'rogue', storage }) });
    expect(preview(true)).toEqual(preview(false));
    expect(breakerBox()?.disabled).toBe(true);
    expect(document.querySelector('[data-testid="config-api-circuit-breaker-hint"]')?.textContent).toMatch(/relíquia Disjuntor/);
    nav.destroy();
    nav = mountPhaseNavigation(container, { mode: 'sandbox', problemId: '__sandbox__', storage });
    expect(preview(true)).not.toEqual(preview(false));
    expect(breakerBox()?.disabled).toBe(false);
  });

  it('AD-142: no Ultimato a Idempotência não age na prévia, o campo aparece desabilitado e o achado de escrita repetida não aparece; no Laboratório sim', () => {
    const host = document.createElement('div');
    container.append(host);
    const blueprint = mountBlueprintCanvas(host);
    (window as { __BLUEPRINT__?: unknown }).__BLUEPRINT__ = blueprint;
    const charged = (idempotency: boolean): ArchitectureGraph => ({
      nodes: [
        { id: 'client', type: 'client_web', label: 'Cliente', position: { x: 0, y: 0 } },
        { id: 'app', type: 'app_server', label: 'App Server', replicas: 2, position: { x: 200, y: 0 } },
        { id: 'q', type: 'kafka', label: 'Kafka', position: { x: 400, y: 0 } },
        { id: 'pay', type: 'worker', label: 'Worker', replicas: 2, position: { x: 600, y: 0 }, config: { kind: 'worker', concurrency: 16, dlq: true, idempotency } },
        { id: 'ledger', type: 'sql_db', label: 'Livro', position: { x: 800, y: 0 } },
      ],
      edges: [
        { id: 'e1', from: 'client', to: 'app', direction: 'forward' },
        { id: 'e2', from: 'app', to: 'q', direction: 'forward' },
        { id: 'e3', from: 'q', to: 'pay', direction: 'forward' },
        { id: 'e4', from: 'pay', to: 'ledger', direction: 'forward' },
      ],
      simulation: { running: true, speed: 1, traffic: 2, readRatio: 0 },
    });
    const preview = (idempotency: boolean): unknown => {
      blueprint.setGraph(charged(idempotency));
      blueprint.refreshPressures();
      const gs = window.__GAME_STATE__ as { pressures?: Record<string, string>; latencyMs?: Record<string, number>; edgeRps?: Record<string, number> };
      return { pressures: { ...gs.pressures }, latencyMs: { ...gs.latencyMs }, edgeRps: { ...gs.edgeRps } };
    };
    const box = (): HTMLInputElement | null => {
      blueprint.openNodeConfig!('pay');
      return document.querySelector<HTMLInputElement>('[data-testid="config-worker-idempotency"]');
    };
    const duplicateFinding = (): Element | null => {
      blueprint.setGraph(charged(false));
      window.dispatchEvent(new Event('sdq:graph-changed'));
      return document.querySelector('[data-testid="finding-DUPLICATE_WRITES"]');
    };
    const storage = memoryStorage();
    nav = mountPhaseNavigation(container, { mode: 'rogue', problemId: '__sandbox__', storage, rogue: createRogueController({ start: { kind: 'free', seed: 5 }, mode: 'rogue', storage }) });
    expect(preview(true)).toEqual(preview(false));
    expect(box()?.disabled).toBe(true);
    expect(document.querySelector('[data-testid="config-worker-idempotency-hint"]')?.textContent).toMatch(/Ultimato/);
    expect(duplicateFinding()).toBeNull();
    nav.destroy();
    nav = mountPhaseNavigation(container, { mode: 'sandbox', problemId: '__sandbox__', storage });
    expect(preview(true)).not.toEqual(preview(false));
    expect(box()?.disabled).toBe(false);
    expect(duplicateFinding()).not.toBeNull();
  });
});
