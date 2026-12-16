import { getLocale, LOCALE_CHANGE_EVENT, setLocale, type Locale } from '../i18n/locale';
import { t } from '../i18n/t';
import { GRID_MODES, loadPreferences, setAmbientEnabled, setSoundEnabled, setSoundVolume, TEXT_SCALES, type UserPreferences } from '../storage/preferences';
import { AMBIENT_PREFS_EVENT } from '../audio/ambient';
import { playSfx } from '../audio/sfx';
import {
  cvdStatesChoice,
  effectivePalette,
  PALETTE_CHANGE_EVENT,
  previewPalette,
  setCvdStates,
  setFollowSystem,
  setGlow,
  setGrid,
  setPalette,
  setTextScale,
  surprisePalette,
} from '../theme/palette-preference';
import { createPaletteSample, PALETTE_SAMPLE_CSS, paintPaletteSample } from '../theme/palette-sample';
import { PALETTE_GROUPS, PALETTE_IDS, PALETTES, type PaletteId } from '../theme/palettes';
import { fxQualityChoice, isReducedMotion, MOTION_CHANGE_EVENT, setFxQuality, setReduceMotion, type FxQualityChoice } from '../vfx/motion';

export interface SettingsPanelCallbacks {
  onSoundChange?: (preferences: UserPreferences) => void;
  onMotionChange?: (reduce: boolean) => void;
  onLocaleChange?: (locale: Locale) => void;
  storage?: Storage;
  /** When set, the open button is mounted here instead of fixed FAB. */
  anchor?: HTMLElement;
}

export interface SettingsPanel {
  root: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  setVisible(visible: boolean): void;
  /** Tira o painel e os ouvintes globais (idioma, movimento, paleta). */
  destroy(): void;
}

function injectSettingsStyles(): void {
  if (document.getElementById('sdq-settings-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-settings-styles';
  style.textContent = `
    .sdq-settings-fab {
      position: fixed;
      top: 12px;
      right: 12px;
      z-index: 60;
      border: 1px solid var(--sdq-hover-bg);
      background: var(--sdq-bg);
      color: var(--sdq-text);
      border-radius: var(--sdq-radius-sm);
      padding: 8px 12px;
      cursor: pointer;
      font: 600 13px var(--sdq-font);
    }
    @media (max-width: 768px) {
      .sdq-settings-fab {
        top: calc(6px + env(safe-area-inset-top, 0px));
        right: 10px;
        padding: 6px 10px;
        font-size: 13px;
        border-radius: var(--sdq-radius);
        border-color: var(--sdq-border-strong);
        background: var(--sdq-bg-elevated);
      }
    }
    .sdq-settings-btn--in-header {
      position: static;
      flex-shrink: 0;
      min-height: 36px;
      padding: 6px 12px;
      border: 1px solid var(--sdq-border);
      background: var(--sdq-bg-elevated);
      color: var(--sdq-text-muted);
      border-radius: var(--sdq-radius-sm);
      font: 500 13px var(--sdq-font);
      cursor: pointer;
      touch-action: manipulation;
    }
    .sdq-settings-btn--in-header:hover {
      color: var(--sdq-text);
      border-color: var(--sdq-border-strong);
    }
    .sdq-settings-panel {
      position: fixed;
      top: 52px;
      right: 12px;
      z-index: 61;
      width: min(320px, calc(100vw - 24px));
      background: var(--sdq-bg);
      border: 1px solid var(--sdq-hover-bg);
      border-radius: var(--sdq-radius);
      padding: 14px;
      color: var(--sdq-text);
      font: 14px system-ui, sans-serif;
      box-shadow: var(--sdq-shadow);
    }
    .sdq-settings-panel--anchored {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
      left: auto;
    }
    .sdq-settings-panel[hidden] { display: none !important; }
    .sdq-settings-root[hidden] { display: none !important; }
    .sdq-settings-panel__volume { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
    .sdq-settings-panel__volume input { width: 120px; min-height: 32px; }
    .sdq-settings-panel__volume output { min-width: 4ch; text-align: right; font: 600 13px var(--g-font-mono); }
    .sdq-settings-panel__row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 10px;
      min-height: 36px;
    }
    .sdq-settings-panel__row:last-child { margin-bottom: 0; }
    .sdq-settings-panel__row input[type="checkbox"] { width: 20px; height: 20px; flex: none; accent-color: var(--g-arcane); }
    .sdq-settings-panel { max-height: calc(100dvh - 72px); overflow-y: auto; }
    .sdq-settings-palette { border: 0; margin: 0 0 10px; padding: 0; min-width: 0; }
    .sdq-settings-palette legend { padding: 0; margin-bottom: 6px; font-weight: 600; }
    .sdq-settings-palette__tools { display: flex; gap: 8px; margin-bottom: 8px; }
    .sdq-settings-palette__search {
      flex: 1; min-width: 0; min-height: 36px; padding: 4px 8px; box-sizing: border-box; border-radius: var(--g-r-ctl);
      border: 1px solid var(--g-line-rune); background: var(--g-crypt); color: var(--g-bone); font: 500 14px var(--g-font-body);
    }
    .sdq-settings-palette__search::placeholder { color: var(--g-dust); }
    .sdq-settings-palette__surprise {
      flex: none; min-height: 36px; padding: 4px 10px; border-radius: var(--g-r-ctl); cursor: pointer;
      border: 1px solid var(--g-line-rune); background: var(--g-stone); color: var(--g-bone); font: 600 13px var(--g-font-body);
    }
    .sdq-settings-palette__surprise:hover { border-color: var(--g-arcane-hi); }
    .sdq-settings-palette__surprise:focus-visible, .sdq-settings-palette__search:focus-visible { outline: none; box-shadow: var(--g-focus); }
    .sdq-settings-palette__scroll { max-height: min(340px, 46dvh); overflow-y: auto; overscroll-behavior: contain; padding: 2px; margin: 0 -2px; }
    .sdq-settings-palette__group { margin: 0 0 8px; }
    .sdq-settings-palette__group[hidden] { display: none; }
    .sdq-settings-palette__group-title { margin: 0 0 4px; font: 600 12px var(--g-font-body); letter-spacing: .04em; text-transform: uppercase; color: var(--g-ash); }
    .sdq-settings-palette__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(124px, 1fr)); gap: 8px; }
    .sdq-settings-palette__empty { margin: 4px 0 8px; }
    .sdq-palette-card[hidden] { display: none; }
    .sdq-settings-system { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: -4px 0 10px; }
    .sdq-settings-system[hidden] { display: none; }
    .sdq-settings-system label { display: grid; gap: 2px; font-size: 13px; color: var(--sdq-text-muted); min-width: 0; }
    .sdq-settings-system select {
      min-height: 36px; padding: 4px 8px; border-radius: var(--sdq-radius-sm); border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-elevated); color: var(--sdq-text); font: 500 14px var(--sdq-font); min-width: 0;
    }
    @media (max-width: 768px), (pointer: coarse) {
      .sdq-settings-panel .sdq-settings-panel__row select, .sdq-settings-panel .sdq-settings-system select,
      .sdq-settings-panel .sdq-settings-palette__search, .sdq-settings-panel .sdq-settings-palette__surprise { min-height: 44px; }
      .sdq-settings-panel .sdq-settings-panel__row { min-height: 44px; }
      .sdq-settings-panel .sdq-settings-panel__row input[type="checkbox"] { width: 24px; height: 24px; }
      .sdq-settings-panel .sdq-settings-panel__row select { max-width: 52%; }
    }
    .sdq-palette-card {
      position: relative; display: grid; gap: 6px; padding: 6px; min-height: 44px; cursor: pointer;
      border: 1px solid var(--g-line-iron); border-radius: var(--g-r-panel); background: var(--g-crypt);
      transition: border-color 150ms var(--g-ease), background-color 150ms var(--g-ease);
    }
    .sdq-palette-card:hover { border-color: var(--g-arcane-hi); background: var(--g-stone-hi); }
    .sdq-palette-card:has(input:checked) { border-color: var(--g-arcane); background: var(--g-arcane-night); }
    .sdq-palette-card:has(input:focus-visible) { box-shadow: var(--g-focus); }
    .sdq-palette-card input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }
    .sdq-palette-card__name { font: 600 13px var(--g-font-body); color: var(--g-bone); }
    .sdq-palette-card:has(input:checked) .sdq-palette-card__name::after { content: ' ✓'; color: var(--g-arcane); }
    ${PALETTE_SAMPLE_CSS}
    .sdq-settings-palette__hint { margin: 6px 0 0; }
    @media (prefers-reduced-motion: reduce) { .sdq-palette-card { transition: none; } }
    html[data-reduce-motion] .sdq-palette-card { transition: none; }
    .sdq-settings-panel__text { display: grid; gap: 2px; min-width: 0; }
    .sdq-settings-panel__hint { font-size: 13px; line-height: 1.35; color: var(--sdq-text-muted); }
    .sdq-settings-panel__row select {
      min-height: 36px; padding: 4px 8px; border-radius: var(--sdq-radius-sm); border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-elevated); color: var(--sdq-text); font: 500 14px var(--sdq-font);
    }
  `;
  document.head.appendChild(style);
}

export function mountSettingsPanel(
  parent: HTMLElement,
  callbacks: SettingsPanelCallbacks,
): SettingsPanel {
  injectSettingsStyles();
  const storage = callbacks.storage;
  const inline = Boolean(callbacks.anchor);

  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = inline ? 'sdq-settings-btn--in-header' : 'sdq-settings-fab';
  openBtn.setAttribute('data-testid', 'settings-open');
  openBtn.textContent = t('settings.title');
  openBtn.id = 'sdq-settings-open';

  const panel = document.createElement('div');
  panel.className = inline ? 'sdq-settings-panel sdq-settings-panel--anchored' : 'sdq-settings-panel';
  panel.setAttribute('data-testid', 'settings-panel');
  panel.hidden = true;
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-labelledby', openBtn.id);

  const soundRow = document.createElement('div');
  soundRow.className = 'sdq-settings-panel__row';
  const soundLabel = document.createElement('label');
  soundLabel.htmlFor = 'sdq-sound-toggle';
  soundLabel.textContent = t('settings.sound');
  const soundToggle = document.createElement('input');
  soundToggle.type = 'checkbox';
  soundToggle.id = 'sdq-sound-toggle';
  soundToggle.setAttribute('data-testid', 'settings-sound-toggle');
  soundToggle.checked = loadPreferences(storage).soundEnabled;
  soundRow.append(soundLabel, soundToggle);

  const volumeRow = document.createElement('div');
  volumeRow.className = 'sdq-settings-panel__row';
  const volumeLabel = document.createElement('label');
  volumeLabel.htmlFor = 'sdq-sound-volume';
  const volumeInput = document.createElement('input');
  volumeInput.type = 'range';
  volumeInput.min = '0';
  volumeInput.max = '100';
  volumeInput.step = '5';
  volumeInput.id = 'sdq-sound-volume';
  volumeInput.setAttribute('data-testid', 'settings-sound-volume');
  const volumeValue = document.createElement('output');
  volumeValue.htmlFor.add('sdq-sound-volume');
  volumeValue.setAttribute('data-testid', 'settings-sound-volume-value');
  const volumeBox = document.createElement('span');
  volumeBox.className = 'sdq-settings-panel__volume';
  volumeBox.append(volumeInput, volumeValue);
  volumeRow.append(volumeLabel, volumeBox);
  const syncVolume = (): void => {
    const prefs = loadPreferences(storage);
    volumeInput.value = String(prefs.soundVolume);
    volumeValue.textContent = `${prefs.soundVolume}%`;
    volumeInput.disabled = !prefs.soundEnabled;
    volumeInput.setAttribute('aria-valuetext', `${prefs.soundVolume}%`);
  };
  syncVolume();

  const ambientRow = document.createElement('div');
  ambientRow.className = 'sdq-settings-panel__row';
  const ambientText = document.createElement('div');
  ambientText.className = 'sdq-settings-panel__text';
  const ambientLabel = document.createElement('label');
  ambientLabel.htmlFor = 'sdq-ambient-toggle';
  const ambientHint = document.createElement('span');
  ambientHint.className = 'sdq-settings-panel__hint';
  ambientHint.id = 'sdq-ambient-hint';
  ambientText.append(ambientLabel, ambientHint);
  const ambientToggle = document.createElement('input');
  ambientToggle.type = 'checkbox';
  ambientToggle.id = 'sdq-ambient-toggle';
  ambientToggle.setAttribute('aria-describedby', ambientHint.id);
  ambientToggle.setAttribute('data-testid', 'settings-ambient-toggle');
  ambientRow.append(ambientText, ambientToggle);
  const syncAmbient = (): void => {
    const prefs = loadPreferences(storage);
    ambientToggle.checked = prefs.ambientEnabled;
    ambientToggle.disabled = !prefs.soundEnabled;
    ambientLabel.textContent = t('settings.ambient', undefined, storage);
    ambientHint.textContent = t('settings.ambientHint', undefined, storage);
  };
  syncAmbient();
  const ambientChanged = (): void => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(AMBIENT_PREFS_EVENT));
  };

  const motionRow = document.createElement('div');
  motionRow.className = 'sdq-settings-panel__row';
  const motionText = document.createElement('div');
  motionText.className = 'sdq-settings-panel__text';
  const motionLabel = document.createElement('label');
  motionLabel.htmlFor = 'sdq-motion-toggle';
  const motionHint = document.createElement('span');
  motionHint.className = 'sdq-settings-panel__hint';
  motionHint.id = 'sdq-motion-hint';
  motionText.append(motionLabel, motionHint);
  const motionToggle = document.createElement('input');
  motionToggle.type = 'checkbox';
  motionToggle.id = 'sdq-motion-toggle';
  motionToggle.setAttribute('aria-describedby', motionHint.id);
  motionToggle.setAttribute('data-testid', 'settings-motion-toggle');
  motionToggle.checked = isReducedMotion(storage);
  motionRow.append(motionText, motionToggle);

  const fxRow = document.createElement('div');
  fxRow.className = 'sdq-settings-panel__row';
  const fxLabel = document.createElement('label');
  fxLabel.htmlFor = 'sdq-fx-select';
  const fxSelect = document.createElement('select');
  fxSelect.id = 'sdq-fx-select';
  fxSelect.setAttribute('data-testid', 'settings-fx-select');
  const fxOptions = (['auto', 'high', 'medium', 'low', 'off'] as const).map((value) => {
    const option = document.createElement('option');
    option.value = value;
    fxSelect.append(option);
    return option;
  });
  fxSelect.value = fxQualityChoice(storage);
  fxRow.append(fxLabel, fxSelect);

  const localeRow = document.createElement('div');
  localeRow.className = 'sdq-settings-panel__row';
  const localeLabel = document.createElement('label');
  localeLabel.htmlFor = 'sdq-locale-select';
  const localeSelect = document.createElement('select');
  localeSelect.id = 'sdq-locale-select';
  localeSelect.setAttribute('data-testid', 'settings-locale-select');
  for (const [value, name, lang] of [['pt-BR', 'Português (Brasil)', 'pt-BR'], ['en', 'English', 'en']] as const) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = name;
    option.lang = lang;
    localeSelect.append(option);
  }
  const readLocale = (): Locale => {
    try {
      return getLocale(storage);
    } catch {
      return 'pt-BR';
    }
  };
  localeSelect.value = readLocale();
  localeRow.append(localeLabel, localeSelect);

  const paletteGroup = document.createElement('fieldset');
  paletteGroup.className = 'sdq-settings-palette';
  paletteGroup.setAttribute('role', 'radiogroup');
  paletteGroup.setAttribute('data-testid', 'settings-palette');
  const paletteLegend = document.createElement('legend');
  const paletteHint = document.createElement('p');
  paletteHint.className = 'sdq-settings-panel__hint sdq-settings-palette__hint';
  paletteHint.id = 'sdq-palette-hint';
  paletteGroup.setAttribute('aria-describedby', paletteHint.id);

  const paletteTools = document.createElement('div');
  paletteTools.className = 'sdq-settings-palette__tools';
  const paletteSearch = document.createElement('input');
  paletteSearch.type = 'search';
  paletteSearch.className = 'sdq-settings-palette__search';
  paletteSearch.setAttribute('data-testid', 'settings-palette-search');
  paletteSearch.autocomplete = 'off';
  const surpriseBtn = document.createElement('button');
  surpriseBtn.type = 'button';
  surpriseBtn.className = 'sdq-settings-palette__surprise';
  surpriseBtn.setAttribute('data-testid', 'settings-palette-surprise');
  paletteTools.append(paletteSearch, surpriseBtn);

  const paletteScroll = document.createElement('div');
  paletteScroll.className = 'sdq-settings-palette__scroll';
  paletteScroll.setAttribute('data-testid', 'settings-palette-scroll');
  const paletteEmpty = document.createElement('p');
  paletteEmpty.className = 'sdq-settings-panel__hint sdq-settings-palette__empty';
  paletteEmpty.hidden = true;
  paletteEmpty.setAttribute('role', 'status');

  const makeCard = (id: PaletteId) => {
    const card = document.createElement('label');
    card.className = 'sdq-palette-card';
    card.setAttribute('data-palette-option', id);
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'sdq-palette';
    input.value = id;
    input.setAttribute('data-testid', `settings-palette-${id}`);
    const sample = createPaletteSample();
    const name = document.createElement('span');
    name.className = 'sdq-palette-card__name';
    card.append(input, sample, name);
    return { id, card, input, sample, name };
  };
  const paletteCards: ReturnType<typeof makeCard>[] = [];
  const paletteSections = PALETTE_GROUPS.map((group) => {
    const section = document.createElement('div');
    section.className = 'sdq-settings-palette__group';
    section.setAttribute('data-palette-group', group);
    const heading = document.createElement('p');
    heading.className = 'sdq-settings-palette__group-title';
    heading.id = `sdq-palette-group-${group}`;
    const grid = document.createElement('div');
    grid.className = 'sdq-settings-palette__grid';
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-labelledby', heading.id);
    for (const id of PALETTE_IDS.filter((p) => PALETTES[p].group === group)) {
      const c = makeCard(id);
      paletteCards.push(c);
      grid.append(c.card);
    }
    section.append(heading, grid);
    paletteScroll.append(section);
    return { group, section, heading };
  });
  paletteScroll.append(paletteEmpty);
  paletteGroup.append(paletteLegend, paletteTools, paletteScroll, paletteHint);

  /* "Seguir o sistema": liga e mostra a escolha da escura e da clara. */
  const systemRow = document.createElement('div');
  systemRow.className = 'sdq-settings-panel__row';
  const systemText = document.createElement('div');
  systemText.className = 'sdq-settings-panel__text';
  const systemLabel = document.createElement('label');
  systemLabel.htmlFor = 'sdq-system-toggle';
  const systemHint = document.createElement('span');
  systemHint.className = 'sdq-settings-panel__hint';
  systemHint.id = 'sdq-system-hint';
  systemText.append(systemLabel, systemHint);
  const systemToggle = document.createElement('input');
  systemToggle.type = 'checkbox';
  systemToggle.id = 'sdq-system-toggle';
  systemToggle.setAttribute('aria-describedby', systemHint.id);
  systemToggle.setAttribute('data-testid', 'settings-system-toggle');
  systemRow.append(systemText, systemToggle);
  const systemPair = document.createElement('div');
  systemPair.className = 'sdq-settings-system';
  systemPair.setAttribute('data-testid', 'settings-system-pair');
  const schemeSelect = (scheme: 'dark' | 'light') => {
    const label = document.createElement('label');
    const caption = document.createElement('span');
    const select = document.createElement('select');
    select.setAttribute('data-testid', `settings-system-${scheme}`);
    const options = PALETTE_IDS.filter((id) => PALETTES[id].scheme === scheme).map((id) => {
      const option = document.createElement('option');
      option.value = id;
      select.append(option);
      return option;
    });
    label.append(caption, select);
    systemPair.append(label);
    return { caption, select, options };
  };
  const systemDark = schemeSelect('dark');
  const systemLight = schemeSelect('light');

  /* Selects curtos de exibição: brilho, tamanho do texto, grade. */
  const choiceRow = <V extends string | number>(key: string, values: readonly V[], hint: boolean) => {
    const row = document.createElement('div');
    row.className = 'sdq-settings-panel__row';
    const text = document.createElement('div');
    text.className = 'sdq-settings-panel__text';
    const label = document.createElement('label');
    label.htmlFor = `sdq-${key}-select`;
    text.append(label);
    const hintEl = document.createElement('span');
    if (hint) {
      hintEl.className = 'sdq-settings-panel__hint';
      hintEl.id = `sdq-${key}-hint`;
      text.append(hintEl);
    }
    const select = document.createElement('select');
    select.id = `sdq-${key}-select`;
    select.setAttribute('data-testid', `settings-${key}-select`);
    if (hint) select.setAttribute('aria-describedby', hintEl.id);
    const options = values.map((value) => {
      const option = document.createElement('option');
      option.value = String(value);
      select.append(option);
      return option;
    });
    row.append(text, select);
    return { row, label, hintEl, select, options };
  };
  const glowRow = choiceRow('glow', ['normal', 'soft'] as const, true);
  const textRow = choiceRow('text-scale', TEXT_SCALES, true);
  const gridRow = choiceRow('grid', GRID_MODES, false);

  const cvdRow = document.createElement('div');
  cvdRow.className = 'sdq-settings-panel__row';
  const cvdText = document.createElement('div');
  cvdText.className = 'sdq-settings-panel__text';
  const cvdLabel = document.createElement('label');
  cvdLabel.htmlFor = 'sdq-cvd-toggle';
  const cvdHint = document.createElement('span');
  cvdHint.className = 'sdq-settings-panel__hint';
  cvdHint.id = 'sdq-cvd-hint';
  cvdText.append(cvdLabel, cvdHint);
  const cvdToggle = document.createElement('input');
  cvdToggle.type = 'checkbox';
  cvdToggle.id = 'sdq-cvd-toggle';
  cvdToggle.setAttribute('aria-describedby', cvdHint.id);
  cvdToggle.setAttribute('data-testid', 'settings-cvd-toggle');
  cvdRow.append(cvdText, cvdToggle);

  /* Cada amostra pinta com as cores da própria paleta (de palettes.ts), não com as da página. */
  const syncPalette = (): void => {
    const current = effectivePalette(storage);
    const cvd = cvdStatesChoice(storage);
    const prefs = loadPreferences(storage);
    cvdToggle.checked = cvd;
    for (const card of paletteCards) {
      card.input.checked = card.id === current;
      paintPaletteSample(card.sample, card.id, cvd);
    }
    paletteHint.textContent = t(`settings.palette.${current}.hint`, undefined, storage);
    systemToggle.checked = prefs.paletteMode === 'system';
    systemPair.hidden = !systemToggle.checked;
    systemDark.select.value = prefs.systemDark;
    systemLight.select.value = prefs.systemLight;
    glowRow.select.value = prefs.glow;
    textRow.select.value = String(prefs.textScale);
    gridRow.select.value = prefs.grid;
  };

  /* Busca pelo nome no idioma da tela e pelo id, sem acento nem caixa. */
  const fold = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const filterPalettes = (): void => {
    const q = fold(paletteSearch.value.trim());
    for (const card of paletteCards) card.card.hidden = q !== '' && !fold(`${card.name.textContent ?? ''} ${card.id}`).includes(q);
    for (const section of paletteSections) section.section.hidden = !paletteCards.some((c) => PALETTES[c.id].group === section.group && !c.card.hidden);
    paletteEmpty.hidden = paletteCards.some((c) => !c.card.hidden);
  };

  const paint = (): void => {
    paletteLegend.textContent = t('settings.palette', undefined, storage);
    for (const card of paletteCards) card.name.textContent = t(`settings.palette.${card.id}`, undefined, storage);
    for (const section of paletteSections) section.heading.textContent = t(`settings.palette.group.${section.group}`, undefined, storage);
    paletteSearch.placeholder = t('settings.palette.search', undefined, storage);
    paletteSearch.setAttribute('aria-label', paletteSearch.placeholder);
    paletteEmpty.textContent = t('settings.palette.noMatch', undefined, storage);
    surpriseBtn.textContent = t('settings.palette.surprise', undefined, storage);
    surpriseBtn.title = t('settings.palette.surpriseHint', undefined, storage);
    systemLabel.textContent = t('settings.followSystem', undefined, storage);
    systemHint.textContent = t('settings.followSystemHint', undefined, storage);
    systemDark.caption.textContent = t('settings.followSystem.dark', undefined, storage);
    systemLight.caption.textContent = t('settings.followSystem.light', undefined, storage);
    for (const o of [...systemDark.options, ...systemLight.options]) o.textContent = t(`settings.palette.${o.value}`, undefined, storage);
    glowRow.label.textContent = t('settings.glow', undefined, storage);
    glowRow.hintEl.textContent = t('settings.glowHint', undefined, storage);
    for (const o of glowRow.options) o.textContent = t(`settings.glow.${o.value}`, undefined, storage);
    textRow.label.textContent = t('settings.textScale', undefined, storage);
    textRow.hintEl.textContent = t('settings.textScaleHint', undefined, storage);
    for (const o of textRow.options) o.textContent = `${o.value}\u00a0%`;
    gridRow.label.textContent = t('settings.grid', undefined, storage);
    for (const o of gridRow.options) o.textContent = t(`settings.grid.${o.value}`, undefined, storage);
    filterPalettes();
    cvdLabel.textContent = t('settings.cvdStates', undefined, storage);
    cvdHint.textContent = t('settings.cvdStatesHint', undefined, storage);
    syncPalette();
    openBtn.textContent = t('settings.title', undefined, storage);
    soundLabel.textContent = t('settings.sound', undefined, storage);
    volumeLabel.textContent = t('settings.soundVolume', undefined, storage);
    syncAmbient();
    motionLabel.textContent = t('settings.motion', undefined, storage);
    motionHint.textContent = t('settings.motionHint', undefined, storage);
    localeLabel.textContent = t('settings.language', undefined, storage);
    fxLabel.textContent = t('settings.fx', undefined, storage);
    for (const option of fxOptions) option.textContent = t(`settings.fx.${option.value}`, undefined, storage);
    localeSelect.value = readLocale();
  };
  paint();
  const onMotionEvent = (): void => {
    motionToggle.checked = isReducedMotion(storage);
    fxSelect.value = fxQualityChoice(storage);
  };
  const onLocaleEvent = (): void => {
    if (!root.isConnected) {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleEvent);
      window.removeEventListener(MOTION_CHANGE_EVENT, onMotionEvent);
      window.removeEventListener(PALETTE_CHANGE_EVENT, syncPalette);
      return;
    }
    paint();
  };

  panel.append(paletteGroup, systemRow, systemPair, cvdRow, glowRow.row, textRow.row, gridRow.row, soundRow, volumeRow, ambientRow, motionRow, fxRow, localeRow);

  const root = document.createElement('div');
  root.className = 'sdq-settings-root';
  root.setAttribute('data-testid', 'settings-root');
  root.style.position = inline ? 'relative' : '';
  root.append(openBtn, panel);

  if (inline && callbacks.anchor) {
    callbacks.anchor.append(root);
  } else {
    parent.appendChild(root);
  }

  let open = false;

  const setOpen = (next: boolean): void => {
    if (open && !next) previewPalette(null, storage);
    open = next;
    panel.hidden = !next;
    /* Ao abrir, a paleta escolhida aparece na grade (rola só a grade, não a página). */
    const checked = next ? paletteCards.find((c) => c.input.checked) : undefined;
    if (checked) paletteScroll.scrollTop += checked.card.getBoundingClientRect().top - paletteScroll.getBoundingClientRect().top - 24;
  };

  openBtn.addEventListener('click', () => {
    setOpen(!open);
  });

  soundToggle.addEventListener('change', () => {
    const prefs = setSoundEnabled(soundToggle.checked, storage);
    syncVolume();
    syncAmbient();
    ambientChanged();
    callbacks.onSoundChange?.(prefs);
  });
  volumeInput.addEventListener('input', () => {
    const prefs = setSoundVolume(Number(volumeInput.value), storage);
    syncVolume();
    ambientChanged();
    callbacks.onSoundChange?.(prefs);
  });
  ambientToggle.addEventListener('change', () => {
    const prefs = setAmbientEnabled(ambientToggle.checked, storage);
    ambientChanged();
    callbacks.onSoundChange?.(prefs);
  });
  volumeInput.addEventListener('change', () => playSfx('rune-drop', { storage }));
  motionToggle.addEventListener('change', () => {
    setReduceMotion(motionToggle.checked, storage);
    callbacks.onMotionChange?.(motionToggle.checked);
  });
  fxSelect.addEventListener('change', () => setFxQuality(fxSelect.value as FxQualityChoice, storage));
  localeSelect.addEventListener('change', () => {
    const next = localeSelect.value as Locale;
    setLocale(next, storage);
    callbacks.onLocaleChange?.(next);
  });
  for (const card of paletteCards) {
    card.input.addEventListener('change', () => card.input.checked && setPalette(card.id, storage));
    /* Prévia: passar o mouse ou focar pinta a página; sair sem escolher volta ao que está salvo. */
    card.card.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') previewPalette(card.id, storage);
    });
    card.input.addEventListener('focus', () => previewPalette(card.id, storage));
  }
  paletteScroll.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') previewPalette(null, storage);
  });
  paletteScroll.addEventListener('focusout', (e) => {
    if (!paletteScroll.contains(e.relatedTarget as Node | null)) previewPalette(null, storage);
  });
  paletteSearch.addEventListener('input', filterPalettes);
  surpriseBtn.addEventListener('click', () => surprisePalette(storage));
  systemToggle.addEventListener('change', () => setFollowSystem(systemToggle.checked, storage));
  for (const [key, sel] of [['systemDark', systemDark.select], ['systemLight', systemLight.select]] as const) {
    sel.addEventListener('change', () => setFollowSystem(true, storage, { [key]: sel.value as PaletteId }));
  }
  glowRow.select.addEventListener('change', () => setGlow(glowRow.select.value as UserPreferences['glow'], storage));
  textRow.select.addEventListener('change', () => setTextScale(Number(textRow.select.value) as UserPreferences['textScale'], storage));
  gridRow.select.addEventListener('change', () => setGrid(gridRow.select.value as UserPreferences['grid'], storage));
  cvdToggle.addEventListener('change', () => setCvdStates(cvdToggle.checked, storage));
  window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleEvent);
  window.addEventListener(MOTION_CHANGE_EVENT, onMotionEvent);
  window.addEventListener(PALETTE_CHANGE_EVENT, syncPalette);

  return {
    root,
    open: () => setOpen(true),
    close: () => setOpen(false),
    isOpen: () => open,
    setVisible(visible) {
      root.hidden = !visible;
      if (!visible) {
        setOpen(false);
      }
    },
    destroy() {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleEvent);
      window.removeEventListener(MOTION_CHANGE_EVENT, onMotionEvent);
      window.removeEventListener(PALETTE_CHANGE_EVENT, syncPalette);
      root.remove();
    },
  };
}
