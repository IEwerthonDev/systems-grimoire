import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n/locale';
import { mountSessionHeader } from './session-header';
import { mountSimControls } from './sim-controls';
import { DEFAULT_SIMULATION } from '@sdq/shared';
import { capacityText, mountCanvasLayout, CANVAS_LAYOUT_CLASS, CANVAS_LEFT_OPEN_CLASS, CANVAS_PANEL_CLOSED_CLASS, type CanvasTabId } from './canvas-layout';

function setup(ids: readonly CanvasTabId[] = ['findings', 'metrics', 'mentor', 'workload', 'chaos']) {
  const shell = document.createElement('div');
  document.body.append(shell);
  const header = mountSessionHeader(shell, 'Encurtador de URL');
  const opened: string[] = [];
  const mk = (id: string) => {
    const root = document.createElement('div');
    root.textContent = id;
    return root;
  };
  const tabs = ids.map((id) => ({
    id,
    labelKey: `panel.${id}`,
    root: mk(id),
    open: () => opened.push(id),
    close: vi.fn(),
  }));
  const sim = document.createElement('div');
  sim.className = 'sdq-sim-controls';
  const layout = mountCanvasLayout(shell, {
    header,
    tabs,
    simControls: sim,
    menuItems: [{ element: document.createElement('button') }],
    onOpenPalette: vi.fn(),
    isPhone: () => false,
  });
  return { shell, header, layout, tabs, opened, sim };
}

describe('canvas layout v2 (DESIGN §B.4)', () => {
  beforeEach(() => setLocale('pt-BR'));
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.className = '';
  });

  it('right column has one labelled tab per panel: Achados, Métricas, Mentor, Carga, Desastre', () => {
    const { shell, layout } = setup();
    layout.setActive(true);
    const tabs = [...shell.querySelectorAll('[role="tab"]')].map((el) => el.textContent?.trim());
    expect(tabs).toEqual(['Achados', 'Métricas', 'Mentor', 'Carga', 'Desastre']);
    expect(document.documentElement.classList.contains(CANVAS_LAYOUT_CLASS)).toBe(true);
  });

  it('one row of tabs: Inspetor · Achados · Métricas · Mentor; during an incident Incidente joins that same row, first', () => {
    const { shell, layout } = setup(['incident', 'inspector', 'findings', 'metrics', 'mentor', 'workload', 'chaos']);
    layout.setActive(true);
    const rows = shell.querySelectorAll<HTMLElement>('.sdq-cv-panel__tabrow');
    const main = shell.querySelector<HTMLElement>('[data-testid="canvas-tabs-main"]')!;
    const labels = () => [...main.querySelectorAll('[role="tab"]:not([hidden])')].map((el) => el.textContent?.trim());
    expect(rows).toHaveLength(1);
    layout.setTabHidden('workload', true);
    layout.setTabHidden('chaos', true);
    layout.setTabHidden('incident', true);
    expect(labels()).toEqual(['Inspetor', 'Achados', 'Métricas', 'Mentor']);
    expect(main.dataset.incident).toBe('false');
    layout.setTabHidden('incident', false);
    expect(labels()).toEqual(['Incidente', 'Inspetor', 'Achados', 'Métricas', 'Mentor']);
    expect(main.dataset.incident).toBe('true');
    expect(shell.querySelector('[data-testid="canvas-tabs-context"]')).toBeNull();
    const css = document.getElementById('sdq-canvas-layout-styles')?.textContent ?? '';
    expect(css).toMatch(/\.sdq-cv-tab\[data-tab="chaos"\] \{ order: -1; \}/);
    expect(css).toMatch(/\.sdq-cv-tab\[data-tab="incident"\] \{ order: -2; \}/);
    expect(css).toMatch(/\.sdq-cv-panel__tabrow\[data-incident="true"\] \.sdq-cv-tab, \.sdq-cv-panel__tabrow\[data-dense="true"\] \.sdq-cv-tab \{[^}]*padding: 0 4px/);
    expect(main.dataset.dense).toBe('true');
    layout.setTabHidden('incident', true);
    expect(main.dataset.dense).toBe('false');
    const tabsRule = css.match(/\.sdq-cv-panel__tabs \{[^}]*\}/)?.[0] ?? '';
    expect(tabsRule).not.toMatch(/overflow-x/);
  });

  it('selecting a tab shows only that panel and opens it', () => {
    const { shell, layout, opened, tabs } = setup();
    layout.setActive(true);
    (shell.querySelector('[data-testid="canvas-tab-mentor"]') as HTMLButtonElement).click();
    expect(opened.at(-1)).toBe('mentor');
    expect(tabs.find((t) => t.id === 'mentor')!.root.hasAttribute('data-cv-active')).toBe(true);
    expect(tabs.find((t) => t.id === 'findings')!.root.hasAttribute('data-cv-active')).toBe(false);
    expect(shell.querySelector('[data-testid="canvas-tab-mentor"]')?.getAttribute('aria-selected')).toBe('true');
  });

  it('the panel collapses into a labelled rail and reopens from it', () => {
    const { shell, layout } = setup();
    layout.setActive(true);
    (shell.querySelector('[data-testid="canvas-panel-close"]') as HTMLButtonElement).click();
    expect(document.documentElement.classList.contains(CANVAS_PANEL_CLOSED_CLASS)).toBe(true);
    (shell.querySelector('[data-testid="canvas-rail-chaos"]') as HTMLButtonElement).click();
    expect(document.documentElement.classList.contains(CANVAS_PANEL_CLOSED_CLASS)).toBe(false);
    expect(layout.getSelectedTab()).toBe('chaos');
  });

  it('desktop: the simulation lives in the HUD on top of the canvas, with a live capacity line', () => {
    const { shell, layout, sim } = setup();
    layout.setActive(true);
    const hud = shell.querySelector('[data-testid="canvas-hud"]')!;
    expect(hud.contains(sim)).toBe(true);
    layout.setCapacity({ maxRps: 6000, currentRps: 8000, bottleneck: 'App Server' });
    const readout = shell.querySelector('[data-testid="canvas-capacity"]')!;
    expect(hud.contains(readout)).toBe(true);
    expect(readout.getAttribute('aria-live')).toBe('polite');
    expect(readout.textContent).toBe('Acima da capacidade. Aguenta até 6.000 RPS; gargalo: App Server.');
    layout.setCapacity({ maxRps: 6000, currentRps: 8000, bottleneck: 'App Server', running: true });
    expect(readout.textContent).toBe('Acima da capacidade. Aguenta até 6.000 RPS.');
  });

  it('phone: the simulation stays in the dock at the thumb', () => {
    const shell = document.createElement('div');
    document.body.append(shell);
    const header = mountSessionHeader(shell, 'x');
    const sim = document.createElement('div');
    const layout = mountCanvasLayout(shell, {
      header,
      tabs: [],
      simControls: sim,
      menuItems: [],
      onOpenPalette: vi.fn(),
      isPhone: () => true,
    });
    layout.setActive(true);
    expect(shell.querySelector('[data-testid="sim-dock"]')!.contains(sim)).toBe(true);
    expect(shell.querySelector('[data-testid="sim-dock"]')!.contains(shell.querySelector('[data-testid="canvas-capacity"]'))).toBe(true);
  });

  it('status line says whether the mission load holds and how much headroom is left', () => {
    const { shell, layout } = setup();
    layout.setActive(true);
    layout.setCapacity({ maxRps: 4160, currentRps: 1000, bottleneck: 'App Server', missionRps: 1000 });
    const mission = shell.querySelector<HTMLElement>('[data-testid="canvas-capacity-mission"]')!;
    expect(mission.textContent).toBe(' · na carga da missão (1.000 RPS) sobra 4,1×');
    layout.setCapacity({ maxRps: 800, currentRps: 500, bottleneck: 'App Server', missionRps: 1000 });
    expect(mission.textContent).toBe(' · não aguenta a carga da missão (1.000 RPS)');
    expect(mission.dataset.short).toBe('true');
    layout.setCapacity({ maxRps: null, currentRps: 0, bottleneck: null, missionRps: 1000 });
    expect(mission.textContent).toBe('');
  });

  it('header shows the engine cost/month in the status slot and the findings count as a badge', () => {
    const { shell, header, layout } = setup();
    layout.setCost(1240);
    expect(header.statusSlot.querySelector('[data-testid="canvas-cost"]')?.textContent).toContain('1.240');
    layout.setBadge('findings', 3);
    expect(shell.querySelector('[data-testid="canvas-tab-findings"] .sdq-cv-badge')?.textContent).toBe('3');
  });
  it('portrait strip (CANVAS-V2 §5): Simular and the traffic slider on top at 44px, undo/redo and Enquadrar with the capacity under them; read/write lives in Painéis', () => {
    setup();
    const css = document.getElementById('sdq-canvas-layout-styles')?.textContent ?? '';
    const touch = css.indexOf('@media (max-width: 900px), (orientation: landscape)');
    const portrait = css.indexOf('@media (max-width: 900px) and (min-height: 501px)');
    const landscape = css.indexOf('@media (orientation: landscape) and (max-height: 500px)');
    expect(touch).toBeGreaterThan(-1);
    expect(portrait).toBeGreaterThan(touch);
    expect(landscape).toBeGreaterThan(portrait);
    expect(css.slice(touch, portrait)).toMatch(/\.sdq-cv-hud, \.sdq-cv-hand, \.sdq-cv-lrail, \.sdq-cv-modes, \.sdq-cv-center \{ display: none !important; \}/);
    const portraitCss = css.slice(portrait, landscape);
    expect(portraitCss).toMatch(/grid-template-areas: 'sim sim sim' 'cap hist fit'/);
    expect(portraitCss).toMatch(/\.sdq-cv-dock \.sdq-sim-controls__field--rw \{ display: none; \}/);
    expect(portraitCss).toMatch(/\.sdq-cv-dock \.sdq-sim-controls input\[type="range"\] \{[^}]*min-height:\s*var\(--g-touch\)/);
    expect(portraitCss).toMatch(/\.sdq-cv-dock \.sdq-blueprint-history button \{[^}]*width: var\(--g-touch\)/);
  });

  it('read/write value reads "80% leitura" (not "80/20") in the dock, PT and EN', () => {
    const { shell } = setup();
    const host = shell.querySelector<HTMLElement>('[data-testid="sim-dock"]')!;
    let settings = { ...DEFAULT_SIMULATION, readRatio: 80 };
    mountSimControls(host, { getSettings: () => settings, onChange: (p) => (settings = { ...settings, ...p }) });
    const rw = host.querySelector<HTMLInputElement>('[data-testid="sim-read-ratio"]')!;
    const value = () => rw.parentElement!.querySelector('label span:last-child')!.textContent;
    expect(value()).toBe('80% leitura');
    expect(rw.getAttribute('aria-valuetext')).toBe('80% leitura');
    setLocale('en');
    rw.value = '70';
    rw.dispatchEvent(new Event('input'));
    expect(value()).toBe('70% read');
    const css = document.getElementById('sdq-canvas-layout-styles')?.textContent ?? '';
    // the HUD has no read/write slider: the split lives only in the Carga popover (CANVAS-V2 §1.3)
    expect(css).toMatch(/\.sdq-cv-hud \.sdq-sim-controls__field--rw \{ display: none; \}/);
  });
});

describe('canvas v2 structure (CANVAS-V2 §0–2)', () => {
  beforeEach(() => setLocale('pt-BR'));
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.className = '';
    delete document.documentElement.dataset.cvMode;
  });

  function setupV2() {
    const shell = document.createElement('div');
    document.body.append(shell);
    const header = mountSessionHeader(shell, 'Portão da Cidadela');
    const state: Record<string, boolean> = { mission: false, grimoire: true, versions: false };
    const leftPanels = (['mission', 'grimoire', 'versions'] as const).map((id) => ({
      id,
      labelKey: id === 'mission' ? 'canvas.rail.mission' : id === 'grimoire' ? 'palette.title' : 'versions.button',
      icon: (id === 'grimoire' ? 'grimoire' : id === 'mission' ? 'scroll' : 'versions') as 'grimoire',
      open: () => (state[id] = true),
      close: () => (state[id] = false),
      isOpen: () => state[id]!,
    }));
    const history = document.createElement('div');
    history.setAttribute('data-testid', 'canvas-history');
    const undo = document.createElement('button');
    undo.setAttribute('data-testid', 'canvas-undo');
    undo.textContent = 'Desfazer';
    history.append(undo);
    const zoom = document.createElement('div');
    zoom.className = 'sdq-blueprint-zoom';
    const zoomIn = document.createElement('button');
    zoomIn.setAttribute('data-testid', 'canvas-zoom-in');
    zoom.append(zoomIn);
    const onMode = vi.fn();
    const onToggleMap = vi.fn();
    const onToggleLock = vi.fn();
    const onOpenShortcuts = vi.fn();
    const onHome = vi.fn();
    const layout = mountCanvasLayout(shell, {
      header,
      tabs: [{ id: 'findings', labelKey: 'panel.findings', root: document.createElement('div') }],
      simControls: document.createElement('div'),
      historyBar: history,
      zoomBar: zoom,
      menuItems: [],
      leftPanels,
      onMode,
      onToggleMap,
      onToggleLock,
      onOpenShortcuts,
      onHome,
      onOpenPalette: vi.fn(),
      isPhone: () => false,
    });
    layout.setActive(true);
    return { shell, header, layout, state, onMode, onToggleMap, onToggleLock, onOpenShortcuts, onHome };
  }

  it('mode tabs Desenho · Desastre · Diagrama sit in the session bar, with their keys', () => {
    const { shell, header, layout, onMode } = setupV2();
    const modes = shell.querySelector<HTMLElement>('[data-testid="canvas-modes"]')!;
    expect(modes.parentElement!.parentElement).toBe(header.root);
    const labels = [...modes.querySelectorAll('button')].map((b) => b.textContent);
    expect(labels).toEqual(['Desenho1', 'Desastre2', 'Diagrama3']);
    expect(modes.querySelector('[data-testid="canvas-mode-design"]')!.getAttribute('aria-pressed')).toBe('true');
    (modes.querySelector('[data-testid="canvas-mode-disaster"]') as HTMLButtonElement).click();
    expect(onMode).toHaveBeenCalledWith('disaster');
    layout.setMode('disaster');
    expect(document.documentElement.dataset.cvMode).toBe('disaster');
    expect(modes.querySelector('[data-testid="canvas-mode-disaster"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(shell.querySelector('[data-testid="canvas-hand-hint"]')!.textContent).toBe('Clique num cartão pra mirar a falha nele');
  });

  it('left rail: one panel open at a time; clicking the open one folds the column; Ctrl+B brings back the last', () => {
    const { shell, layout, state } = setupV2();
    const html = document.documentElement;
    expect(html.classList.contains(CANVAS_LEFT_OPEN_CLASS)).toBe(true);
    expect(shell.querySelector('[data-testid="canvas-left-grimoire"]')!.getAttribute('aria-pressed')).toBe('true');
    (shell.querySelector('[data-testid="canvas-left-mission"]') as HTMLButtonElement).click();
    expect(state).toEqual({ mission: true, grimoire: false, versions: false });
    expect(layout.getLeftPanel()).toBe('mission');
    (shell.querySelector('[data-testid="canvas-left-mission"]') as HTMLButtonElement).click();
    expect(layout.getLeftPanel()).toBeNull();
    expect(html.classList.contains(CANVAS_LEFT_OPEN_CLASS)).toBe(false);
    layout.toggleLeft();
    expect(layout.getLeftPanel()).toBe('mission');
    layout.setRailBadge('versions', 3);
    expect(shell.querySelector('[data-testid="canvas-left-versions"] .sdq-cv-badge')!.textContent).toBe('3');
  });

  it('hand strip: undo/redo, hint, Mapa, zoom and lock, all under the canvas', () => {
    const { shell, layout, onToggleMap, onToggleLock, onOpenShortcuts } = setupV2();
    const hand = shell.querySelector<HTMLElement>('[data-testid="canvas-hand"]')!;
    const order = [...hand.children].map((el) => el.getAttribute('data-testid') ?? el.className);
    expect(order).toEqual(['canvas-history', 'canvas-hand-hint', 'canvas-map', 'sdq-cv-hand__sep', 'sdq-blueprint-zoom', 'canvas-lock']);
    expect(hand.querySelector('[data-testid="canvas-undo"]')!.getAttribute('aria-label')).toBe('Desfazer');
    expect(hand.querySelector('[data-testid="canvas-zoom-value"]')).toBeTruthy();
    expect(shell.querySelector('[data-testid="canvas-hand-hint"]')!.textContent).toBe(
      'Rolar aproxima no cursor · Espaço + arrastar move · F enquadra',
    );
    (hand.querySelector('[data-testid="canvas-map"]') as HTMLButtonElement).click();
    expect(onToggleMap).toHaveBeenCalled();
    (hand.querySelector('[data-testid="canvas-lock"]') as HTMLButtonElement).click();
    expect(onToggleLock).toHaveBeenCalled();
    layout.setLocked(true);
    expect(hand.querySelector('[data-testid="canvas-lock"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(shell.querySelector('[data-testid="canvas-hand-hint"]')!.textContent).toMatch(/Edição travada/);
    layout.setMapOpen(true);
    expect(hand.querySelector('[data-testid="canvas-map"]')!.getAttribute('aria-pressed')).toBe('true');
    (shell.querySelector('[data-testid="canvas-shortcuts-open"]') as HTMLButtonElement).click();
    expect(onOpenShortcuts).toHaveBeenCalled();
  });

  it('desktop widths: right column 352px, 316px in 1101–1279 (where the HUD slider goes), left panel 256 → 220', () => {
    setupV2();
    const css = document.getElementById('sdq-canvas-layout-styles')!.textContent!;
    expect(css).toMatch(/--cv-leftw: 256px;[\s\S]*--cv-right: 352px;/);
    const narrow = css.slice(css.indexOf('@media (min-width: 1101px) and (max-width: 1279px)'));
    expect(narrow).toMatch(/--cv-leftw: 220px; --cv-right: 316px;/);
    expect(narrow).toMatch(/\.sdq-cv-hud \.sdq-sim-controls__field--traffic \{ display: none; \}/);
  });

  it('the Systems Grimoire seal sits left of the mode tabs and goes back to the missions', () => {
    const { shell, onHome } = setupV2();
    const seal = shell.querySelector<HTMLButtonElement>('[data-testid="canvas-brand-home"]')!;
    expect(seal.nextElementSibling?.getAttribute('data-testid')).toBe('canvas-modes');
    expect(seal.getAttribute('aria-label')).toBe('Systems Grimoire — voltar às missões');
    expect(seal.querySelector('img')!.getAttribute('src')).toBe('/brand/selo.svg');
    seal.click();
    expect(onHome).toHaveBeenCalled();
    setLocale('en');
    expect(seal.getAttribute('aria-label')).toBe('Systems Grimoire — back to the missions');
  });

  it('turning the layout off clears the mode and the left-open class', () => {
    const { layout } = setupV2();
    layout.setActive(false);
    expect(document.documentElement.dataset.cvMode).toBeUndefined();
    expect(document.documentElement.classList.contains(CANVAS_LEFT_OPEN_CLASS)).toBe(false);
  });
});

describe('capacityText', () => {
  it('formats PT and EN with the bottleneck name', () => {
    setLocale('pt-BR');
    expect(capacityText({ maxRps: 6000, currentRps: 500, bottleneck: 'Fila' }, 'pt-BR')).toEqual({
      text: 'Aguenta até 6.000 RPS; gargalo: Fila.',
      over: false,
    });
    setLocale('en');
    expect(capacityText({ maxRps: 6000, currentRps: 500, bottleneck: 'Queue' }, 'en').text).toBe(
      'Holds up to 6,000 RPS; bottleneck: Queue.',
    );
    setLocale('pt-BR');
  });

  it('AD-161: com sala de espera, diz quanto aceita e quanto deixa passar (PT e EN)', () => {
    setLocale('pt-BR');
    const self = { maxRps: 49_999, currentRps: 5000, bottleneck: 'Rate Limiter', waitingRoom: { label: 'Rate Limiter', passRps: 2500, isBottleneck: true } };
    expect(capacityText(self, 'pt-BR').text).toBe(
      'A sala de espera (Rate Limiter) aceita até 49.999 RPS, mas só deixa passar 2.500 RPS; o resto espera na fila.',
    );
    const other = { maxRps: 30_000, currentRps: 5000, bottleneck: 'Load Balancer', waitingRoom: { label: 'Fila de login', passRps: 2500, isBottleneck: false } };
    expect(capacityText(other, 'pt-BR').text).toBe(
      'Aceita até 30.000 RPS (gargalo: Load Balancer), mas a sala de espera (Fila de login) só deixa passar 2.500 RPS; o resto espera na fila.',
    );
    setLocale('en');
    expect(capacityText(self, 'en').text).toBe(
      'The waiting room (Rate Limiter) accepts up to 49,999 RPS but only lets 2,500 RPS through; the rest waits in line.',
    );
    expect(capacityText(other, 'en').text).toBe(
      'Accepts up to 30,000 RPS (bottleneck: Load Balancer), but the waiting room (Fila de login) only lets 2,500 RPS through; the rest waits in line.',
    );
    setLocale('pt-BR');
  });

  it('a design saturated at any load reads as over capacity, never "até 0 RPS"', () => {
    setLocale('pt-BR');
    const r = capacityText({ maxRps: 0, currentRps: 500, bottleneck: 'Fila' }, 'pt-BR');
    expect(r.over).toBe(true);
    expect(r.text).not.toContain('0 RPS');
  });
});

describe('touch hands (CANVAS-V2 §5, MOBILE.md §4.1)', () => {
  beforeEach(() => setLocale('pt-BR'));
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.className = '';
    delete document.documentElement.dataset.cvMode;
  });

  function touchSetup() {
    const shell = document.createElement('div');
    document.body.append(shell);
    const header = mountSessionHeader(shell, 'Limitador');
    const open = { mission: false, grimoire: false, versions: false };
    const leftPanels = (['mission', 'grimoire', 'versions'] as const).map((id) => ({
      id,
      labelKey: id === 'mission' ? 'canvas.rail.mission' : id === 'grimoire' ? 'palette.title' : 'versions.button',
      icon: 'scroll' as const,
      open: () => {
        open[id] = true;
      },
      close: () => {
        open[id] = false;
      },
      isOpen: () => open[id],
    }));
    const modes: string[] = [];
    const tabs = (['inspector', 'findings', 'chaos'] as const).map((id) => ({ id, labelKey: `panel.${id}`, root: document.createElement('div') }));
    const submit = document.createElement('div');
    submit.className = 'sdq-submit-bar';
    const layout: ReturnType<typeof mountCanvasLayout> = mountCanvasLayout(shell, {
      header,
      tabs,
      simControls: document.createElement('div'),
      menuItems: [],
      leftPanels,
      modes: ['design', 'disaster', 'diagram'],
      onMode: (m) => {
        modes.push(m);
        layout.setMode(m);
      },
      onOpenPalette: vi.fn(),
      isPhone: () => true,
      submit,
    });
    layout.setActive(true);
    return { shell, layout, open, modes, submit };
  }

  it('portrait tab bar: Componentes · Missão · Painéis · Desastre · Submeter', () => {
    const { shell } = touchSetup();
    const bar = shell.querySelector<HTMLElement>('[data-testid="canvas-tabbar"]')!;
    const labels = [...bar.querySelectorAll(':scope > button')].map((b) => b.textContent?.replace(/\d+$/, '').trim());
    expect(labels).toEqual(['Componentes', 'Missão', 'Painéis', 'Desastre']);
    expect(bar.lastElementChild?.classList.contains('sdq-submit-bar')).toBe(true);
  });

  it('one surface at a time: Missão closes the Painéis sheet and Painéis closes Missão', () => {
    const { shell, layout, open } = touchSetup();
    shell.querySelector<HTMLButtonElement>('[data-testid="tabbar-panels"]')!.click();
    expect(layout.isSheetOpen()).toBe(true);
    shell.querySelector<HTMLButtonElement>('[data-testid="tabbar-mission"]')!.click();
    expect(open.mission).toBe(true);
    expect(layout.isSheetOpen()).toBe(false);
    expect(shell.querySelector('[data-testid="tabbar-mission"]')?.getAttribute('aria-expanded')).toBe('true');
    shell.querySelector<HTMLButtonElement>('[data-testid="tabbar-panels"]')!.click();
    expect(open.mission).toBe(false);
  });

  it('Desastre enters the disaster mode with its sheet open and a second tap goes back to Desenho', () => {
    const { shell, layout, modes } = touchSetup();
    const btn = shell.querySelector<HTMLButtonElement>('[data-testid="tabbar-disaster"]')!;
    btn.click();
    expect(modes).toEqual(['disaster']);
    expect(layout.isSheetOpen()).toBe(true);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    btn.click();
    expect(modes).toEqual(['disaster', 'design']);
    expect(layout.isSheetOpen()).toBe(false);
  });

  it('landscape rail mirrors the bar (Grimório · Missão · Painéis · Desastre) and the right hand holds Submeter', () => {
    const { shell } = touchSetup();
    const land = shell.querySelector<HTMLElement>('[data-testid="canvas-land"]')!;
    const labels = [...land.querySelectorAll('button')].map((b) => b.textContent?.replace(/\d+$/, '').trim());
    expect(labels).toEqual(['Grimório', 'Missão', 'Painéis', 'Desastre']);
    expect(shell.querySelector('[data-testid="canvas-rhand"]')).not.toBeNull();
  });
});
