import * as Haptics from 'expo-haptics';
import { playClickSound } from './clickSound';
import { ipodSettingsStore } from './settings';

// The clicker: vibration, sound, both or nothing (Settings > Clicker).
function feedback(vibrate: () => Promise<void>) {
  const mode = ipodSettingsStore.get().clicker;
  if (mode === 'vibration' || mode === 'both') void vibrate().catch(() => {});
  if (mode === 'sound' || mode === 'both') playClickSound();
}

/** One notch of the wheel. */
export const tick = () => feedback(() => Haptics.selectionAsync());

/** A button press. */
export const click = () => feedback(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
