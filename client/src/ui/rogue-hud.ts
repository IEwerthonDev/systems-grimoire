import { getCurse, type BoonId, type CurseFamily, type CurseId, type RunState } from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { MQ } from './breakpoints';
import { mountBudgetPurse, type BudgetPurse } from './budget-purse';
import { boonIcon } from './rogue-glyphs';
import { boonLabel, boonLeft, curseLabel, fmtInt, loc, relicLabel, tierText, usd } from './rogue-format';

/** HUD of a run (roguelike design §11.1, mockup hud.html): bar items, curse strip, wave load and the main action. */
export interface RogueHud {
  /** Items for the session bar (round, Integridade, Espólio and wave, cost). */
  root: HTMLElement;
  /** Strip under the HUD with the active curses, boons and relics. */
  strip: HTMLElement;
  /** "Iniciar onda": goes where Submeter goes (header, phone tab bar, landscape right hand). */
  action: HTMLElement;
  /** The one time button: "Iniciar onda" before the wave, then "Acelerar" ↔ "Velocidade normal" while it runs. */
  actionButton: HTMLButtonElement;
  /** Pause, next to it, only while the wave runs. */
  pauseButton: HTMLButtonElement;
  /** What the time button says and does (the reducer status decides the phase). */
  setTime(time: RogueHudTime): void;
  /** "Carga da onda N (fixa)": takes the traffic controls' place in the simulation strip. */
  waveLoad: HTMLElement;
  render(state: RunState, cost: { costUsd: number; capUsd: number; rps: number } | null): void;
  destroy(): void;
}

export interface RogueHudTime {
  phase: 'building' | 'wave' | 'idle';
  speed: 'normal' | 'fast';
  paused: boolean;
}

export interface RogueHudOptions {
  /** The time button: starts the wave while building, toggles the speed while it runs. */
  onStartWave(): void;
  onPause?(): void;
  onCurse(id: CurseId): void;
  /** A Bênção chip was activated (opens its detail). */
  onBoon?(id: BoonId): void;
  /** Rounds in the run (ruleset). */
  rounds?: number;
}

const FAMILY_ICON: Record<CurseFamily, Parameters<typeof uiIcon>[0]> = {
  compute: 'gear',
  data: 'coin',
  cache_edge: 'spiral',
  network: 'chain-broken',
  messaging: 'hourglass',
  business: 'scales',
};

function injectStyles(): void {
  if (document.getElementById('sdq-rogue-hud-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-rogue-hud-styles';
  style.textContent = `
    .sdq-rogue-hud { display: flex; align-items: center; gap: 14px; min-width: 0; }
    .sdq-rogue-hud__item { display: grid; gap: 3px; min-width: 0; flex: none; }
    .sdq-rogue-hud__k { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font: 500 13px var(--g-font-body); color: var(--g-dust); white-space: nowrap; }
    .sdq-rogue-hud__k b { font: 600 13px var(--g-font-mono); color: var(--g-bone); font-variant-numeric: tabular-nums; }
    .sdq-rogue-hud__meter { position: relative; height: 4px; background: var(--g-stone-hi); border-radius: 2px; overflow: hidden; }
    .sdq-rogue-hud__meter span { position: absolute; inset: 0 auto 0 0; background: var(--g-ok); border-radius: 2px; }
    .sdq-rogue-hud__item[data-state="warn"] .sdq-rogue-hud__meter span { background: var(--g-warn); }
    .sdq-rogue-hud__item[data-state="hot"] .sdq-rogue-hud__meter span { background: var(--g-hot); }
    .sdq-rogue-hud__item[data-state="hot"] .sdq-rogue-hud__k b { color: var(--g-hot); }
    .sdq-rogue-hud__compact { display: none; align-items: center; gap: 6px; font: 600 13px var(--g-font-mono); color: var(--g-bone); white-space: nowrap; }
    .sdq-rogue-hud__compact svg { width: 16px; height: 16px; color: var(--g-ok); }
    .sdq-rogue-hud .sdq-purse { min-width: 150px; }
    .sdq-rogue-hud__item[role="meter"] { width: 128px; }
    @media (max-width: 1279px) and ${MQ.desktop} {
      .sdq-rogue-hud { gap: 10px; }
      .sdq-rogue-hud__item[role="meter"] { width: 88px; }
      .sdq-rogue-hud__item[role="meter"] .sdq-rogue-hud__k span { display: none; }
      .sdq-rogue-hud .sdq-purse { min-width: 0; }
      .sdq-rogue-hud .sdq-purse__label, .sdq-rogue-hud .sdq-purse__value { display: none; }
      .sdq-rogue-hud .sdq-purse__short { display: inline; }
    }
    @media ${MQ.touch} {
      .sdq-rogue-hud { gap: 8px; }
      .sdq-rogue-hud__item { display: none; }
      .sdq-rogue-hud__compact { display: inline-flex; }
      .sdq-rogue-hud .sdq-purse { min-width: 0; }
    }
    .sdq-rogue-strip {
      position: fixed; top: calc(var(--cv-top) + var(--cv-hud, 0px)); left: var(--cv-left); right: var(--cv-right);
      height: var(--cv-incident, 44px); z-index: 13; display: flex; align-items: center; gap: 8px; padding: 0 12px;
      background: var(--g-crypt); border-bottom: 1px solid var(--g-line-iron); overflow-x: auto; scrollbar-width: none;
      font: 500 14px var(--g-font-body); color: var(--g-ash); box-sizing: border-box;
    }
    .sdq-rogue-strip[hidden] { display: none; }
    .sdq-rogue-strip[data-rows="2"] { flex-direction: column; align-items: stretch; justify-content: center; gap: 4px; }
    .sdq-rogue-strip__row { display: flex; align-items: center; gap: 8px; min-width: 0; }
    html.sdq-rogue-on.sdq-rogue-boons { --cv-incident: 96px; }
    .sdq-rogue-strip::-webkit-scrollbar { display: none; }
    .sdq-rogue-strip__k { flex: none; color: var(--g-dust); }
    .sdq-rogue-chip {
      flex: none; display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 10px 0 8px; box-sizing: border-box;
      border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); background: var(--g-stone); color: var(--g-bone);
      font: 500 14px var(--g-font-body); cursor: pointer;
    }
    .sdq-rogue-chip:hover { border-color: var(--g-arcane-hi); }
    .sdq-rogue-chip:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
    .sdq-rogue-chip svg { width: 18px; height: 18px; color: var(--g-hot); }
    .sdq-rogue-chip[data-kind="boon"] svg { color: var(--g-ok); }
    .sdq-rogue-chip__tier { font: 600 12px var(--g-font-mono); color: var(--g-ash); }
    .sdq-rogue-chip__when { color: var(--g-dust); }
    .sdq-rogue-strip__relics { margin-left: auto; flex: none; color: var(--g-dust); }
    html.sdq-rogue-on { --cv-incident: 46px; }
    .sdq-app-notice.sdq-app-notice--canvas {
      top: calc(var(--cv-top) + var(--cv-hud, 0px) + max(var(--cv-incident, 44px), var(--rogue-wave-h, 0px)) + 12px);
      left: calc(var(--cv-left, 0px) + (100vw - var(--cv-left, 0px) - var(--cv-right, 0px)) / 2);
      max-width: min(480px, calc(100vw - var(--cv-left, 0px) - var(--cv-right, 0px) - 24px));
      z-index: 14;
    }
    html.sdq-rogue-on #blueprint-root { top: calc(var(--cv-top) + var(--cv-hud, 0px) + var(--cv-incident, 44px)) !important; }
    html.sdq-rogue-on .sdq-sim-controls__start,
    html.sdq-rogue-on .sdq-sim-controls__clock,
    html.sdq-rogue-on .sdq-sim-controls__speed { display: none !important; }
    html.sdq-rogue-on .sdq-sim-controls__rps,
    html.sdq-rogue-on .sdq-sim-controls__field--traffic,
    html.sdq-rogue-on .sdq-sim-controls__field--rw { display: none !important; }
    .sdq-rogue-load { display: grid; gap: 2px; font: 500 12px/1.2 var(--g-font-body); color: var(--g-dust); white-space: nowrap; }
    .sdq-rogue-load b { font: 600 14px var(--g-font-mono); color: var(--g-bone); }
    .sdq-cv-hud .sdq-rogue-load { order: 2; }
    .sdq-cv-rhand .sdq-rogue-load { white-space: normal; text-align: center; justify-items: center; padding: 4px 2px; overflow-wrap: anywhere; }
    .sdq-cv-rhand .sdq-rogue-load b { font-size: 13px; }
    .sdq-submit-bar .sdq-submit-bar__button:disabled { opacity: 0.55; cursor: not-allowed; }
    .sdq-rogue-action .sdq-submit-bar__button { display: inline-flex; align-items: center; gap: 6px; }
    .sdq-rogue-action .sdq-submit-bar__button svg { width: 18px; height: 18px; }
    .sdq-rogue-action { display: inline-flex; align-items: center; gap: 6px; }
    .sdq-rogue-action .sdq-submit-bar__button { min-width: 150px; justify-content: center; }
    html .sdq-submit-bar.sdq-rogue-action .sdq-submit-bar__button[data-time="fast"],
    html .sdq-submit-bar.sdq-rogue-action .sdq-submit-bar__button[data-time="fast"]:hover:not(:disabled) { background: var(--g-stone); color: var(--g-bone); border: 2px solid var(--g-arcane-hi); }
    html .sdq-submit-bar.sdq-rogue-action .sdq-submit-bar__button[data-time="fast"] svg { color: var(--g-arcane-hi); }
    .sdq-rogue-time__pause {
      flex: none; min-width: 44px; min-height: 44px; display: inline-grid; place-items: center; padding: 0; box-sizing: border-box;
      border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); background: var(--g-stone); color: var(--g-bone); cursor: pointer;
    }
    .sdq-rogue-time__pause[hidden] { display: none; }
    .sdq-rogue-time__pause[data-paused="true"] { border-color: var(--g-warn); color: var(--g-warn); }
    .sdq-rogue-time__pause:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
    .sdq-rogue-time__pause svg { width: 20px; height: 20px; }
    .sdq-cv-rhand .sdq-rogue-action { flex-direction: column; gap: 6px; }
    .sdq-cv-rhand .sdq-rogue-action .sdq-submit-bar__button { min-width: 0; width: 100%; flex-direction: column; gap: 2px; font-size: 12px; padding: 6px 4px; }
    @media ${MQ.touch} {
      html.sdq-rogue-on { --cv-incident: 52px; }
      .sdq-app-notice--canvas .sdq-app-notice__close { min-width: 44px; min-height: 44px; }
      .sdq-rogue-chip { min-height: 44px; }
      .sdq-rogue-chip__when, .sdq-rogue-strip__relics { display: none; }
      .sdq-rogue-chip[data-kind="boon"] .sdq-rogue-chip__when { display: inline; }
      .sdq-rogue-strip { padding: 0 10px; }
      .sdq-rogue-strip[data-rows="2"] { flex-direction: row; align-items: center; justify-content: flex-start; }
      .sdq-rogue-strip__row { display: contents; }
      html.sdq-rogue-on.sdq-rogue-boons { --cv-incident: 52px; }
    }
  `;
  document.head.append(style);
}

function item(className = ''): { el: HTMLElement; key: HTMLElement; value: HTMLElement; meter: HTMLElement | null } {
  const el = document.createElement('div');
  el.className = `sdq-rogue-hud__item ${className}`.trim();
  const row = document.createElement('div');
  row.className = 'sdq-rogue-hud__k';
  const key = document.createElement('span');
  const value = document.createElement('b');
  row.append(key, value);
  el.append(row);
  return { el, key, value, meter: null };
}

export function mountRogueHud(statusSlot: HTMLElement, host: HTMLElement, options: RogueHudOptions): RogueHud {
  const roundsTotal = options.rounds ?? 10;
  injectStyles();
  document.documentElement.classList.add('sdq-rogue-on');
  const root = document.createElement('div');
  root.className = 'sdq-rogue-hud';
  root.setAttribute('data-testid', 'rogue-hud');

  const compact = document.createElement('span');
  compact.className = 'sdq-rogue-hud__compact';
  compact.setAttribute('data-testid', 'rogue-hud-compact');
  const compactText = document.createElement('span');
  compact.append(uiIcon('seal'), compactText);

  const round = item();
  round.el.setAttribute('data-testid', 'rogue-hud-round');

  const integrity = item();
  integrity.el.setAttribute('role', 'meter');
  integrity.el.setAttribute('aria-valuemin', '0');
  integrity.el.setAttribute('data-testid', 'rogue-hud-integrity');
  const meter = document.createElement('div');
  meter.className = 'sdq-rogue-hud__meter';
  meter.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('span');
  meter.append(fill);
  integrity.el.append(meter);

  const spoilsRow = document.createElement('div');
  spoilsRow.className = 'sdq-rogue-hud__k';
  spoilsRow.setAttribute('data-testid', 'rogue-hud-spoils');
  const spoilsKey = document.createElement('span');
  const spoilsValue = document.createElement('b');
  spoilsRow.append(spoilsKey, spoilsValue);
  round.el.append(spoilsRow);

  const purseHost = document.createElement('div');
  purseHost.setAttribute('data-testid', 'rogue-hud-cost');
  const purse: BudgetPurse = mountBudgetPurse(purseHost);

  root.append(compact, round.el, integrity.el, purseHost);
  statusSlot.prepend(root);

  const strip = document.createElement('div');
  strip.className = 'sdq-rogue-strip';
  strip.setAttribute('role', 'region');
  strip.setAttribute('data-testid', 'rogue-strip');
  host.append(strip);

  const action = document.createElement('div');
  action.className = 'sdq-submit-bar sdq-rogue-action';
  const actionButton = document.createElement('button');
  actionButton.type = 'button';
  actionButton.className = 'sdq-submit-bar__button';
  actionButton.setAttribute('data-testid', 'rogue-start-wave');
  actionButton.setAttribute('aria-keyshortcuts', 'V');
  const actionLabel = document.createElement('span');
  actionLabel.className = 'sdq-rogue-time__label';
  actionButton.append(uiIcon('play'), actionLabel);
  actionButton.addEventListener('click', () => options.onStartWave());
  const pauseButton = document.createElement('button');
  pauseButton.type = 'button';
  pauseButton.className = 'sdq-rogue-time__pause';
  pauseButton.setAttribute('data-testid', 'rogue-wave-pause');
  pauseButton.setAttribute('aria-keyshortcuts', 'P');
  pauseButton.hidden = true;
  pauseButton.addEventListener('click', () => options.onPause?.());
  action.append(pauseButton, actionButton);
  let time: RogueHudTime = { phase: 'building', speed: 'normal', paused: false };
  const paintTime = (): void => {
    const wave = time.phase === 'wave';
    const fast = wave && time.speed === 'fast';
    const key = !wave ? 'rogue.startWave' : fast ? 'rogue.time.normal' : 'rogue.time.fast';
    actionLabel.textContent = t(key);
    actionButton.replaceChild(uiIcon(!wave ? 'play' : fast ? 'play' : 'fast'), actionButton.firstChild!);
    actionButton.title = wave ? `${t(fast ? 'rogue.time.normalTitle' : 'rogue.time.fastTitle')} (V)` : '';
    actionButton.dataset.time = !wave ? 'start' : fast ? 'fast' : 'normal';
    action.dataset.phase = time.phase;
    /* the wave has its own clock and speed: the canvas's Simular, clock and 1×/2×/5× step aside while it runs */
    document.documentElement.classList.toggle('sdq-rogue-live', wave);
    pauseButton.hidden = !wave;
    pauseButton.dataset.paused = time.paused ? 'true' : 'false';
    pauseButton.replaceChildren(uiIcon(time.paused ? 'play' : 'pause'));
    const pauseText = t(time.paused ? 'rogue.time.resume' : 'rogue.time.pause');
    pauseButton.setAttribute('aria-label', pauseText);
    pauseButton.title = `${pauseText} (P)`;
  };

  const waveLoad = document.createElement('div');
  waveLoad.className = 'sdq-rogue-load';
  waveLoad.setAttribute('data-testid', 'rogue-wave-load');
  const loadKey = document.createElement('span');
  const loadValue = document.createElement('b');
  loadValue.setAttribute('data-testid', 'rogue-hud-wave');
  waveLoad.append(loadKey, loadValue);

  const chip = (label: string, aria: string, kind: 'curse' | 'boon', icon: Parameters<typeof uiIcon>[0], extra: HTMLElement[], onClick?: () => void): HTMLElement => {
    const b = document.createElement(onClick ? 'button' : 'span');
    if (b instanceof HTMLButtonElement) b.type = 'button';
    b.className = 'sdq-rogue-chip';
    b.dataset.kind = kind;
    b.setAttribute('aria-label', aria);
    const name = document.createElement('span');
    name.textContent = label;
    b.append(uiIcon(icon), name, ...extra);
    if (onClick) b.addEventListener('click', onClick);
    return b;
  };

  const render: RogueHud['render'] = (state, cost) => {
    const rules = { rounds: roundsTotal };
    round.key.textContent = t('rogue.hud.roundKey');
    round.value.textContent = `${state.round}/${rules.rounds}`;
    round.el.setAttribute('aria-label', tReplace('rogue.round', { n: state.round, m: rules.rounds }));

    const { value, max } = state.integrity;
    integrity.key.textContent = t('rogue.hud.integrity');
    integrity.value.textContent = `${value}/${max}`;
    integrity.el.setAttribute('aria-label', t('rogue.hud.integrity'));
    integrity.el.setAttribute('aria-valuenow', String(value));
    integrity.el.setAttribute('aria-valuemax', String(max));
    integrity.el.setAttribute('aria-valuetext', tReplace('rogue.hud.integrityAria', { n: value, m: max }));
    integrity.el.dataset.state = value <= max * 0.3 ? 'hot' : value <= max * 0.6 ? 'warn' : 'ok';
    fill.style.width = `${Math.round((value / Math.max(1, max)) * 100)}%`;
    compactText.textContent = `${state.round}/${rules.rounds} · ${value}`;
    compact.setAttribute('aria-label', `${tReplace('rogue.round', { n: state.round, m: rules.rounds })} · ${tReplace('rogue.hud.integrityAria', { n: value, m: max })}`);

    spoilsKey.textContent = t('rogue.hud.spoils');
    spoilsValue.textContent = fmtInt(state.spoils);
    const rps = cost?.rps ?? 0;

    if (cost) {
      purse.update(
        {
          costUsd: cost.costUsd,
          capUsd: cost.capUsd,
          ratio: cost.capUsd > 0 ? cost.costUsd / cost.capUsd : 0,
          workload: { readRps: rps, writeRps: 0 },
        } as unknown as Parameters<BudgetPurse['update']>[0],
        loc(),
      );
      purse.root.setAttribute('aria-label', tReplace('rogue.hud.costAria', { n: state.round }));
      purse.root.title = tReplace('rogue.hud.costTitle', { rps: fmtInt(rps), cap: usd(cost.capUsd) });
      const label = purse.root.querySelector('.sdq-purse__label');
      if (label) label.textContent = t('rogue.hud.cost');
    } else {
      purse.update(null, loc());
    }

    if (state.status === 'wave') time = { ...time, phase: 'wave' };
    else if (time.phase === 'wave') time = { ...time, phase: state.status === 'building' ? 'building' : 'idle', paused: false };
    else time = { ...time, phase: state.status === 'building' ? 'building' : 'idle' };
    paintTime();
    actionButton.disabled = state.status !== 'building' && state.status !== 'wave';
    loadKey.textContent = tReplace('rogue.waveLoad', { n: state.round });
    loadValue.textContent = tReplace('rogue.waveLoadValue', { rps: fmtInt(rps), read: 80 });

    strip.setAttribute('aria-label', t('rogue.curses.region'));
    const curseRow = document.createElement('div');
    curseRow.className = 'sdq-rogue-strip__row';
    curseRow.setAttribute('data-testid', 'rogue-strip-curses');
    const k = document.createElement('span');
    k.className = 'sdq-rogue-strip__k';
    k.textContent = t('rogue.curses.label');
    curseRow.append(k);
    if (state.curses.length === 0) {
      const none = document.createElement('span');
      none.className = 'sdq-rogue-strip__k';
      none.textContent = t('rogue.curses.none');
      curseRow.append(none);
    }
    for (const c of state.curses) {
      const def = getCurse(c.curseId);
      const target = c.targetNodeId ? state.lastGraph?.nodes.find((n) => n.id === c.targetNodeId)?.label ?? null : null;
      const tier = document.createElement('span');
      tier.className = 'sdq-rogue-chip__tier';
      tier.textContent = tierText(c.tier);
      const extra: HTMLElement[] = [tier];
      if (target) {
        const when = document.createElement('span');
        when.className = 'sdq-rogue-chip__when';
        when.textContent = `· ${tReplace('rogue.chip.target', { label: target })}`;
        extra.push(when);
      }
      const el = chip(curseLabel(c.curseId), tReplace('rogue.chip.aria', { name: curseLabel(c.curseId), tier: tierText(c.tier) }), 'curse', def ? FAMILY_ICON[def.family] : 'skull', extra, () => options.onCurse(c.curseId));
      el.setAttribute('data-testid', `rogue-chip-${c.curseId}`);
      curseRow.append(el);
    }
    const relics = document.createElement('span');
    relics.className = 'sdq-rogue-strip__relics';
    relics.textContent = tReplace('rogue.relics.label', { list: state.relics.length ? state.relics.map((r) => relicLabel(r.relicId)).join(', ') : t('rogue.relics.none') });
    curseRow.append(relics);
    const rows: HTMLElement[] = [curseRow];
    if (state.boons.length > 0) {
      const boonRow = document.createElement('div');
      boonRow.className = 'sdq-rogue-strip__row';
      boonRow.setAttribute('data-testid', 'rogue-strip-boons');
      const bk = document.createElement('span');
      bk.className = 'sdq-rogue-strip__k';
      bk.textContent = t('rogue.boons.label');
      boonRow.append(bk);
      for (const b of state.boons) {
        const when = document.createElement('span');
        when.className = 'sdq-rogue-chip__when';
        when.textContent = `· ${boonLeft(b)}`;
        const el = chip(boonLabel(b.boonId), `${boonLabel(b.boonId)}, ${boonLeft(b)}`, 'boon', 'sage', [when], options.onBoon ? () => options.onBoon!(b.boonId) : undefined);
        el.replaceChild(boonIcon(b.boonId), el.firstChild!);
        el.setAttribute('data-testid', `rogue-boon-chip-${b.boonId}`);
        boonRow.append(el);
      }
      rows.push(boonRow);
    }
    strip.dataset.rows = String(rows.length);
    document.documentElement.classList.toggle('sdq-rogue-boons', rows.length > 1);
    strip.replaceChildren(...rows);
  };

  paintTime();
  return {
    root,
    strip,
    action,
    actionButton,
    pauseButton,
    setTime(next) {
      time = next;
      paintTime();
    },
    waveLoad,
    render,
    destroy() {
      document.documentElement.classList.remove('sdq-rogue-on', 'sdq-rogue-boons', 'sdq-rogue-live');
      purse.destroy();
      root.remove();
      strip.remove();
      action.remove();
      waveLoad.remove();
    },
  };
}
