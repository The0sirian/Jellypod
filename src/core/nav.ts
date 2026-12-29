import type { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import type { Track } from '../api/types';
import { readPageCache, writePageCache } from '../db/database';
import { createStore } from '../lib/store';
import { networkStore } from '../sync/sync';
import { skinHooks } from './skinHooks';
import type { QuizFilter } from './quizFilter';
import type { SortChoice, SortConfig } from './sorting';

/** A row in a menu. `open` pushes a page; `action` does something in place. */
export interface MenuItem {
  key: string;
  label: string;
  /** Set in from the left, as part of the group above. */
  indent?: boolean;
  /** Rich rows: a small icon before the subtitle saying what kind of thing the row is, with its spoken name. */
  kind?: { icon: IconName; label: string };
  /** Small text on the right (status, %, duration). */
  detail?: string;
  /** Shows the ">" arrow. Defaults to true when `open` is set. */
  chevron?: boolean;
  /** Marks the playing track with a speaker icon. */
  playing?: boolean;
  dim?: boolean;
  /** Second line under the label (rich rows, e.g. the artist under an album title). */
  subtitle?: string;
  /** Cover thumbnail for rich rows: a URI, or null for a placeholder when there's no cover. */
  thumb?: string | null;
  /** What the row is filed under for the letter indicator (e.g. the artist when sorted by artist). Undefined when the list isn't sorted by a name. */
  sortText?: string;
  /** Top-of-list command (Play, Play Shuffled, Download): tinted row with an icon, set apart from the tracks. */
  header?: boolean;
  icon?: IconName;
  /** Last row of the header group: draws the heavier divider below it. */
  groupEnd?: boolean;
  /** Jellyfin item id this row stands for (album, song, artist, playlist), so it can be favourited from Quick Settings. */
  favId?: string;
  /** The song, album, artist or genre this row stands for, for Quick Settings > Ignore. */
  ignoreId?: string;
  /** Whether the server had it ignored when the list was loaded. */
  ignored?: boolean;
  /** Whether it is a favourite on the server (an app-side change is layered on top, see favorites.ts). */
  favorite?: boolean;
  /** The album this row stands for: Quick Settings can then offer Play Now and Play On. */
  albumId?: string;
  /** Anything else Quick Settings can offer Play Now and Play On for (a playlist, Random Album). */
  play?: Playable;
  /** The song this row stands for: Quick Settings can then offer Play Next and Add to Queue. */
  track?: Track;
  /** A song in a playlist: Quick Settings can then offer Remove from Playlist. */
  entry?: PlaylistEntry;
  /** Set on the rows of the Up Next screen: the song's position in the queue (Quick Settings: move, remove). */
  queueIndex?: number;
  /** A setting row: the left and right wheel buttons call this (-1 and +1) instead of skipping tracks. */
  adjust?: (dir: 1 | -1) => void;
  open?: () => Page;
  action?: () => unknown;
}

export interface PlaylistEntry { playlistId: string; entryId: string; trackId: string; name: string; copies: number }

/** Bumped after a change on the server, so the open list loads again. */
export const reloadStore = createStore({ n: 0 });

/** `now` plays on the iPhone; `songs` is what Play On sends to a speaker. */
export interface Playable { id: string; now: () => void; songs: () => Promise<Track[]> }

type IconName = ComponentProps<typeof Ionicons>['name'];

/**
 * One entry in the quick settings popup (hold the centre button). `value` is what's shown on the right,
 * `next` runs when the centre button is pressed on it.
 */
export interface QuickSetting {
  key: string;
  label: string;
  value: () => string;
  /** A small cover in front of the label (null: no picture). */
  thumb?: string | null;
  /** A speaker symbol in front of the label. */
  speaker?: boolean;
  next: () => void;
  /** The left and right wheel buttons call this (-1 and +1) while the popup is open. Left out when it isn't adjustable. */
  change?: (dir: 1 | -1) => void;
}

/** Data each menu page loaded, so the quick menu can build page-specific entries from it (see `Page.quick`). */
const pageData = new Map<string, unknown>();

/**
 * Lists that come from the server are also kept on the phone (the library cache): they open at once, even right after
 * the app starts, and are refreshed behind the scenes as before. Only server lists: the offline, search, quiz and
 * Recently Played screens are built from what is on the phone anyway.
 */
const KEPT = /^(music|lib-.*|albums-.*|artists-.*|songs-.*|genres-.*|playlists|playlist-.*|album-.*|coverflow)$/;

export const setPageData = (pageId: string, data: unknown) => {
  pageData.set(pageId, data);
  // Offline these pages show downloads only (or nothing), which must not replace the saved server lists.
  if (KEPT.test(pageId) && networkStore.get().online) writePageCache(pageId, data);
};

/** Forgets the lists kept in memory (signing out; the saved ones are cleared by signOut itself). */
export const clearPageData = () => pageData.clear();

export const getPageData = (pageId: string) => {
  if (pageData.has(pageId)) return pageData.get(pageId);
  // Offline the same page ids (Cover Flow, Music) show downloads instead, so the saved server lists stay out of it.
  if (!KEPT.test(pageId) || !networkStore.get().online) return undefined;
  const saved = readPageCache(pageId);
  if (saved !== undefined) pageData.set(pageId, saved);
  return saved;
};

/** "12 / 340" for the title bar: which item of the list is highlighted. Set by the screen that is showing, null otherwise. */
export const counterStore = createStore<{ text: string | null }>({ text: null });

/** The highlighted item that can be favourited, published by the screen that is showing (null when there is none). */
export interface FavTarget {
  id: string;
  /** What the server said when the list was loaded. */
  base?: boolean;
}
export const highlightStore = createStore<{ target: FavTarget | null; track: Track | null; queueIndex: number | null; albumId: string | null; ignoreId: string | null; play: Playable | null; entry: PlaylistEntry | null }>({
  entry: null,
  ignoreId: null, target: null, track: null, queueIndex: null, albumId: null, play: null,
});

/** Which slow action (loading a random album, ...) is running, so its menu row can show "Loading…". */
export const busyStore = createStore<{ key: string | null }>({ key: null });

/** Runs a slow action while showing it as busy; a failure shows "Failed" on the row for a moment. */
export async function withBusy(key: string, task: () => Promise<unknown>) {
  if (busyStore.get().key) return;
  busyStore.set({ key });
  try {
    await task();
    busyStore.set({ key: null });
  } catch (e) {
    console.warn(`[${key}] failed:`, e instanceof Error ? e.message : e);
    busyStore.set({ key: `${key}:failed` });
    setTimeout(() => busyStore.set({ key: null }), 2500);
  }
}

export interface MenuContext {
  /** Re-run `items` when these stores change (passed in by MenuView). */
  rows: Record<string, unknown>;
  currentTrackId?: string;
  online: boolean;
  /** The saved sort choice, when the page has a `sort` config. */
  sort?: SortChoice;
}

export type Page =
  | { kind: 'skinGrid'; id: string; title: string; colorKey?: string }
  | {
      kind: 'menu';
      id: string;
      title: string;
      /** Fetches data once when the page opens. */
      /** `partial` shows a first part of a long list while the rest is still loading. */
      load?: (partial: (data: unknown) => void) => Promise<unknown>;
      /** Builds rows from loaded data; re-run when downloads/player state change. */
      items: (data: any, ctx: MenuContext) => MenuItem[];
      empty?: string;
      /** Tall two-line rows with a cover thumbnail, four to a screen (like the original's Albums list). */
      rich?: boolean;
      /** The last played album's cover floats across the right half of the screen (main and Music menus). */
      art?: boolean;
      /** Show "12 / 340" in the title bar: which of the list's items is highlighted (command rows like Play aren't counted). */
      counter?: boolean;
      /** Show a letter indicator while scrolling fast, whenever the list is sorted by a name. */
      letters?: boolean;
      /** What this list can be sorted by (Quick Settings). `items` receives the choice as `ctx.sort`. */
      sort?: SortConfig;
      /** Extra quick settings for this page, built from its loaded data (e.g. Download on an album). Listed last. */
      quick?: (data: any) => QuickSetting[];
    }
  | { kind: 'nowPlaying'; id: 'now-playing'; title: string }
  | { kind: 'brick'; id: 'brick'; title: string }
  | { kind: 'snake'; id: 'snake'; title: string }
  | { kind: 'solitaire'; id: 'solitaire'; title: string }
  | { kind: 'sudoku'; id: 'sudoku'; title: string }
  /** Search box with the on-screen keyboard; `results` builds the list page for a typed term. */
  | { kind: 'search'; id: 'search'; title: string; results: (term: string) => Extract<Page, { kind: 'menu' }> }
  /** A Music Quiz game on one theme (see quizFilter.ts). */
  | { kind: 'quiz'; id: string; title: string; filter: QuizFilter }
  | { kind: 'colorPicker'; colorKey?: string; id: string; title: string }
  | {
      kind: 'coverFlow';
      id: string;
      title: string;
      load: () => Promise<CoverItem[]>;
      /** Page to open when the centre button is pressed on a cover. */
      open: (item: CoverItem) => Page;
      empty?: string;
    };

export interface CoverItem {
  id: string;
  title: string;
  /** The artist; also what "sort by artist" uses. */
  subtitle?: string;
  imageUri?: string;
  /** For sorting Cover Flow by year, length (seconds) or date added (milliseconds). */
  year?: number;
  duration?: number;
  added?: number;
  /** Marked as a favourite on the server (the item id is the album's). */
  favorite?: boolean;
}

interface NavState {
  stack: Page[];
  /** Highlighted row per page id. */
  selection: Record<string, number>;
  /** First visible row per page id, so going back restores the same scroll position. */
  scroll: Record<string, number>;
  /** Centred cover per Cover Flow page, by item id, so it stays centred when the sort order changes. */
  center: Record<string, string>;
}

export const navStore = createStore<NavState>({ stack: [], selection: {}, scroll: {}, center: {} });

export function resetNav(root: Page) {
  navStore.set({ stack: [root], selection: {}, scroll: {}, center: {} });
}

export function setCenter(pageId: string, itemId: string) {
  navStore.set((s) => ({ center: { ...s.center, [pageId]: itemId } }));
}

export function setScroll(pageId: string, firstRow: number) {
  if (navStore.get().scroll[pageId] === firstRow) return;
  navStore.set((s) => ({ scroll: { ...s.scroll, [pageId]: firstRow } }));
}

export function push(page: Page) {
  navStore.set((s) => {
    // Opening Now Playing while it's already in the stack just jumps back to it.
    const existing = s.stack.findIndex((p) => p.id === page.id);
    if (existing >= 0) return { stack: s.stack.slice(0, existing + 1) };
    return { stack: [...s.stack, page] };
  });
}

export function pop() {
  navStore.set((s) => (s.stack.length > 1 ? { stack: s.stack.slice(0, -1) } : {}));
}

export function setSelection(pageId: string, index: number) {
  navStore.set((s) => ({ selection: { ...s.selection, [pageId]: index } }));
}

// ---- input routing: the wheel talks to whichever page is on top ----

export interface InputHandler {
  scroll: (delta: number) => void;
  select: () => void;
  /** The left (-1) and right (+1) wheel buttons. Return true when handled; otherwise they skip tracks. */
  adjust?: (dir: 1 | -1) => boolean;
  /** MENU (and a swipe from the left edge). Return true when the screen handled it itself (e.g. asked to confirm), otherwise it goes back. */
  back?: () => boolean;
  /** The play/pause button. Return true when the screen used it itself. */
  playPause?: () => boolean;
  /** Holding MENU or the centre button in a game: show its pause box. */
  pauseMenu?: () => void;
}

let handler: InputHandler | null = null;
/** A popup (quick settings) takes the wheel while it's open, on top of the page. */
let overlayHandler: (InputHandler & { close: () => void }) | null = null;

export function registerInput(h: InputHandler | null) {
  handler = h;
}

export function registerOverlayInput(h: (InputHandler & { close: () => void }) | null) {
  overlayHandler = h;
}

export const input = {
  scroll: (delta: number) => (overlayHandler ?? handler)?.scroll(delta),
  select: () => (overlayHandler ?? handler)?.select(),
  playPause: () => (overlayHandler ? false : handler?.playPause?.() ?? false),
  adjust: (dir: 1 | -1) => (overlayHandler ?? handler)?.adjust?.(dir) ?? false,
  /** True when the screen has a pause box (a popup being open counts: nothing else should happen then). */
  pauseMenu: () => {
    if (!handler?.pauseMenu) return false;
    if (!overlayHandler) handler.pauseMenu();
    return true;
  },
  /** MENU closes an open popup first; otherwise goes back. */
  menu: () => {
    if (overlayHandler) return overlayHandler.close();
    if (handler?.back?.()) return;
    pop();
  },
};

// ---- quick settings popup (long-press centre) ----

/** devices: the popup lists the devices of Now Playing instead of the screen's quick settings. */
/** addTo: the popup lists the playlists this song can be added to. */
export const quickMenuStore = createStore({ open: false, devices: false, addTo: null as Track | null });
export const openQuickMenu = () => quickMenuStore.set({ open: true, devices: false, addTo: null });
export const openDevices = () => quickMenuStore.set({ open: true, devices: true, addTo: null });
export const openAddToPlaylist = (track: Track) => quickMenuStore.set({ open: true, devices: false, addTo: track });
export const closeQuickMenu = () => quickMenuStore.set({ open: false, devices: false, addTo: null });

// ---- feedback for the controls (the skin decides what it is) ----

export const tick = () => skinHooks().feedback.tick();
export const click = () => skinHooks().feedback.click();
