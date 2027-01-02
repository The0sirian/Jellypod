import * as SecureStore from 'expo-secure-store';
import { createStore } from '../lib/store';
import type { RepeatMode } from '../player/player';
import { slotsFromPicks, type QuickPick } from './picks';
import type { SortChoice } from './sorting';
import type { TuneMethod } from './tuning';

export interface Settings {
  /** The chosen skin (see src/skins). */
  skin: string;
  /** Saved sort choice per kind of list (see sorting.ts), e.g. sorts.albums = { key: 'artist', desc: false }. */
  sorts: Record<string, SortChoice>;
  /** Offline Mode: the app uses no data at all and only plays and shows downloaded music. */
  offlineMode: boolean;
  /** Downloads only run on Wi-Fi (they wait while on mobile data). */
  wifiOnlyDownloads: boolean;
  /** Play downloaded music with the native gapless engine (standalone build only). */
  gaplessEngine: boolean;
  /** The tuning songs play at (440 = as recorded) and how it is reached (see tuning.ts). */
  tuneHz: number;
  tuneMethod: TuneMethod;
  /** Slowed Mode: how much slower songs play (0 = off), and whether reverb goes with it. */
  slowedPercent: number;
  slowedReverb: boolean;
  /** The chosen alternate app icon; not set means the default one. (iOS itself remembers the icon.) */
  appIcon?: string | null;
  /** Lyrics timing in seconds: positive lights each line up earlier (the default makes up for the delay in the player). */
  lyricsOffset: number;
  /** Now Playing shows the synced lyrics instead of the cover, for songs that have them. */
  showLyrics: boolean;
  /** Repeat mode, remembered between launches. */
  repeat: RepeatMode;
  brickBest: number;
  snakeBest: number;
  /** Shuffles, mixes and quizzes leave ignored music out. */
  skipIgnored: boolean;
  /** Where a quiz clip starts. */
  quizClip: 'random' | 'start';
  /** Best Music Quiz score per theme (see quizFilter.ts filterKey). */
  quizBests: Record<string, number>;
  /** Cover of the last played album, shown on the main and Music menus. */
  lastCover?: { albumId?: string; imageItemId?: string };
  /** The playlist a song was last added to: listed first. */
  lastPlaylistId?: string;
  /** The app icon's long press, one entry per slot. */
  quickSlots: (QuickPick | null)[];
}

const KEY = 'jellypod.settings';

export const settingsStore = createStore<Settings>({
  skin: 'ipod', sorts: {}, repeat: 'all',
  offlineMode: false, wifiOnlyDownloads: true, gaplessEngine: true, tuneHz: 440, tuneMethod: 'pitch', slowedPercent: 0, slowedReverb: false, appIcon: null, showLyrics: false, lyricsOffset: 0.3, quizBests: {}, quizClip: 'random', brickBest: 0, snakeBest: 0, skipIgnored: true, quickSlots: [{ kind: 'random-album' }],
});

let loading: Promise<void> | null = null;

/** Reads the saved settings, once. */
export function loadSettings(): Promise<void> {
  loading ??= readSettings();
  return loading;
}

async function readSettings() {
  const raw = await SecureStore.getItemAsync(KEY);
  if (!raw) return;
  const saved = JSON.parse(raw) as Partial<Settings> & { coverSort?: string; coverDesc?: boolean; quizBest?: number; quickPicks?: (QuickPick | null)[] };
  // Older versions stored the Cover Flow sort on its own; it's now the shared "albums" sort (same keys).
  if (saved.coverSort && !saved.sorts?.albums) {
    saved.sorts = { ...saved.sorts, albums: { key: saved.coverSort, desc: !!saved.coverDesc } };
  }
  // Older versions kept one best score for the whole quiz; it is now the best for All Songs.
  if (saved.quizBest !== undefined && !saved.quizBests) saved.quizBests = { all: saved.quizBest };
  delete saved.quizBest;
  if (saved.quickPicks && !saved.quickSlots) saved.quickSlots = slotsFromPicks(saved.quickPicks);
  delete saved.quickPicks;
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
