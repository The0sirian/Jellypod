import type { MenuItem } from './nav';

/** What core needs from the skin that is in use. The skin hands it over, so core never imports a skin. */
export interface SkinHooks {
  /** The skin's own rows of the Settings menu (App Settings is added below them by core). */
  settingsRows(): MenuItem[];
  features: { coverFlow?: boolean };
  /** Brings Now Playing up (after something was started, by hand or by Siri). */
  showNowPlaying(): void;
  /** One notch of a scroll control, and a button press. */
  feedback: { tick(): void; click(): void };
}

let hooks: SkinHooks = { settingsRows: () => [], features: {}, showNowPlaying: () => {}, feedback: { tick: () => {}, click: () => {} } };

export const setSkinHooks = (next: SkinHooks) => { hooks = next; };
export const skinHooks = () => hooks;
