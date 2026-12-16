import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArchitectureGraph, SimulationSettings } from '@sdq/shared';
import { mountBlueprintCanvas } from '../blueprint/blueprint-canvas';
import { createSession, resetSessionStore } from '../session/session-store';
import { initGameState } from '../test-hook';
import { mountComponentPanel } from './component-panel';
import { mountLoadPopover } from './load-popover';
import { mountCanvasLayout } from './canvas-layout';
import { mountSessionHeader } from './session-header';

describe('Inspetor tab (CANVAS-V2 §1.3)', () => {
  beforeEach(() => {
    resetSessionStore();
    initGameState();
    createSession('url-shortener', 'study');
    document.body.innerHTML = '';
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('follows the canvas selection and edits replicas, config and delete through the canvas', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const canvas = mountBlueprintCanvas(host);
    const graph: ArchitectureGraph = {
      nodes: [{ id: 'app', type: 'app_server', label: 'App Server', replicas: 2, position: { x: 10, y: 10 } }],
      edges: [],
    };
    canvas.setGraph(graph);
    const panel = mountComponentPanel({
      getGraph: () => canvas.getGraph(),
      onReplicas: (id, n) => canvas.setNodeReplicas!(id, n),
      onConfigure: vi.fn(),
      onDelete: (id) => canvas.deleteNode!(id),
    });
    document.body.append(panel.root);
    const seen: Array<string | null> = [];
    canvas.onSelectionChange!((id) => {
      seen.push(id);
      panel.render(id);
    });
    expect(panel.root.querySelector('[data-testid="inspector-empty"]')).toBeTruthy();
    const body = host.querySelector<HTMLElement>('[data-node-id="app"] .sdq-node__head')!;
    const down = new MouseEvent('pointerdown', { bubbles: true, clientX: 20, clientY: 20 }) as MouseEvent & { pointerId: number };
    Object.defineProperty(down, 'pointerId', { value: 1 });
    body.dispatchEvent(down);
    expect(canvas.getSelectedNodeId!()).toBe('app');
    expect(seen.at(-1)).toBe('app');
    const plus = panel.root.querySelector<HTMLButtonElement>('[data-testid="component-replicas-plus"]')!;
    plus.click();
    expect(canvas.getGraph().nodes[0]!.replicas).toBe(3);
    panel.render('app');
    expect(panel.root.querySelector<HTMLInputElement>('[data-testid="component-replicas"]')!.value).toBe('3');
    expect(canvas.undo()).toBe(true);
    expect(canvas.getGraph().nodes[0]!.replicas).toBe(2);
    panel.root.querySelector<HTMLButtonElement>('[data-testid="component-delete"]')!.click();
    expect(canvas.getGraph().nodes).toHaveLength(0);
    expect(seen.at(-1)).toBeNull();
    expect(panel.root.querySelector('[data-testid="inspector-empty"]')).toBeTruthy();
    canvas.destroy();
  });

  it('"O que é isso?" explains every number and bar of the card in PT and EN, and stays open while the horde re-renders', async () => {
    const { setLocale } = await import('../i18n/locale');
    const graph: ArchitectureGraph = { nodes: [{ id: 'app', type: 'app_server', label: 'App Server', replicas: 2, position: { x: 0, y: 0 } }], edges: [] };
    const panel = mountComponentPanel({ getGraph: () => graph, onReplicas: vi.fn(), onConfigure: vi.fn(), onDelete: vi.fn() });
    document.body.append(panel.root);
    panel.render('app');
    const legend = panel.root.querySelector<HTMLDetailsElement>('[data-testid="inspector-legend"]')!;
    expect(legend.open).toBe(false);
    const terms = [...legend.querySelectorAll<HTMLElement>('li')].map((li) => li.dataset.term);
    expect(terms).toEqual(['rune', 'arrow', 'in', 'out', 'success', 'latency', 'load', 'hp', 'bottleneck', 'horde']);
    expect(legend.textContent).toContain('O que é isso?');
    expect(legend.querySelector('[data-term="hp"]')!.textContent).toMatch(/^Vida: /);
    legend.open = true;
    legend.dispatchEvent(new Event('toggle'));
    panel.render('app');
    expect(panel.root.querySelector<HTMLDetailsElement>('[data-testid="inspector-legend"]')!.open).toBe(true);
    setLocale('en');
    panel.render('app');
    const en = panel.root.querySelector<HTMLDetailsElement>('[data-testid="inspector-legend"]')!;
    expect(en.textContent).toContain('What is this?');
    expect(en.querySelector('[data-term="load"]')!.textContent).toMatch(/^Load: .*100%/);
    setLocale('pt-BR');
  });

  it('shows type, role in the drawing, replica math and main settings; Configurar tudo opens the full config in place', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const canvas = mountBlueprintCanvas(host);
    canvas.setGraph({
      nodes: [
        { id: 'rl', type: 'rate_limiter', label: 'Rate Limiter', replicas: 1, position: { x: 0, y: 0 } },
        { id: 'app', type: 'app_server', label: 'App Server', replicas: 2, position: { x: 300, y: 0 } },
      ],
      edges: [{ id: 'e', from: 'rl', to: 'app', direction: 'forward' }],
    });
    const panel = mountComponentPanel({
      getGraph: () => canvas.getGraph(),
      onReplicas: (id, n) => canvas.setNodeReplicas!(id, n),
      onConfigure: vi.fn(),
      onDelete: (id) => canvas.deleteNode!(id),
      onConfigChange: (id, config) => canvas.setNodeConfig!(id, config),
      onNotesChange: (id, notes) => canvas.setNodeNotes!(id, notes),
    });
    document.body.append(panel.root);
    panel.render('app');
    expect(panel.root.querySelector('[data-testid="inspector-role"]')!.textContent).toBe('Recebe de Rate Limiter e não envia para ninguém.');
    expect(panel.root.textContent).toContain('Cada réplica atende 2.000 RPS');
    expect(panel.root.textContent).toContain('RPS por réplica');
    expect(panel.root.textContent).toContain('4 vCPU');
    const section = panel.root.querySelector<HTMLElement>('[data-testid="inspector-config-section"]')!;
    expect(section.hidden).toBe(true);
    panel.root.querySelector<HTMLButtonElement>('[data-testid="component-configure"]')!.click();
    expect(section.hidden).toBe(false);
    const size = section.querySelector<HTMLSelectElement>('[data-testid="config-compute-vcpu"]')!;
    size.value = '16';
    size.dispatchEvent(new Event('change', { bubbles: true }));
    expect(section.querySelector('[data-testid="config-compute-max-rps"]')!.textContent).toBe('8.000 RPS');
    panel.render('app');
    expect(section.hidden).toBe(false);
    expect(section.querySelector('[data-testid="config-compute-vcpu"]')).toBe(size);
    expect(canvas.getGraph().nodes.find((n) => n.id === 'app')!.config).toMatchObject({ kind: 'compute', vcpu: 16, maxRpsPerReplica: 8_000 });
    expect(panel.root.textContent).toContain('Cada réplica atende 8.000 RPS');
    const del = panel.root.querySelector<HTMLButtonElement>('[data-testid="component-delete"]')!;
    expect(del.textContent).toBe('Apagar');
    canvas.destroy();
  });

  it('serverless: the note says the platform scales alone, not a per-replica split; Ultimato v3 keeps the per-replica math', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const canvas = mountBlueprintCanvas(host);
    const nodes: ArchitectureGraph['nodes'] = [{ id: 'fn', type: 'serverless', label: 'Serverless', replicas: 4, position: { x: 0, y: 0 } }];
    canvas.setGraph({ nodes, edges: [] });
    const panel = mountComponentPanel({ getGraph: () => canvas.getGraph(), onReplicas: vi.fn(), onConfigure: vi.fn(), onDelete: vi.fn() });
    document.body.append(panel.root);
    panel.render('fn');
    expect(panel.root.textContent).toContain('A plataforma escala sozinha até');
    expect(panel.root.textContent).not.toContain('Cada réplica atende');
    canvas.setGraph({ nodes, edges: [], simulation: { engineRules: 'v3' } as SimulationSettings });
    panel.render('fn');
    expect(panel.root.textContent).toContain('Cada réplica atende');
    canvas.destroy();
  });

  it('canvas layout hides and shows a tab, falling back from a hidden selected tab', () => {
    const shell = document.createElement('div');
    document.body.append(shell);
    const header = mountSessionHeader(shell, 'Q');
    const a = document.createElement('div');
    const b = document.createElement('div');
    const layout = mountCanvasLayout(shell, {
      header,
      tabs: [
        { id: 'findings', labelKey: 'panel.findings', root: a },
        { id: 'inspector', labelKey: 'panel.inspector', root: b },
      ],
      simControls: document.createElement('div'),
      menuItems: [],
      onOpenPalette: () => undefined,
      isPhone: () => false,
    });
    layout.setActive(true);
    layout.selectTab('inspector');
    layout.setTabHidden('inspector', true);
    expect(shell.querySelector<HTMLElement>('[data-testid="canvas-tab-inspector"]')!.hidden).toBe(true);
    expect(layout.getSelectedTab()).toBe('findings');
    const css = document.getElementById('sdq-canvas-layout-styles')!.textContent!;
    expect(css).toMatch(/min-width: 1101px\) and \(max-width: 1279px\)/);
    layout.destroy();
  });
});

describe('Carga button in the dock (C4)', () => {
  it('free lab: shows the split and opens the one Carga tab', () => {
    document.body.innerHTML = '';
    const sim: SimulationSettings = { running: false, speed: 1, traffic: 1, readRatio: 80 };
    const onMore = vi.fn();
    const host = document.createElement('div');
    document.body.append(host);
    const pop = mountLoadPopover(host, { getSettings: () => sim, onMore });
    expect(host.querySelector('[data-testid="dock-load"]')!.textContent).toContain('80/20');
    host.querySelector<HTMLButtonElement>('[data-testid="dock-load"]')!.click();
    expect(onMore).toHaveBeenCalledOnce();
    expect(host.querySelector('[data-testid="dock-load-reads"]')).toBeNull();
    pop.destroy();
  });

  it('mission: reads "Carga da missão" with the mission RPS', () => {
    document.body.innerHTML = '';
    const host = document.createElement('div');
    document.body.append(host);
    const pop = mountLoadPopover(host, { getSettings: () => ({ running: false, speed: 1, traffic: 1, readRatio: 80 }), missionRps: () => 12_800 });
    const btn = host.querySelector('[data-testid="dock-load"]')!;
    expect(btn.textContent).toMatch(/Carga da missão|Mission load/);
    expect(btn.textContent).toMatch(/12[.,]800 RPS/);
    pop.destroy();
  });

  it('boss phase: the horde bar measures the phase load, not the mission load (AD-117)', () => {
    document.body.innerHTML = '';
    const host = document.createElement('div');
    document.body.append(host);
    let multiplier = 1;
    const pop = mountLoadPopover(host, {
      getSettings: () => ({ running: true, speed: 1, traffic: 1, readRatio: 80 }),
      missionRps: () => 10_000,
      missionHeld: () => 1.2,
      missionMultiplier: () => multiplier,
    });
    const life = host.querySelector<HTMLElement>('[data-testid="horde-life"]')!;
    const btn = host.querySelector('[data-testid="dock-load"]')!;
    expect(life.dataset.state).toBe('ok');
    multiplier = 1.5;
    pop.sync();
    expect(life.dataset.state).toBe('mid');
    expect(life.querySelector('.sdq-load__say')!.textContent).toMatch(/^(segura 80\u00a0%|holds 80%)$/);
    expect(life.querySelector('.sdq-load__pct')!.textContent).toMatch(/^80(\u00a0%|%)$/);
    expect(btn.textContent).toMatch(/15[.,]000 RPS/);
    expect(btn.textContent).toContain('×1');
    multiplier = 1;
    pop.sync();
    expect(life.dataset.state).toBe('ok');
    expect(btn.textContent).toMatch(/10[.,]000 RPS/);
    pop.destroy();
  });
});
