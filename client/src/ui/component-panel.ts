import {
  defaultConfigForType,
  MAX_REPLICAS,
  evaluateSimulation,
  formatUsd,
  getComponentMeta,
  unitMonthlyCostUsd,
  type ArchitectureGraph,
  type ComponentConfig,
  type ComponentNode,
  type SimulationEvaluation,
} from '@sdq/shared';
import { createConfigEditor } from '../blueprint/config-popover';
import { configRows, formatCount, nodeRoleInDrawing, nodeTypeLine } from '../blueprint/node-summary';
import { getLocale, LOCALE_CHANGE_EVENT } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { runeIcon, uiIcon } from '../theme/runes';
import { CATEGORY_RARITY } from '../theme/tokens';
import { componentUse } from './component-search';
import { isRuneId } from '../runes/ids';
import { openRune } from '../runes/open';

export interface InspectorOverview {
  costUsd: number | null;
  /** The capacity line of the HUD, already worded. */
  capacity: string | null;
  findings: number;
  /** v2 mission: the next open goal ("Próximo passo"), or done when every goal and the objective hold. */
  mission?: { next: string | null; done: boolean } | null;
}

export interface ComponentPanelCallbacks {
  getGraph(): ArchitectureGraph;
  /** Only while the simulation runs: feeds the "Agora" block. */
  getLive?(): SimulationEvaluation | null;
  onReplicas(nodeId: string, replicas: number): void;
  /** Fallback when the editor callbacks are missing (tests, older hosts). */
  onConfigure(nodeId: string): void;
  onDelete(nodeId: string): void;
  onConfigChange?(nodeId: string, config: ComponentConfig): void;
  onNotesChange?(nodeId: string, notes: string): void;
  /** Renomear a peça (campo Nome do editor, AD-128). */
  onLabelChange?(nodeId: string, label: string): void;
  /** Ultimato (AD-139, AD-142): o Circuit breaker do gateway e a Idempotência aparecem desabilitados. */
  isUltimatumOptionsInert?(): boolean;
  getOverview?(): InspectorOverview;
  /** "Abrir a missão" under the mission's next step. */
  onOpenMission?(): void;
}

export interface ComponentPanel {
  root: HTMLElement;
  render(nodeId: string | null): void;
  /** Gear on the card / Enter: show the full config of the node. */
  openConfig(nodeId: string): void;
  destroy(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-component-panel-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-component-panel-styles';
  style.textContent = `
    .sdq-comp { display: grid; gap: 14px; font-family: var(--g-font-body); color: var(--g-bone); }
    .sdq-comp__head { display: grid; grid-template-columns: 48px minmax(0, 1fr); gap: 2px 12px; align-items: center; }
    .sdq-comp__sock {
      --rc: var(--g-normal);
      grid-row: span 2; width: 48px; height: 48px; display: grid; place-items: center; border-radius: 50%;
      background: var(--g-abyss); color: var(--rc); border: 1px solid color-mix(in srgb, var(--rc) 55%, transparent);
    }
    .sdq-comp__sock[data-rarity="magic"] { --rc: var(--g-magic); }
    .sdq-comp__sock[data-rarity="rare"] { --rc: var(--g-rare); }
    .sdq-comp__sock[data-rarity="unique"] { --rc: var(--g-unique); }
    .sdq-comp__sock svg { width: 30px; height: 30px; }
    .sdq-comp__head h3 { margin: 0; font: 700 19px/1.2 var(--g-font-body); overflow-wrap: anywhere; }
    .sdq-comp__type { margin: 0; font-size: 14px; color: var(--g-dust); }
    .sdq-comp__type b { font-weight: 500; color: var(--rc, var(--g-ash)); }
    .sdq-comp__desc { margin: 0; font-size: 14px; line-height: 1.5; color: var(--g-ash); }
    .sdq-comp__learn {
      min-height: var(--g-touch); padding: 0; background: none; border: 0; cursor: pointer;
      color: var(--g-arcane); font: 600 14px var(--g-font-body); text-decoration: underline; text-underline-offset: 3px;
    }
    .sdq-comp__learn:hover { color: var(--g-arcane-hi); }
    .sdq-comp__learn:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    .sdq-comp__rows { display: grid; }
    .sdq-comp__row {
      display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; align-items: center;
      padding: 10px 0; border-top: 1px solid var(--g-line-iron);
    }
    .sdq-comp__row > span { font-size: 15px; }
    .sdq-comp__row > b { font: 600 14px var(--g-font-mono); color: var(--g-bone); text-align: right; overflow-wrap: anywhere; }
    .sdq-comp__row > small { grid-column: 1 / -1; font-size: 13px; color: var(--g-dust); line-height: 1.4; }
    .sdq-comp__stepper { display: inline-flex; align-items: center; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); }
    .sdq-comp__stepper button {
      width: var(--g-touch); height: var(--g-touch); display: grid; place-items: center; background: none;
      color: var(--g-bone); border: 0; font: 700 18px var(--g-font-body); cursor: pointer;
    }
    .sdq-comp__stepper button:hover:not(:disabled) { background: var(--g-stone-hi); }
    .sdq-comp__stepper button:disabled { opacity: 0.45; cursor: not-allowed; }
    .sdq-comp__stepper output, .sdq-comp__count {
      width: 72px; min-width: 44px; height: var(--g-touch); box-sizing: border-box; text-align: center; font: 600 16px var(--g-font-mono);
      background: none; color: var(--g-bone); border: 0; border-left: 1px solid var(--g-line-iron); border-right: 1px solid var(--g-line-iron);
    }
    .sdq-comp__count:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: -2px; }
    .sdq-comp__switch {
      min-width: 72px; min-height: var(--g-touch); padding: 0 12px; border-radius: var(--g-r-ctl); cursor: pointer;
      background: var(--g-stone); color: var(--g-ash); border: 1px solid var(--g-line-iron); font: 600 14px var(--g-font-body);
    }
    .sdq-comp__switch[aria-checked="true"] { color: var(--g-bone); border-color: var(--g-ok); }
    .sdq-comp__switch:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    .sdq-comp__now h4, .sdq-comp__section h4 { margin: 0 0 8px; font: 700 14px var(--g-font-body); color: var(--g-ash); }
    .sdq-comp__now-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
    .sdq-comp__stat { padding: 8px 10px; background: var(--g-stone); border-radius: var(--g-r-ctl); display: grid; gap: 2px; }
    .sdq-comp__stat span { font-size: 12px; color: var(--g-dust); }
    .sdq-comp__stat b { font: 600 16px var(--g-font-mono); font-variant-numeric: tabular-nums; }
    .sdq-comp__actions {
      display: flex; align-items: center; gap: 8px; padding-top: 12px; border-top: 1px solid var(--g-line-iron);
    }
    .sdq-comp__actions .sdq-btn { display: inline-flex; align-items: center; gap: 8px; }
    .sdq-comp__actions .sdq-btn svg { width: 18px; height: 18px; }
    .sdq-comp__delete {
      margin-left: auto; min-height: var(--g-touch); padding: 0 8px; background: none; border: 0;
      color: var(--g-hot); font: 600 15px var(--g-font-body); cursor: pointer;
    }
    .sdq-comp__delete:hover { text-decoration: underline; }
    .sdq-comp__legend { border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl); }
    .sdq-comp__legend summary { min-height: var(--g-touch); display: flex; align-items: center; padding: 0 10px; cursor: pointer; color: var(--g-ash); font: 600 14px var(--g-font-body); }
    .sdq-comp__legend summary:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 2px; }
    .sdq-comp__legend ul { margin: 0; padding: 0 12px 10px 28px; display: grid; gap: 6px; color: var(--g-ash); font-size: 14px; line-height: 1.45; }
    .sdq-comp__legend b { color: var(--g-bone); }
    .sdq-comp__empty h3 { margin: 0 0 4px; font: 700 18px var(--g-font-body); }
    .sdq-comp__empty p { margin: 0; color: var(--g-ash); font-size: 14px; line-height: 1.5; }
    .sdq-comp__next { padding: 10px 12px; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel); }
    .sdq-comp__next b { display: block; margin-bottom: 2px; font: 700 14px var(--g-font-body); color: var(--g-bone); }
    .sdq-comp__next[data-goal="true"] { border-color: color-mix(in srgb, var(--g-warn) 60%, var(--g-line-rune)); }
    .sdq-comp__next[data-goal="true"] span { display: block; color: var(--g-bone); font-weight: 600; }
    .sdq-comp__next-open {
      margin-top: 8px; min-height: 36px; padding: 0 12px; cursor: pointer;
      background: none; color: var(--g-bone); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl);
      font: 600 14px var(--g-font-body);
    }
    .sdq-comp__next-open:hover { border-color: var(--g-ash); }
    @media (pointer: coarse) { .sdq-comp__next-open { min-height: var(--g-touch); } }
  `;
  document.head.append(style);
}

function stat(label: string, value: string, testId: string): HTMLElement {
  const box = document.createElement('div');
  box.className = 'sdq-comp__stat';
  box.setAttribute('data-testid', testId);
  const l = document.createElement('span');
  l.textContent = label;
  const v = document.createElement('b');
  v.textContent = value;
  box.append(l, v);
  return box;
}

function row(label: string, value: string | HTMLElement, note?: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'sdq-comp__row';
  const l = document.createElement('span');
  l.textContent = label;
  el.append(l);
  if (typeof value === 'string') {
    const v = document.createElement('b');
    v.textContent = value;
    el.append(v);
  } else {
    el.append(value);
  }
  if (note) {
    const small = document.createElement('small');
    small.textContent = note;
    el.append(small);
  }
  return el;
}

function money(usd: number): string {
  return formatUsd(usd, getLocale());
}

/**
 * Inspetor (CANVAS-V2 §1.3): always present. With a node selected it shows what the node is, its
 * replicas, main settings, live numbers while simulating and the full config in place; with nothing
 * selected, a summary of the drawing and the next step.
 */
export function mountComponentPanel(cb: ComponentPanelCallbacks): ComponentPanel {
  injectStyles();
  const root = document.createElement('section');
  root.className = 'sdq-comp';
  root.setAttribute('data-testid', 'component-panel');
  root.setAttribute('aria-live', 'off');
  const info = document.createElement('div');
  info.className = 'sdq-comp';
  const editorHost = document.createElement('div');
  editorHost.className = 'sdq-comp__section';
  editorHost.setAttribute('data-testid', 'inspector-config-section');
  editorHost.hidden = true;
  const actions = document.createElement('div');
  actions.className = 'sdq-comp__actions';
  root.append(info, editorHost, actions);

  let legendOpen = false;
  /** "O que é isso?" (AD-189): o que cada número e barra do cartão quer dizer, aberto e fechado como o jogador deixou. */
  const legend = (): HTMLElement => {
    const box = document.createElement('details');
    box.className = 'sdq-comp__legend';
    box.setAttribute('data-testid', 'inspector-legend');
    box.open = legendOpen;
    const summary = document.createElement('summary');
    summary.setAttribute('data-testid', 'inspector-legend-open');
    summary.setAttribute('aria-label', t('legend.aria'));
    const mark = document.createElement('span');
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = 'ⓘ';
    summary.append(mark, document.createTextNode(` ${t('legend.open')}`));
    const list = document.createElement('ul');
    for (const key of ['rune', 'arrow', 'in', 'out', 'success', 'latency', 'load', 'hp', 'bottleneck', 'horde']) {
      const li = document.createElement('li');
      li.dataset.term = key;
      const [term, ...rest] = t(`legend.${key}`).split(': ');
      const b = document.createElement('b');
      b.textContent = `${term}: `;
      li.append(b, document.createTextNode(rest.join(': ')));
      list.append(li);
    }
    box.addEventListener('toggle', () => {
      legendOpen = box.open;
    });
    box.append(summary, list);
    return box;
  };

  let current: string | null = null;
  let editorFor: string | null = null;

  const findNode = (id: string | null): ComponentNode | undefined =>
    id ? cb.getGraph().nodes.find((n) => n.id === id) : undefined;

  const buildEditor = (node: ComponentNode): void => {
    editorFor = node.id;
    const title = document.createElement('h4');
    title.textContent = t('inspector.allSettings');
    editorHost.replaceChildren(
      title,
      createConfigEditor(node, {
        onConfigChange: (config) => cb.onConfigChange?.(node.id, config),
        onNotesChange: (notes) => cb.onNotesChange?.(node.id, notes),
        ...(cb.onLabelChange ? { onLabelChange: (label: string) => cb.onLabelChange?.(node.id, label) } : {}),
        ultimatumOptionsInert: cb.isUltimatumOptionsInert?.() === true,
      }),
    );
  };

  const setEditorOpen = (node: ComponentNode, open: boolean): void => {
    if (open && editorFor !== node.id) buildEditor(node);
    editorHost.hidden = !open;
    const btn = actions.querySelector<HTMLButtonElement>('[data-testid="component-configure"]');
    btn?.setAttribute('aria-expanded', String(open));
  };

  const renderEmpty = (): void => {
    const graph = cb.getGraph();
    const overview = cb.getOverview?.();
    const wrap = document.createElement('div');
    wrap.className = 'sdq-comp sdq-comp__empty';
    wrap.setAttribute('data-testid', 'inspector-empty');
    const h = document.createElement('h3');
    h.textContent = t('inspector.none');
    const p = document.createElement('p');
    p.textContent = t('inspector.noneHint');
    const rows = document.createElement('div');
    rows.className = 'sdq-comp__rows';
    rows.setAttribute('data-testid', 'inspector-summary');
    rows.append(
      row(t('inspector.components'), formatCount(graph.nodes.length)),
      row(t('inspector.connections'), formatCount(graph.edges.length)),
    );
    if (overview?.costUsd != null && graph.nodes.length > 0) rows.append(row(t('canvas.costMonth'), money(overview.costUsd)));
    if (overview?.capacity && graph.nodes.length > 0) rows.append(row(t('inspector.capacity'), '', overview.capacity));
    const next = document.createElement('div');
    next.className = 'sdq-comp__next';
    next.setAttribute('data-testid', 'inspector-next');
    const nb = document.createElement('b');
    nb.textContent = t('inspector.nextTitle');
    const nt = document.createElement('span');
    const goal = overview?.mission ?? null;
    const findings = overview?.findings ?? 0;
    const generic = (): string => {
      if (graph.nodes.length === 0) return t('inspector.next.empty');
      if (graph.edges.length === 0) return t('inspector.next.connect');
      if (findings === 1) return t('inspector.next.findingsOne');
      if (findings > 1) return tReplace('inspector.next.findings', { n: findings });
      return t('inspector.next.simulate');
    };
    nt.textContent = goal?.next ?? (goal?.done ? t('goals.inspector.done') : generic());
    next.append(nb, nt);
    if (goal?.next) {
      next.dataset.goal = 'true';
      if (cb.onOpenMission) {
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'sdq-comp__next-open';
        open.setAttribute('data-testid', 'inspector-open-mission');
        open.textContent = t('goals.inspector.open');
        open.addEventListener('click', () => cb.onOpenMission?.());
        next.append(open);
      }
    }
    wrap.append(h, p, rows, next);
    info.replaceChildren(wrap);
    editorHost.hidden = true;
    editorHost.replaceChildren();
    editorFor = null;
    actions.hidden = true;
    actions.replaceChildren();
  };

  const renderNode = (node: ComponentNode): void => {
    const graph = cb.getGraph();
    let rarity = 'normal';
    try {
      rarity = CATEGORY_RARITY[getComponentMeta(node.type).category];
    } catch {
      rarity = 'normal';
    }

    const head = document.createElement('div');
    head.className = 'sdq-comp__head';
    const sock = document.createElement('div');
    sock.className = 'sdq-comp__sock';
    sock.dataset.rarity = rarity;
    let icon: SVGElement;
    try {
      icon = runeIcon(node.type);
    } catch {
      icon = uiIcon('circle');
    }
    sock.append(icon);
    const h3 = document.createElement('h3');
    h3.setAttribute('data-testid', 'inspector-name');
    h3.textContent = node.label;
    const type = document.createElement('p');
    type.className = 'sdq-comp__type';
    const typeName = document.createElement('b');
    typeName.textContent = nodeTypeLine(node);
    const use = componentUse(node.type, getLocale());
    type.append(typeName, document.createTextNode(use ? ` · ${use}` : ''));
    head.append(sock, h3, type);

    const desc = document.createElement('p');
    desc.className = 'sdq-comp__desc';
    desc.setAttribute('data-testid', 'inspector-role');
    desc.textContent = nodeRoleInDrawing(graph, node.id);
    let learnRow: HTMLElement | null = null;
    if (isRuneId(node.type)) {
      const learn = document.createElement('button');
      learn.type = 'button';
      learn.className = 'sdq-comp__learn';
      learn.setAttribute('data-testid', 'inspector-rune-learn');
      learn.textContent = t('runes.learn');
      learn.setAttribute('aria-label', tReplace('runes.learnAria', { name: getComponentMeta(node.type).label }));
      learn.setAttribute('aria-haspopup', 'dialog');
      learn.addEventListener('click', () => void openRune(node.type, learn));
      learnRow = document.createElement('p');
      learnRow.className = 'sdq-comp__desc';
      learnRow.append(learn);
    }

    const replicas = node.replicas ?? 1;
    const rows = document.createElement('div');
    rows.className = 'sdq-comp__rows';
    const repLabelId = `sdq-comp-rep-${node.id}`;
    const stepper = document.createElement('div');
    stepper.className = 'sdq-comp__stepper';
    stepper.setAttribute('role', 'group');
    stepper.setAttribute('aria-labelledby', repLabelId);
    const minus = document.createElement('button');
    minus.type = 'button';
    minus.textContent = '−';
    minus.setAttribute('aria-label', t('component.fewer'));
    minus.setAttribute('data-testid', 'component-replicas-minus');
    minus.disabled = replicas <= 1;
    const out = document.createElement('input');
    out.type = 'text';
    out.inputMode = 'numeric';
    out.className = 'sdq-comp__count';
    out.setAttribute('data-testid', 'component-replicas');
    out.setAttribute('aria-label', tReplace('inspector.replicasExact', { max: formatCount(MAX_REPLICAS) }));
    out.value = String(replicas);
    const commit = (): void => {
      const n = Number.parseInt(out.value.replace(/\D/g, ''), 10);
      if (!Number.isFinite(n)) {
        out.value = String(replicas);
        return;
      }
      const next = Math.max(1, Math.min(MAX_REPLICAS, n));
      out.value = String(next);
      if (next !== replicas) cb.onReplicas(node.id, next);
    };
    out.addEventListener('change', commit);
    out.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        commit();
      }
    });
    const plus = document.createElement('button');
    plus.type = 'button';
    plus.textContent = '+';
    plus.setAttribute('aria-label', t('component.more'));
    plus.setAttribute('data-testid', 'component-replicas-plus');
    minus.addEventListener('click', () => cb.onReplicas(node.id, replicas - 1));
    plus.addEventListener('click', () => cb.onReplicas(node.id, replicas + 1));
    stepper.append(minus, out, plus);
    const evaluation = graph.nodes.length > 0 ? evaluateSimulation(graph, null) : null;
    const cap = evaluation?.runtime[node.id]?.capacityRps ?? -1;
    const cost = unitMonthlyCostUsd(node);
    const autoScaled = node.type === 'serverless' && graph.simulation?.engineRules !== 'v3';
    const repNote =
      autoScaled && cap > 0
        ? tReplace('inspector.serverlessAuto', { rps: formatCount(cap) })
        : cap > 0
        ? tReplace('inspector.perReplica', { rps: formatCount(cap / replicas), cost: money(cost) })
        : cost > 0
          ? tReplace('inspector.perReplicaCost', { cost: money(cost) })
          : undefined;
    const repRow = row(t('component.replicas'), stepper, repNote);
    (repRow.firstElementChild as HTMLElement).id = repLabelId;
    rows.append(repRow);
    for (const r of configRows(node)) rows.append(row(r.label, r.value));
    if (node.type === 'cache_redis' && cb.onConfigChange) {
      const config = (node.config?.kind === 'cache' ? node.config : defaultConfigForType('cache_redis')) as Extract<ComponentConfig, { kind: 'cache' }>;
      const on = config.geoIndex === true;
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'sdq-comp__switch';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', String(on));
      sw.setAttribute('data-testid', 'inspector-geo-index');
      sw.textContent = on ? t('inspector.on') : t('inspector.off');
      const labelId = `sdq-comp-geo-${node.id}`;
      sw.setAttribute('aria-labelledby', labelId);
      sw.addEventListener('click', () => cb.onConfigChange?.(node.id, { ...config, geoIndex: !on }));
      const geoRow = row(t('inspector.geoIndex'), sw, t('inspector.geoIndexNote'));
      (geoRow.firstElementChild as HTMLElement).id = labelId;
      rows.append(geoRow);
    }

    const parts: HTMLElement[] = learnRow ? [head, desc, learnRow, rows] : [head, desc, rows];
    const live = cb.getLive?.();
    const rt = live?.runtime[node.id];
    if (live && rt) {
      const now = document.createElement('div');
      now.className = 'sdq-comp__now';
      now.setAttribute('data-testid', 'inspector-now');
      const h4 = document.createElement('h4');
      h4.textContent = t('inspector.now');
      const grid = document.createElement('div');
      grid.className = 'sdq-comp__now-grid';
      const offered = rt.servedRps + rt.droppedRps;
      const success = offered > 0 ? rt.servedRps / offered : 1;
      const lat = live.latencyMs[node.id];
      grid.append(
        stat(t('node.metric.in'), `${formatCount(offered)}/s`, 'inspector-now-in'),
        stat(t('node.metric.out'), `${formatCount(rt.servedRps)}/s`, 'inspector-now-out'),
        stat(t('node.metric.success'), `${Math.floor(success * 1000) / 10}%`, 'inspector-now-success'),
        stat(t('node.metric.latency'), lat != null ? `${lat < 10 ? lat.toFixed(1) : Math.round(lat)} ms` : '—', 'inspector-now-latency'),
        stat(t('node.metric.load'), `${Math.round(rt.utilization * 100)}%`, 'inspector-now-load'),
      );
      now.append(h4, grid);
      parts.push(now);
    }
    parts.push(legend());
    info.replaceChildren(...parts);

    const config = document.createElement('button');
    config.type = 'button';
    config.className = 'sdq-btn';
    config.setAttribute('data-testid', 'component-configure');
    config.setAttribute('aria-controls', 'sdq-inspector-config');
    config.append(uiIcon('gear'), document.createTextNode(t('inspector.configureAll')));
    config.addEventListener('click', () => {
      if (!cb.onConfigChange) {
        cb.onConfigure(node.id);
        return;
      }
      setEditorOpen(node, editorHost.hidden);
      if (!editorHost.hidden) editorHost.scrollIntoView?.({ block: 'nearest' });
    });
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'sdq-comp__delete';
    del.setAttribute('data-testid', 'component-delete');
    del.title = `${t('component.delete')} (Del)`;
    del.setAttribute('aria-keyshortcuts', 'Delete');
    del.textContent = t('inspector.delete');
    del.addEventListener('click', () => cb.onDelete(node.id));
    editorHost.id = 'sdq-inspector-config';
    actions.hidden = false;
    actions.replaceChildren(config, del);
    config.setAttribute('aria-expanded', String(!editorHost.hidden));
  };

  const render = (nodeId: string | null): void => {
    const node = findNode(nodeId);
    if (!node) {
      current = null;
      renderEmpty();
      return;
    }
    if (current !== node.id) {
      editorHost.hidden = true;
      editorHost.replaceChildren();
      editorFor = null;
    }
    current = node.id;
    renderNode(node);
  };

  const onLocale = (): void => {
    editorFor = null;
    const open = !editorHost.hidden;
    render(current);
    const node = findNode(current);
    if (node && open) setEditorOpen(node, true);
  };
  window.addEventListener(LOCALE_CHANGE_EVENT, onLocale);

  render(null);

  return {
    root,
    render,
    openConfig(nodeId) {
      render(nodeId);
      const node = findNode(nodeId);
      if (!node) return;
      setEditorOpen(node, true);
      editorHost.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true });
      editorHost.scrollIntoView?.({ block: 'nearest' });
    },
    destroy: () => {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocale);
      root.remove();
    },
  };
}
