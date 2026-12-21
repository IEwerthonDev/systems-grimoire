import { closeOnEscape } from '../ui/teaching-card';
import { bossTotalTraffic, type BossEncounter } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { MQ } from '../ui/breakpoints';
import type { BossView } from './boss-fight';
import { formatMultiplier } from './format';

export interface BossHudOptions {
  encounter: BossEncounter;
  /** Reduced motion or effects off: nothing slides, pulses or shakes. */
  still(): boolean;
  onRetry(): void;
  onClose(): void;
  /** On a win, "Concluir missão" goes straight to the verdict and its victory screen. */
  onFinish?(): void;
}

export interface BossHud {
  showIntro(): void;
  hideIntro(): void;
  render(view: BossView): void;
  /** The fight is over or cancelled: the bar goes, the end card stays until closed. */
  hide(): void;
  /** Leaving the canvas: no card of the fight stays on screen. */
  dismiss(): void;
  destroy(): void;
}

/** Cards from before the fight that would sit under the entrance card. */
const STALE_CARDS = ['combat-intro-close', 'rune-unlock-close'];

function injectStyles(): void {
  if (document.getElementById('sdq-boss-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-boss-styles';
  style.textContent = `
    .sdq-boss-bar { position: fixed; z-index: 30; top: calc(var(--cv-top, 56px) + var(--cv-hud, 0px) + 8px); left: calc(var(--cv-left, 0px) + 12px); right: calc(var(--cv-right, 0px) + 12px); margin: 0 auto; max-width: 560px; box-sizing: border-box; display: grid; gap: 4px; padding: 8px 12px 10px; pointer-events: none; background: color-mix(in srgb, var(--g-crypt) 92%, transparent); border: 1px solid var(--g-arcane-fill); border-radius: var(--g-r-panel); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5); color: var(--g-bone); font: 600 13px/1.3 var(--g-font-body); }
    .sdq-boss-bar[hidden], .sdq-boss-intro[hidden], .sdq-boss-end[hidden], .sdq-boss-bar [hidden] { display: none; }
    html.sdq-boss-on .sdq-goal-toast { margin-top: 96px; }
    .sdq-boss-bar__head { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
    .sdq-boss-bar__badge { flex: none; padding: 0 6px; border: 1px solid var(--g-hot); border-radius: var(--g-r-badge); color: var(--g-hot); font: 700 11px/18px var(--g-font-mono); text-transform: uppercase; letter-spacing: 0.06em; }
    .sdq-boss-bar__name { flex: none; font: 700 19px/1 var(--g-font-display); color: var(--g-arcane-hi); }
    .sdq-boss-bar__phase { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--g-ash); font-weight: 500; text-align: right; }
    .sdq-boss-bar__meter { position: relative; height: 12px; border-radius: 999px; background: var(--g-hot-night); box-shadow: inset 0 0 0 1px var(--g-line-iron); overflow: hidden; }
    .sdq-boss-bar__fill { position: absolute; inset: 0 auto 0 0; width: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--g-arcane-fill), var(--g-hot)); transition: width 600ms var(--g-ease); }
    .sdq-boss-bar__tick { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--g-crypt); }
    .sdq-boss-bar__foot { display: flex; flex-wrap: wrap; gap: 4px 12px; font: 600 12px/1.3 var(--g-font-mono); font-variant-numeric: tabular-nums; color: var(--g-ash); }
    .sdq-boss-bar__warn { color: var(--g-warn); }
    .sdq-boss-bar__strain { color: var(--g-hot); }
    .sdq-boss-bar[data-warning="true"] { border-color: var(--g-warn); }
    .sdq-boss-bar[data-strain="true"] { border-color: var(--g-hot); }
    @keyframes sdq-boss-pulse { 50% { box-shadow: 0 0 0 3px color-mix(in srgb, var(--g-warn) 45%, transparent), 0 10px 28px rgba(0, 0, 0, 0.5); } }
    .sdq-boss-bar[data-warning="true"]:not([data-still="true"]) { animation: sdq-boss-pulse 700ms ease-in-out infinite; }
    .sdq-boss-intro { position: fixed; z-index: 61; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(440px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; box-sizing: border-box; display: grid; gap: 8px; padding: 18px 20px 16px; background: radial-gradient(120% 90% at 50% 0%, var(--g-arcane-night), var(--g-crypt) 70%); border: 1px solid var(--g-arcane); border-radius: var(--g-r-panel); box-shadow: var(--g-float); color: var(--g-bone); font: 400 14px/1.45 var(--g-font-body); text-align: center; }
    .sdq-boss-intro__kicker { margin: 0; color: var(--g-hot); font: 700 12px var(--g-font-mono); text-transform: uppercase; letter-spacing: 0.12em; }
    .sdq-boss-intro__name { margin: 0; font: 700 44px/1 var(--g-font-display); color: var(--g-arcane-hi); text-shadow: 0 0 18px color-mix(in srgb, var(--g-hot) calc(40% * var(--g-glow, 1)), transparent); }
    .sdq-boss-intro__epithet { margin: 0; color: var(--g-ash); font-style: italic; }
    .sdq-boss-intro__phases { margin: 4px 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(92px, 1fr)); gap: 6px; }
    .sdq-boss-intro__phases li { display: grid; gap: 2px; padding: 6px 4px; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl); background: var(--g-stone); font: 600 12px/1.25 var(--g-font-body); }
    .sdq-boss-intro__phases b { font: 700 15px var(--g-font-mono); color: var(--g-warn); }
    .sdq-boss-intro__phases li:last-child b { color: var(--g-hot); }
    .sdq-boss-intro__rule { margin: 0; color: var(--g-ash); font-size: 13px; }
    .sdq-boss-intro__go, .sdq-boss-end__btn { justify-self: center; min-height: var(--g-touch); padding: 0 20px; border: 0; border-radius: var(--g-r-ctl); background: var(--g-parchment); color: var(--g-ink); font: 700 15px var(--g-font-body); cursor: pointer; }
    .sdq-boss-intro__go:focus-visible, .sdq-boss-end__btn:focus-visible { outline: none; box-shadow: var(--g-focus); }
    @keyframes sdq-boss-rise { from { opacity: 0; transform: translate(-50%, -46%) scale(0.96); } to { opacity: 1; transform: translate(-50%, -50%); } }
    .sdq-boss-intro:not([data-still="true"]) { animation: sdq-boss-rise 420ms var(--g-ease); }
    .sdq-boss-end { position: fixed; z-index: 60; left: 50%; bottom: calc(76px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); width: min(480px, calc(100vw - 24px)); box-sizing: border-box; display: grid; gap: 8px; padding: 14px 16px; background: var(--g-crypt); border: 1px solid var(--g-rare); border-radius: var(--g-r-panel); box-shadow: var(--g-float); color: var(--g-bone); font: 400 14px/1.45 var(--g-font-body); }
    .sdq-boss-end[data-result="lost"] { border-color: var(--g-hot); }
    .sdq-boss-end__title { margin: 0; font: 700 24px/1.1 var(--g-font-display); color: var(--g-rare); }
    .sdq-boss-end[data-result="lost"] .sdq-boss-end__title { color: var(--g-hot); }
    .sdq-boss-end__body { margin: 0; color: var(--g-ash); }
    .sdq-boss-end__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
    .sdq-boss-end__btn--quiet { background: none; color: var(--g-bone); border: 1px solid var(--g-line-rune); }
    @keyframes sdq-boss-end-in { from { opacity: 0; transform: translate(-50%, 12px); } to { opacity: 1; transform: translate(-50%, 0); } }
    .sdq-boss-end:not([data-still="true"]) { animation: sdq-boss-end-in 300ms var(--g-ease); }
    @media ${MQ.portrait} {
      .sdq-boss-bar { left: 8px; right: 8px; top: calc(var(--cv-top, 52px) + var(--cv-hud, 0px) + 6px); padding: 6px 10px 8px; }
      .sdq-boss-bar__name { font-size: 17px; }
      .sdq-boss-intro__name { font-size: 38px; }
      .sdq-boss-intro__phases { grid-template-columns: repeat(2, 1fr); }
      .sdq-boss-end { bottom: calc(var(--cv-dock, 0px) + var(--cv-tabbar, 0px) + 12px + env(safe-area-inset-bottom, 0px)); }
      .sdq-boss-end__actions > .sdq-boss-end__btn { flex: 1 1 0; min-width: max-content; padding: 0 12px; }
      .sdq-boss-end__actions > [data-testid="boss-finish"] { flex-basis: 100%; }
    }
    @media ${MQ.landscape} {
      .sdq-boss-bar { top: calc(var(--cv-top, 44px) + var(--cv-hud, 0px) + 4px); right: auto; width: min(380px, calc(100vw - var(--cv-left, 0px) - var(--cv-right, 0px) - 24px)); margin: 0; padding: 4px 10px 6px; gap: 2px; }
      .sdq-boss-bar__phase { font-size: 12px; }
      html.sdq-boss-on .sdq-goal-toast { margin-top: 76px; }
      .sdq-boss-bar__name { font-size: 16px; }
      .sdq-boss-intro { gap: 6px; padding: 12px 16px; width: min(560px, calc(100vw - 24px)); }
      .sdq-boss-intro__name { font-size: 32px; }
      .sdq-boss-intro__phases { grid-template-columns: repeat(4, 1fr); }
      .sdq-boss-end { bottom: calc(12px + env(safe-area-inset-bottom, 0px)); }
    }
    html[data-reduce-motion] .sdq-boss-bar, html[data-reduce-motion] .sdq-boss-intro, html[data-reduce-motion] .sdq-boss-end, html[data-reduce-motion] .sdq-boss-bar__fill { animation: none; transition: none; }
    @media (prefers-reduced-motion: reduce) { .sdq-boss-bar, .sdq-boss-intro, .sdq-boss-end, .sdq-boss-bar__fill { animation: none; transition: none; } }
    .sdq-boss-bar[data-still="true"] .sdq-boss-bar__fill { transition: none; }
  `;
  document.head.append(style);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, testId?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (testId) node.setAttribute('data-testid', testId);
  return node;
}

/** Black Friday on screen (AD-117): the entrance card, the boss health bar on top and the end card. */
export function mountBossHud(host: HTMLElement, options: BossHudOptions): BossHud {
  injectStyles();
  const { encounter } = options;
  const name = (): string => encounter.name[getLocale()];
  const phaseName = (i: number): string => encounter.phases[i]!.name[getLocale()];

  const bar = el('section', 'sdq-boss-bar', 'boss-bar');
  bar.setAttribute('data-canvas-occluder', '');
  bar.hidden = true;
  const head = el('div', 'sdq-boss-bar__head');
  const badge = el('span', 'sdq-boss-bar__badge');
  const barName = el('span', 'sdq-boss-bar__name');
  const phase = el('span', 'sdq-boss-bar__phase', 'boss-phase');
  head.append(badge, barName, phase);
  const meter = el('div', 'sdq-boss-bar__meter', 'boss-hp');
  meter.setAttribute('role', 'meter');
  meter.setAttribute('aria-valuemin', '0');
  meter.setAttribute('aria-valuemax', '100');
  const fill = el('span', 'sdq-boss-bar__fill');
  meter.append(fill);
  const total = bossTotalTraffic(encounter);
  let run = 0;
  for (const p of encounter.phases.slice(0, -1)) {
    run += p.multiplier * p.durationSec;
    const tick = el('span', 'sdq-boss-bar__tick');
    tick.style.left = `${100 - (run / total) * 100}%`;
    tick.setAttribute('aria-hidden', 'true');
    meter.append(tick);
  }
  const foot = el('div', 'sdq-boss-bar__foot');
  const hpText = el('span', 'sdq-boss-bar__hp');
  const warn = el('span', 'sdq-boss-bar__warn', 'boss-warning');
  const strain = el('span', 'sdq-boss-bar__strain', 'boss-strain');
  foot.append(hpText, warn, strain);
  bar.append(head, meter, foot);

  const intro = el('section', 'sdq-boss-intro', 'boss-intro');
  intro.hidden = true;
  intro.setAttribute('role', 'dialog');
  intro.setAttribute('aria-modal', 'false');
  const kicker = el('p', 'sdq-boss-intro__kicker');
  const introName = el('h2', 'sdq-boss-intro__name');
  introName.id = 'sdq-boss-intro-name';
  intro.setAttribute('aria-labelledby', introName.id);
  const epithet = el('p', 'sdq-boss-intro__epithet');
  const phases = el('ol', 'sdq-boss-intro__phases');
  const rule = el('p', 'sdq-boss-intro__rule');
  const go = el('button', 'sdq-boss-intro__go', 'boss-intro-go');
  go.type = 'button';
  intro.append(kicker, introName, epithet, phases, rule, go);

  const end = el('section', 'sdq-boss-end', 'boss-end');
  end.hidden = true;
  end.setAttribute('role', 'status');
  const endTitle = el('h2', 'sdq-boss-end__title');
  const endBody = el('p', 'sdq-boss-end__body');
  const actions = el('div', 'sdq-boss-end__actions');
  const retry = el('button', 'sdq-boss-end__btn', 'boss-retry');
  retry.type = 'button';
  const close = el('button', 'sdq-boss-end__btn sdq-boss-end__btn--quiet', 'boss-end-close');
  close.type = 'button';
  const finish = el('button', 'sdq-boss-end__btn', 'boss-finish');
  finish.type = 'button';
  actions.append(retry, close);
  end.append(endTitle, endBody, actions);

  host.append(bar, intro, end);

  let releaseIntro: () => void = () => undefined;
  const syncRoot = (): void => {
    document.documentElement.classList.toggle('sdq-boss-on', !bar.hidden);
  };
  const hideIntro = (): void => {
    releaseIntro();
    releaseIntro = () => undefined;
    intro.hidden = true;
  };
  go.addEventListener('click', hideIntro);
  retry.addEventListener('click', () => {
    end.hidden = true;
    options.onRetry();
  });
  close.addEventListener('click', () => {
    end.hidden = true;
    options.onClose();
  });
  finish.addEventListener('click', () => {
    end.hidden = true;
    options.onFinish?.();
  });

  const fillIntro = (): void => {
    kicker.textContent = t('boss.intro.kicker');
    introName.textContent = name();
    epithet.textContent = encounter.epithet[getLocale()];
    phases.replaceChildren(
      ...encounter.phases.map((p, i) => {
        const li = document.createElement('li');
        const mult = document.createElement('b');
        mult.textContent = formatMultiplier(p.multiplier);
        const label = document.createElement('span');
        label.textContent = `${i + 1}. ${p.name[getLocale()]}`;
        li.append(mult, label);
        return li;
      }),
    );
    rule.textContent = tReplace('boss.intro.rule', { n: encounter.phases.length, s: encounter.breakAfterSec });
    go.textContent = t('boss.intro.go');
  };

  const renderEnd = (view: BossView): void => {
    const won = view.status === 'won';
    end.dataset.result = won ? 'won' : 'lost';
    end.dataset.still = String(options.still());
    const last = encounter.phases[encounter.phases.length - 1]!;
    endTitle.textContent = tReplace(won ? 'boss.won.title' : 'boss.lost.title', { name: name() });
    endBody.textContent = won
      ? tReplace('boss.won.body', { mult: formatMultiplier(last.multiplier) })
      : tReplace(view.breaker ? 'boss.lost.body' : 'boss.lost.bodyNoLabel', {
          label: view.breaker ?? '',
          n: view.phaseIndex + 1,
          phase: phaseName(view.phaseIndex),
          mult: formatMultiplier(view.multiplier),
        });
    retry.textContent = t('boss.retry');
    close.textContent = t('boss.close');
    finish.textContent = t('boss.finish');
    if (won && options.onFinish) actions.prepend(finish);
    else finish.remove();
    retry.className = won && options.onFinish ? 'sdq-boss-end__btn sdq-boss-end__btn--quiet' : 'sdq-boss-end__btn';
    end.hidden = false;
  };

  return {
    showIntro() {
      for (const id of STALE_CARDS) document.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)?.click();
      fillIntro();
      intro.dataset.still = String(options.still());
      intro.hidden = false;
      releaseIntro();
      releaseIntro = closeOnEscape(intro, hideIntro);
    },
    hideIntro,
    render(view) {
      if (view.status === 'idle') {
        bar.hidden = true;
        syncRoot();
        return;
      }
      end.hidden = true;
      const pct = Math.round(view.hp * 100);
      bar.hidden = false;
      bar.dataset.status = view.status;
      bar.dataset.still = String(options.still());
      bar.dataset.warning = String(view.warning != null);
      bar.dataset.strain = String(view.strain > 0);
      badge.textContent = t('boss.badge');
      barName.textContent = name();
      phase.textContent = tReplace('boss.phase', {
        n: view.phaseIndex + 1,
        total: encounter.phases.length,
        name: phaseName(view.phaseIndex),
        mult: formatMultiplier(view.multiplier),
      });
      fill.style.width = `${pct}%`;
      meter.setAttribute('aria-valuenow', String(pct));
      meter.setAttribute('aria-valuetext', tReplace('boss.hpAria', { name: name(), pct }));
      meter.setAttribute('aria-label', t('boss.hp'));
      hpText.textContent = tReplace('boss.hpText', { pct });
      warn.hidden = view.warning == null;
      warn.textContent = view.warning
        ? tReplace('boss.warning', { s: view.warning.inSec, mult: formatMultiplier(encounter.phases[view.warning.index]!.multiplier) })
        : '';
      strain.hidden = view.strain === 0;
      strain.textContent =
        view.strain === 0 ? '' : tReplace(view.breaker ? 'boss.strain' : 'boss.strainNoLabel', { label: view.breaker ?? '', s: view.strain, of: encounter.breakAfterSec });
      if (view.status !== 'fighting') {
        bar.hidden = true;
        renderEnd(view);
      }
      syncRoot();
    },
    hide() {
      bar.hidden = true;
      syncRoot();
      hideIntro();
    },
    dismiss() {
      end.hidden = true;
      hideIntro();
    },
    destroy() {
      hideIntro();
      document.documentElement.classList.remove('sdq-boss-on');
      bar.remove();
      intro.remove();
      end.remove();
    },
  };
}
