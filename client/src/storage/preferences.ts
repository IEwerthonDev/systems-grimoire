import { isPaletteId, PALETTES, type PaletteId } from '../theme/palettes';
import { PREFERENCES_STORAGE_KEY } from './keys';
export { PREFERENCES_STORAGE_KEY };

export interface UserPreferences {
  soundEnabled: boolean;
  /** "Volume" dos sons, 0–100 (AD-172). */
  soundVolume: number;
  /** "Som ambiente": calmo no desenho e tenso na horda; desligado de fábrica. */
  ambientEnabled: boolean;
  /** "Reduzir movimento": null follows the system preference. */
  reduceMotion: boolean | null;
  /** "Efeitos": `auto` picks by device and steps down if frames get slow. */
  fxQuality: 'auto' | 'high' | 'medium' | 'low' | 'off';
  /** "Paleta": null = Ametista, ou Obsidiana com `prefers-contrast: more` (AD-144). */
  palette: PaletteId | null;
  /** "Estados seguros para daltonismo": troca ok/aviso/gargalo em qualquer paleta. */
  cvdStates: boolean;
  /** "Seguir o sistema": `system` troca entre `systemDark` e `systemLight` por `prefers-color-scheme`. */
  paletteMode: 'fixed' | 'system';
  systemDark: PaletteId;
  systemLight: PaletteId;
  /** "Brilho e realce": `soft` reduz brilhos e sombras coloridas. */
  glow: 'normal' | 'soft';
  /** "Tamanho do texto" dos painéis, em %. */
  textScale: 100 | 112 | 125;
  /** "Grade do canvas". */
  grid: 'visible' | 'subtle' | 'hidden';
}

export const TEXT_SCALES: readonly UserPreferences['textScale'][] = [100, 112, 125];
export const GRID_MODES: readonly UserPreferences['grid'][] = ['visible', 'subtle', 'hidden'];

export const DEFAULT_PREFERENCES: UserPreferences = {
  soundEnabled: true,
  soundVolume: 60,
  ambientEnabled: false,
  reduceMotion: null,
  fxQuality: 'auto',
  palette: null,
  cvdStates: false,
  paletteMode: 'fixed',
  systemDark: 'amethyst',
  systemLight: 'parchment',
  glow: 'normal',
  textScale: 100,
  grid: 'visible',
};

const clampVolume = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(100, Math.max(0, value))) : DEFAULT_PREFERENCES.soundVolume;

const schemePalette = (value: unknown, scheme: 'dark' | 'light', fallback: PaletteId): PaletteId =>
  isPaletteId(value) && PALETTES[value].scheme === scheme ? value : fallback;

function resolveStorage(storage?: Storage): Storage {
  if (storage) {
    return storage;
  }
  if (typeof localStorage === 'undefined') {
    throw new Error('localStorage is not available');
  }
  return localStorage;
}

function clonePreferences(preferences: UserPreferences): UserPreferences {
  return { ...preferences };
}

export function loadPreferences(storage?: Storage): UserPreferences {
  const target = resolveStorage(storage);
  const raw = target.getItem(PREFERENCES_STORAGE_KEY);
  if (!raw) {
    return clonePreferences(DEFAULT_PREFERENCES);
  }

  try {
    const parsed = JSON.parse(raw) as Partial<UserPreferences> | null;
    const fxQualities: UserPreferences['fxQuality'][] = ['auto', 'high', 'medium', 'low', 'off'];
    return {
      soundEnabled: typeof parsed?.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULT_PREFERENCES.soundEnabled,
      soundVolume: clampVolume(parsed?.soundVolume),
      ambientEnabled: parsed?.ambientEnabled === true,
      reduceMotion: typeof parsed?.reduceMotion === 'boolean' ? parsed.reduceMotion : DEFAULT_PREFERENCES.reduceMotion,
      fxQuality: fxQualities.includes(parsed?.fxQuality as UserPreferences['fxQuality'])
        ? (parsed?.fxQuality as UserPreferences['fxQuality'])
        : DEFAULT_PREFERENCES.fxQuality,
      palette: isPaletteId(parsed?.palette) ? parsed.palette : DEFAULT_PREFERENCES.palette,
      cvdStates: typeof parsed?.cvdStates === 'boolean' ? parsed.cvdStates : DEFAULT_PREFERENCES.cvdStates,
      paletteMode: parsed?.paletteMode === 'system' ? 'system' : 'fixed',
      systemDark: schemePalette(parsed?.systemDark, 'dark', DEFAULT_PREFERENCES.systemDark),
      systemLight: schemePalette(parsed?.systemLight, 'light', DEFAULT_PREFERENCES.systemLight),
      glow: parsed?.glow === 'soft' ? 'soft' : 'normal',
      textScale: TEXT_SCALES.includes(parsed?.textScale as UserPreferences['textScale']) ? (parsed?.textScale as UserPreferences['textScale']) : DEFAULT_PREFERENCES.textScale,
      grid: GRID_MODES.includes(parsed?.grid as UserPreferences['grid']) ? (parsed?.grid as UserPreferences['grid']) : DEFAULT_PREFERENCES.grid,
    };
  } catch {
    return clonePreferences(DEFAULT_PREFERENCES);
  }
}

export function savePreferences(
  update: Partial<UserPreferences>,
  storage?: Storage,
): UserPreferences {
  const target = resolveStorage(storage);
  const next = {
    ...loadPreferences(target),
    ...update,
  };
  target.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function resetPreferences(storage?: Storage): void {
  resolveStorage(storage).removeItem(PREFERENCES_STORAGE_KEY);
}

export function setSoundEnabled(enabled: boolean, storage?: Storage): UserPreferences {
  return savePreferences({ soundEnabled: enabled }, storage);
}

export function setSoundVolume(volume: number, storage?: Storage): UserPreferences {
  return savePreferences({ soundVolume: clampVolume(volume) }, storage);
}

export function setAmbientEnabled(enabled: boolean, storage?: Storage): UserPreferences {
  return savePreferences({ ambientEnabled: enabled }, storage);
}
