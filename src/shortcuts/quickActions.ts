import { quickActions } from '../core/picks';
import { settingsStore } from '../core/settings';
import { setQuickActions } from '../player/nativeGapless';

/** Puts Random Album and the chosen two on the app icon's long press (installed app only). */
export const syncQuickActions = () => setQuickActions(quickActions(settingsStore.get().quickPicks));
