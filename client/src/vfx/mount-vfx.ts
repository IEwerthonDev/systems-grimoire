import type { BlueprintCanvas } from '../blueprint/blueprint-canvas';
import { LOCALE_CHANGE_EVENT } from '../i18n/locale';
import type { RogueController } from '../rogue/rogue-controller';
import { loadPreferences } from '../storage/preferences';
import { mountRogueFx } from './adapters/rogue-fx';
import { createDomStage } from './dom-stage';
import { createEffectsDirector, type EffectsDirector } from './effects-director';
import { fxBus } from './fx-bus';
import { createFxSound } from './fx-sound';
import { sfxVolume } from '../audio/sfx';
import { ambientMoodFor, createAmbient } from '../audio/ambient';
import { applyMotionPreference, fxQualityChoice, isReducedMotion, MOTION_CHANGE_EVENT } from './motion';
import { detectQuality, readQualityEnv, type FxQuality } from './quality';

export interface VfxOptions {
  canvas: BlueprintCanvas;
  /** Ultimato run on this canvas, if any. */
  rogue?: RogueController | null;
  storage?: Storage;
  /** Som ambiente da sessão (calmo no desenho, tenso na horda), se o jogador ligou. */
  ambient?: boolean;
}

export interface Vfx {
  director: EffectsDirector;
  destroy(): void;
}

/**
 * The effects layer of a canvas session: one EffectsDirector over the DOM stage, fed by the bus (canvas, missions,
 * progress) and by the run. Game code never calls it; it only publishes what happened.
 */
export function mountVfx(options: VfxOptions): Vfx {
  const { storage } = options;
  applyMotionPreference(storage);
  const reduced = (): boolean => isReducedMotion(storage);
  const soundOn = (): boolean => {
    try {
      return loadPreferences(storage).soundEnabled;
    } catch {
      return false;
    }
  };
  const pickQuality = (): FxQuality => {
    const choice = fxQualityChoice(storage);
    return choice === 'auto' ? detectQuality(readQualityEnv()) : choice;
  };
  let chosen = fxQualityChoice(storage);
  const ambient = options.ambient ? createAmbient({ storage }) : null;
  ambient?.setMood('calm');
  const fxSound = createFxSound({ enabled: soundOn, volume: () => sfxVolume(storage) });
  const stage = createDomStage({ canvas: options.canvas, reduced });
  const director = createEffectsDirector({
    stage,
    quality: pickQuality(),
    adaptive: () => fxQualityChoice(storage) === 'auto',
    reduced,
    sound: (event) => {
      const mood = ambient ? ambientMoodFor(event.kind) : null;
      if (mood) ambient?.setMood(mood);
      fxSound(event);
    },
    onState: (state) => {
      if (typeof window !== 'undefined' && window.__GAME_STATE__) window.__GAME_STATE__.fx = state;
    },
  });
  const offBus = fxBus.subscribe((event) => director.emit(event));
  const rogueFx = options.rogue ? mountRogueFx({ controller: options.rogue, emit: (event) => director.emit(event) }) : null;

  const onVisibility = (): void => director.setPaused(document.visibilityState === 'hidden');
  const onMotion = (): void => {
    applyMotionPreference(storage);
    if (fxQualityChoice(storage) !== chosen) {
      chosen = fxQualityChoice(storage);
      director.setQuality(pickQuality());
    }
    director.refreshMotion();
    stage.refresh();
  };
  const onLocale = (): void => stage.refresh();
  const query = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener(MOTION_CHANGE_EVENT, onMotion);
  window.addEventListener(LOCALE_CHANGE_EVENT, onLocale);
  query?.addEventListener?.('change', onMotion);

  return {
    director,
    destroy() {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(MOTION_CHANGE_EVENT, onMotion);
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocale);
      query?.removeEventListener?.('change', onMotion);
      offBus();
      ambient?.destroy();
      rogueFx?.destroy();
      director.destroy();
      stage.destroy();
      if (typeof window !== 'undefined' && window.__GAME_STATE__) delete window.__GAME_STATE__.fx;
    },
  };
}
