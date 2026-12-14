import { playSound, type SoundId } from './sound';
import { loadPreferences } from '../storage/preferences';

/** Plays a game SFX if the user has sound enabled in preferences, at the "Volume" setting. */
export function playGameSound(id: SoundId, storage?: Storage): void {
  const prefs = loadPreferences(storage);
  playSound(id, { enabled: prefs.soundEnabled, volume: prefs.soundVolume / 100 });
}
