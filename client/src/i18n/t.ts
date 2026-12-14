import { CATALOG_EN, type UiStringKey } from './catalog-en';
import { CATALOG_PT_BR } from './catalog-pt-BR';
import { getLocale, type Locale } from './locale';
import { MISSION_UI_EN, MISSION_UI_PT_BR } from './catalog-mission';
import { ROGUE_UI_EN, ROGUE_UI_PT_BR } from './catalog-rogue';
import { ROGUE_END_EN, ROGUE_END_PT_BR } from './catalog-rogue-end';
import { ROGUE_SCREENS_EN, ROGUE_SCREENS_PT_BR } from './catalog-rogue-screens';
import { INTERVIEW_UI_EN, INTERVIEW_UI_PT_BR } from './catalog-interview';
import { CONTRACT_UI_EN, CONTRACT_UI_PT_BR } from './catalog-contract';
import { GAMEFEEL_UI_EN, GAMEFEEL_UI_PT_BR } from './catalog-gamefeel';
import { BOSS_UI_EN, BOSS_UI_PT_BR } from './catalog-boss';
import { MODES_UI_EN, MODES_UI_PT_BR } from './catalog-modes';
import { POLISH_UI_EN, POLISH_UI_PT_BR } from './catalog-polish';
import { VFX_UI_EN, VFX_UI_PT_BR } from './catalog-vfx';
import { LEARNING_UI_EN, LEARNING_UI_PT_BR } from './catalog-learning';
import { RUNES_UI_EN, RUNES_UI_PT_BR } from './catalog-runas';
import { VICTORY_UI_EN, VICTORY_UI_PT_BR } from './catalog-victory';
import { HOME_UI_EN, HOME_UI_PT_BR } from './catalog-home';
import { SHARE_UI_EN, SHARE_UI_PT_BR } from './catalog-share';
import { PALETTES_UI_EN, PALETTES_UI_PT_BR } from './catalog-palettes';
import { STUDIO_UI_EN, STUDIO_UI_PT_BR } from './catalog-studio';
import { LIVE_UI_EN, LIVE_UI_PT_BR } from './catalog-live';

const CATALOGS: Record<Locale, Record<string, string>> = {
  en: { ...CATALOG_EN, ...MISSION_UI_EN, ...ROGUE_UI_EN, ...ROGUE_END_EN, ...ROGUE_SCREENS_EN, ...INTERVIEW_UI_EN, ...MODES_UI_EN, ...CONTRACT_UI_EN, ...GAMEFEEL_UI_EN, ...BOSS_UI_EN, ...VFX_UI_EN, ...LEARNING_UI_EN, ...RUNES_UI_EN, ...VICTORY_UI_EN, ...HOME_UI_EN, ...SHARE_UI_EN, ...PALETTES_UI_EN, ...STUDIO_UI_EN, ...POLISH_UI_EN, ...LIVE_UI_EN },
  'pt-BR': { ...CATALOG_PT_BR, ...MISSION_UI_PT_BR, ...ROGUE_UI_PT_BR, ...ROGUE_END_PT_BR, ...ROGUE_SCREENS_PT_BR, ...INTERVIEW_UI_PT_BR, ...MODES_UI_PT_BR, ...CONTRACT_UI_PT_BR, ...GAMEFEEL_UI_PT_BR, ...BOSS_UI_PT_BR, ...VFX_UI_PT_BR, ...LEARNING_UI_PT_BR, ...RUNES_UI_PT_BR, ...VICTORY_UI_PT_BR, ...HOME_UI_PT_BR, ...SHARE_UI_PT_BR, ...PALETTES_UI_PT_BR, ...STUDIO_UI_PT_BR, ...POLISH_UI_PT_BR, ...LIVE_UI_PT_BR },
};

/**
 * Resolve a UI chrome string for the active (or explicit) locale.
 * Missing keys return the key itself (dev-safe).
 */
export function t(key: string, locale?: Locale, storage?: Storage): string {
  const resolved = locale ?? getLocale(storage);
  const catalog = CATALOGS[resolved] ?? CATALOGS['pt-BR'];
  return catalog[key] ?? key;
}

/** Resolve `t(key)` then replace `{name}` placeholders from `vars`. */
export function tReplace(
  key: string,
  vars: Record<string, string | number>,
  locale?: Locale,
  storage?: Storage,
): string {
  let out = t(key, locale, storage);
  for (const [name, value] of Object.entries(vars)) {
    out = out.replaceAll(`{${name}}`, String(value));
  }
  return out;
}

export type { UiStringKey };
