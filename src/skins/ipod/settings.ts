import * as SecureStore from 'expo-secure-store';
import { createStore } from '../../lib/store';
import { DEFAULT_BODY } from './colors';
import { migrate } from './migrate';

/** Light, dark, or follow the phone's own mode. */
export type ThemeChoice = 'system' | 'light' | 'dark';

/** What the wheel does on each click: vibrate, make a click sound, both, or nothing. */
export type ClickerMode = 'vibration' | 'both' | 'sound' | 'off';

/** How text that doesn't fit moves: round and round, or to the end and back. */
export type TextScroll = 'loop' | 'bounce';

export interface IpodSettings {
  /** Body colour as #rrggbb: a preset or a custom colour. */
  bodyColor: string;
  /** Colour of the highlight, progress bar and play symbols as #rrggbb; empty is the original blue. */
  accentColor: string;
  /** Click wheel ring, centre button and the wheel's lettering as #rrggbb; empty follows the body colour. */
  wheelColor: string;
  centerColor: string;
  labelColor: string;
  clicker: ClickerMode;
  /** Colours of the menus. */
  uiTheme: ThemeChoice;
  nowPlayingTheme: ThemeChoice;
  coverFlowTheme: ThemeChoice;
  textScroll: TextScroll;
  /** Body grain, 0 (smooth) to 1 (full). */
  textureStrength: number;
  /** Which iPod: the 4:3 Classic, or the Modern one with a large square display. */
  model: 'classic' | 'modern';
  /** Liquid Glass menus instead of the iPod's own. */
  glass: boolean;
  /** Where the title sits, per model. */
  classicTitle: 'left' | 'center';
  modernTitle: 'left' | 'center';
  modernCorners: 'round' | 'classic';
}

const KEY = 'jellypod.skin.ipod';
/** Where these settings lived before skins existed. */
const APP_KEY = 'jellypod.settings';

export const ipodSettingsStore = createStore<IpodSettings>({
  bodyColor: DEFAULT_BODY, clicker: 'vibration', uiTheme: 'light', nowPlayingTheme: 'light', coverFlowTheme: 'dark',
  textScroll: 'loop', textureStrength: 1, model: 'classic', glass: false, classicTitle: 'left', modernTitle: 'left', modernCorners: 'round', accentColor: '', wheelColor: '', centerColor: '', labelColor: '',
});

let loading: Promise<void> | null = null;

/** Loads once. The first time, the values of an older install are copied over and saved at once. */
export function loadIpodSettings(): Promise<void> {
  loading ??= (async () => {
    const own = await SecureStore.getItemAsync(KEY);
    if (own) return ipodSettingsStore.set(JSON.parse(own) as Partial<IpodSettings>);
    const legacy = await SecureStore.getItemAsync(APP_KEY);
    updateIpodSettings(migrate(legacy ? JSON.parse(legacy) : null) as Partial<IpodSettings>);
  })();
  return loading;
}

export function updateIpodSettings(patch: Partial<IpodSettings>) {
  ipodSettingsStore.set(patch);
  void SecureStore.setItemAsync(KEY, JSON.stringify(ipodSettingsStore.get()));
}
