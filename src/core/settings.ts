import * as SecureStore from 'expo-secure-store';
import { createStore } from '../lib/store';
import { DEFAULT_BODY, presets } from '../skins/ipod/colors';
import type { RepeatMode } from '../player/player';
import type { SortChoice } from './sorting';

/** Light, dark, or follow the phone's own mode. */
export type ThemeChoice = 'system' | 'light' | 'dark';

/** What the wheel does on each click: vibrate, make a click sound, both, or nothing. */
export type ClickerMode = 'vibration' | 'both' | 'sound' | 'off';

export interface Settings {
  /** Body colour as #rrggbb: a preset or a custom colour. */
  bodyColor: string;
  clicker: ClickerMode;
  /** Saved sort choice per kind of list (see sorting.ts), e.g. sorts.albums = { key: 'artist', desc: false }. */
  sorts: Record<string, SortChoice>;
  /** Colours of the screen (menus, Now Playing, ...). */
  uiTheme: ThemeChoice;
  /** Cover Flow's own colours, independent of the rest. */
  coverFlowTheme: ThemeChoice;
  /** Offline Mode: the app uses no data at all and only plays and shows downloaded music. */
  offlineMode: boolean;
  /** Downloads only run on Wi-Fi (they wait while on mobile data). */
  wifiOnlyDownloads: boolean;
  /** Play downloaded music with the native gapless engine (standalone build only). */
  gaplessEngine: boolean;
  /** The chosen alternate app icon; not set means the default one. (iOS itself remembers the icon.) */
  appIcon?: string | null;
  /** Lyrics timing in seconds: positive lights each line up earlier (the default makes up for the delay in the player). */
  lyricsOffset: number;
  /** Now Playing shows the synced lyrics instead of the cover, for songs that have them. */
  showLyrics: boolean;
  /** Repeat mode, remembered between launches. */
  repeat: RepeatMode;
  /** Best Music Quiz score per theme (see quizFilter.ts filterKey). */
  quizBests: Record<string, number>;
  /** Cover of the last played album, shown on the main and Music menus. */
  lastCover?: { albumId?: string; imageItemId?: string };
}

const KEY = 'jellypod.settings';

export const settingsStore = createStore<Settings>({
  bodyColor: DEFAULT_BODY, clicker: 'vibration', sorts: {}, repeat: 'all', uiTheme: 'light', coverFlowTheme: 'dark',
  offlineMode: false, wifiOnlyDownloads: true, gaplessEngine: true, appIcon: null, showLyrics: false, lyricsOffset: 0.3, quizBests: {},
});

export async function loadSettings() {
  const raw = await SecureStore.getItemAsync(KEY);
  if (!raw) return;
  const saved = JSON.parse(raw) as Partial<Settings> & { theme?: 'black' | 'silver'; coverSort?: string; coverDesc?: boolean; quizBest?: number; haptics?: boolean };
  // Older versions stored theme: 'black' | 'silver'.
  if (!saved.bodyColor && saved.theme) {
    saved.bodyColor = presets.find((p) => p.name.toLowerCase() === saved.theme)?.color ?? DEFAULT_BODY;
  }
  // Older versions stored the Cover Flow sort on its own; it's now the shared "albums" sort (same keys).
  if (saved.coverSort && !saved.sorts?.albums) {
    saved.sorts = { ...saved.sorts, albums: { key: saved.coverSort, desc: !!saved.coverDesc } };
  }
  // Older versions kept one best score for the whole quiz; it is now the best for All Songs.
  if (saved.quizBest !== undefined && !saved.quizBests) saved.quizBests = { all: saved.quizBest };
  delete saved.quizBest;
  // Older versions had the clicker as on or off (vibration).
  if (saved.haptics !== undefined && !saved.clicker) saved.clicker = saved.haptics ? 'vibration' : 'off';
  delete saved.haptics;
  delete saved.theme;
  delete saved.coverSort;
  delete saved.coverDesc;
  settingsStore.set(saved);
}

export function updateSettings(patch: Partial<Settings>) {
  settingsStore.set(patch);
  void SecureStore.setItemAsync(KEY, JSON.stringify(settingsStore.get()));
}

/** Called when a track starts playing; saved so the cover is still there after a restart. */
export function rememberCover(albumId?: string, imageItemId?: string) {
  if (!albumId && !imageItemId) return;
  const current = settingsStore.get().lastCover;
  if (current?.albumId === albumId && current?.imageItemId === imageItemId) return;
  updateSettings({ lastCover: { albumId, imageItemId } });
}

export function updateSort(id: string, choice: SortChoice) {
  updateSettings({ sorts: { ...settingsStore.get().sorts, [id]: choice } });
}
