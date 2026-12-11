import { quickActions } from '../core/picks';
import { settingsStore } from '../core/settings';
import { setQuickActions } from '../player/nativeGapless';

/** Puts the chosen actions on the app icon's long press (installed app only). */
export const syncQuickActions = () => setQuickActions(quickActions(settingsStore.get().quickSlots));
