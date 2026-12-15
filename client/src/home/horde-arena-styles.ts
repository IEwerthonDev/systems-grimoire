const STYLE_ID = 'sdq-arena-styles';

export function injectArenaStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .sdq-arena {
      position: relative; display: grid; grid-template-columns: minmax(300px, 0.85fr) minmax(0, 1.3fr); grid-template-rows: 1fr auto; grid-template-areas: 'copy scene' 'cap scene'; gap: 0;
      min-height: 360px; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel); overflow: hidden; isolation: isolate;
      background:
        radial-gradient(120% 90% at 78% 60%, color-mix(in srgb, var(--g-arcane-fill) 30%, transparent), transparent 62%),
        linear-gradient(180deg, var(--g-crypt), var(--g-abyss));
    }
    .sdq-arena__copy { grid-area: copy; position: relative; z-index: 2; display: flex; flex-direction: column; justify-content: center; gap: 12px; padding: 28px 28px 24px; min-width: 0; }
    .sdq-arena__copy .sdq-library__titlebar { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
    .sdq-arena__hook { margin: 0; font: 500 18px/1.35 var(--g-font-body); color: var(--g-bone); max-width: 40ch; }
    .sdq-arena__copy .sdq-library__subtitle { margin: 0; font-size: 15px; max-width: 46ch; }
    .sdq-arena__ctas { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 4px; }
    .sdq-arena__ctas .sdq-btn { min-height: var(--g-touch); display: inline-flex; align-items: center; gap: 8px; }
    .sdq-arena__ctas .sdq-btn svg { width: 18px; height: 18px; flex: none; }
    .sdq-arena__play { min-height: 56px !important; padding: 0 22px; font-size: 18px; flex-direction: column; align-items: flex-start !important; justify-content: center; gap: 0 !important; text-align: left; }
    .sdq-arena__play small { font: 600 13px/1.2 var(--g-font-body); opacity: 0.8; }
    .sdq-arena__caption { grid-area: cap; position: relative; z-index: 2; padding: 0 28px 22px; margin: 0; font: 500 13px/1.4 var(--g-font-mono); color: var(--g-ash); }
    .sdq-arena__line { display: block; min-height: 1.4em; }
    .sdq-arena__line > * { white-space: nowrap; }
    .sdq-arena__caption b { font: 700 13px var(--g-font-body); color: var(--g-bone); }
    .sdq-arena__caption .sdq-library__kind { font: 700 13px var(--g-font-body); }
    .sdq-arena__status[data-tone="hot"] { color: var(--g-hot); }
    .sdq-arena__status[data-tone="ok"] { color: var(--g-ok); }

    .sdq-arena__scene { grid-area: scene; position: relative; min-height: 0; overflow: hidden; contain: strict; }
    .sdq-arena__scene::before {
      content: ""; position: absolute; inset: 0; pointer-events: none; opacity: 0.35;
      background-image: linear-gradient(var(--g-line-iron) 1px, transparent 1px), linear-gradient(90deg, var(--g-line-iron) 1px, transparent 1px);
      background-size: 32px 32px; mask-image: radial-gradient(80% 80% at 60% 55%, black, transparent);
    }
    .sdq-arena__horde, .sdq-arena__fx { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    .sdq-arena__fx { z-index: 3; }
    .sdq-arena__world { position: absolute; left: 0; top: 0; transform-origin: 0 0; z-index: 2; }
    .sdq-arena__edges { position: absolute; left: 0; top: 0; overflow: visible; }
    .sdq-arena__edge { fill: none; stroke: var(--g-line-rune); stroke-width: 1.6; }
    .sdq-arena__edge[data-hot="true"] { stroke: var(--g-hot); }
    .sdq-arena__packet { fill: var(--g-arcane-hi); }
    .sdq-arena__grunt { fill: var(--g-arcane); }
    .sdq-arena__grunt[data-surge="true"] { fill: color-mix(in srgb, var(--g-hot) 70%, var(--g-arcane)); }
    .sdq-arena__card {
      --rc: var(--g-normal);
      position: absolute; width: 128px; height: 46px; box-sizing: border-box; display: grid; grid-template-columns: 26px minmax(0, 1fr); grid-template-rows: 1fr auto;
      column-gap: 7px; align-items: center; padding: 5px 8px 6px; background: var(--g-stone); border-radius: var(--g-r-panel);
      border: 1px solid color-mix(in srgb, var(--rc) 50%, var(--g-line-iron)); color: var(--g-bone);
      transition: box-shadow 0.4s, border-color 0.4s;
    }
    .sdq-arena__card[data-rarity="magic"] { --rc: var(--g-magic); }
    .sdq-arena__card[data-rarity="rare"] { --rc: var(--g-rare); }
    .sdq-arena__card[data-rarity="unique"] { --rc: var(--g-unique); }
    .sdq-arena__card[data-source="true"] { grid-template-rows: 1fr; }
    .sdq-arena__card[data-tone="warn"] { border-color: var(--g-warn); box-shadow: 0 0 14px color-mix(in srgb, var(--g-warn) calc(35% * var(--g-glow, 1)), transparent); }
    .sdq-arena__card[data-tone="hot"] { border-color: var(--g-hot); background: var(--g-hot-night); box-shadow: 0 0 22px color-mix(in srgb, var(--g-hot) calc(55% * var(--g-glow, 1)), transparent); }
    .sdq-arena__rune { grid-row: 1 / -1; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; background: var(--g-abyss); color: var(--rc); border: 1px solid color-mix(in srgb, var(--rc) 55%, transparent); }
    .sdq-arena__rune-icon { width: 16px; height: 16px; }
    .sdq-arena__name {
      font: 600 var(--arena-name, 13px)/1.1 var(--g-font-body); color: var(--rc); min-width: 0; overflow: hidden; overflow-wrap: normal; hyphens: none;
      display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
    }
    .sdq-arena__hp { position: relative; height: 6px; border-radius: 3px; background: var(--g-abyss); border: 1px solid var(--g-line-iron); overflow: hidden; }
    .sdq-arena__hp i { position: absolute; inset: 0 auto 0 0; width: 100%; background: var(--g-ok); }
    .sdq-arena__card[data-tone="warn"] .sdq-arena__hp i { background: var(--g-warn); }
    .sdq-arena__card[data-tone="hot"] .sdq-arena__hp i { background: var(--g-hot); }
    .sdq-arena__world[data-compact="true"] .sdq-arena__card { grid-template-columns: 24px minmax(0, 1fr); column-gap: 5px; padding: 5px 4px 6px; }
    .sdq-arena__world[data-compact="true"] .sdq-arena__rune { width: 24px; height: 24px; }
    .sdq-arena__float { position: absolute; margin-top: -6px; font: 700 15px/1 var(--g-font-mono); color: var(--g-hot); white-space: nowrap; opacity: 0; text-shadow: 0 1px 0 var(--g-abyss); }
    html:not([data-reduce-motion]) .sdq-arena__scene[data-state="live"] .sdq-arena__card[data-tone="hot"] { animation: sdq-arena-heat 1.2s ease-in-out infinite alternate; }
    @keyframes sdq-arena-heat { to { box-shadow: 0 0 34px color-mix(in srgb, var(--g-hot) calc(75% * var(--g-glow, 1)), transparent); } }
    .sdq-arena__scene:not([data-state="live"]) .sdq-arena__card { transition: none; }
    @media (prefers-reduced-motion: reduce) { .sdq-arena__card { transition: none; animation: none !important; } }

    @media (max-width: 900px) {
      .sdq-arena { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto; grid-template-areas: 'copy' 'scene' 'cap'; min-height: 0; }
      .sdq-arena__copy { padding: 20px 18px 8px; }
      .sdq-arena__scene { height: 240px; }
      .sdq-arena__caption { padding: 0 18px 14px; }
    }
    @media (max-width: 600px) and (min-height: 501px) {
      .sdq-arena__copy { gap: 10px; padding: 16px 14px 4px; }
      .sdq-arena__hook { font-size: 16px; }
      .sdq-arena__copy .sdq-library__subtitle { display: none; }
      .sdq-arena__ctas .sdq-btn { flex: 1 1 auto; justify-content: center; }
      .sdq-arena__play { flex: 1 1 100% !important; }
      .sdq-arena__scene { height: 380px; }
      .sdq-arena__caption { padding: 0 14px 12px; }
    }
    @media (orientation: landscape) and (max-height: 500px) {
      .sdq-arena { grid-template-columns: minmax(270px, 0.8fr) minmax(0, 1.2fr); grid-template-rows: 1fr auto; grid-template-areas: 'copy scene' 'cap scene'; min-height: 0; }
      .sdq-arena__copy { padding: 14px 16px; gap: 8px; }
      .sdq-arena__hook { font-size: 15px; }
      .sdq-arena__copy .sdq-library__subtitle { display: none; }
      .sdq-arena__play { min-height: 48px !important; font-size: 16px; }
      .sdq-arena__scene { height: auto; min-height: 220px; }
      .sdq-arena__caption { padding: 0 16px 12px; }
    }
  `;
  document.head.append(style);
}
