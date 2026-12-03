import { getAlbumTracks, getAllAlbums } from '../api/library';
import type { Album } from '../api/types';
import { getCurrent } from '../auth/SessionContext';
import { indexChar, sortBy } from '../core/sorting';
import { createStore } from '../lib/store';
import { networkStore } from '../sync/sync';
import { downloadStore, downloadTracks } from './manager';

/**
 * "Download All": downloads whole letters of the library. You pick the letters (all A, all B, ...), which
 * splits the library into small jobs. Letters are downloaded one after the other: all albums starting with
 * the letter are queued, and only when those have finished is the next letter queued. That keeps the queue
 * short and the load on the server and the phone spread out. Picking more letters while one is running just
 * adds them to the line.
 *
 * It runs while the app is open. If the app is closed, whatever is already queued carries on the next time
 * it is opened; choosing the letters again continues with the rest (albums already downloaded are skipped).
 */

export const downloadAllStore = createStore({
  running: false,
  /** The letter being downloaded right now. */
  letter: '',
  /** Albums of the current letter that have been queued so far, and how many it has. */
  albumsDone: 0,
  albumsTotal: 0,
  /** Letters waiting for their turn. */
  queue: [] as string[],
});

export interface AlbumGroup {
  letter: string;
  albums: Album[];
}

let cancelRequested = false;

/** Stops queueing further albums and forgets the letters that were waiting. What is already queued still downloads. */
export function stopDownloadAll() {
  cancelRequested = true;
  downloadAllStore.set({ queue: [] });
}

/** Letters A to Z in order, then digits and symbols last. */
const letterOrder = (letter: string) => (/[A-Z]/.test(letter) ? letter : `~${letter}`);

function groupByLetter(albums: Album[]): AlbumGroup[] {
  const sorted = sortBy(albums, { key: 'album', desc: false }, { album: (a) => a.name }, (a) => a.name);
  const groups = new Map<string, Album[]>();
  for (const album of sorted) {
    const letter = indexChar(album.name);
    groups.set(letter, [...(groups.get(letter) ?? []), album]);
  }
  return [...groups.entries()]
    .map(([letter, list]) => ({ letter, albums: list }))
    .sort((a, b) => letterOrder(a.letter).localeCompare(letterOrder(b.letter)));
}

/** The whole library grouped by first letter. Kept for a few minutes, since fetching a big library takes a moment. */
let cache: { at: number; groups: AlbumGroup[] } | null = null;
const CACHE_MS = 5 * 60 * 1000;

export async function loadAlbumGroups(): Promise<AlbumGroup[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.groups;
  const { api, session } = getCurrent();
  if (!api || !session) throw new Error('Not signed in');
  const groups = groupByLetter(await getAllAlbums(api, session.userId));
  cache = { at: Date.now(), groups };
  return groups;
}

/** Resolves when nothing is waiting or downloading any more (failed and paused downloads don't count). */
function waitForQueueToFinish(): Promise<void> {
  const busy = () => Object.values(downloadStore.get().rows).some((r) => r.status === 'queued' || r.status === 'downloading');
  return new Promise((resolve) => {
    if (!busy()) return resolve();
    const unsubscribe = downloadStore.subscribe(() => {
      if (!busy() || cancelRequested) { unsubscribe(); resolve(); }
    });
  });
}

/** Adds letters to the line and starts working through it if nothing is running yet. */
export async function startDownloadAll(letters: string[]) {
  const now = downloadAllStore.get();
  const add = letters.filter((l) => l !== now.letter && !now.queue.includes(l));
  if (add.length) downloadAllStore.set({ queue: [...now.queue, ...add] });
  if (now.running) return;

  const { api, session } = getCurrent();
  if (!api || !session) throw new Error('Not signed in');
  // Offline (or Offline Mode): it needs the server to list the albums.
  if (!networkStore.get().online) throw new Error('Offline');

  cancelRequested = false;
  downloadAllStore.set({ running: true, letter: '', albumsDone: 0, albumsTotal: 0 });
  try {
    const groups = await loadAlbumGroups();
    for (;;) {
      const letter = downloadAllStore.get().queue[0];
      if (!letter || cancelRequested) break;
      const group = groups.find((g) => g.letter === letter);
      downloadAllStore.set({
        queue: downloadAllStore.get().queue.slice(1), letter, albumsDone: 0, albumsTotal: group?.albums.length ?? 0,
      });
      let done = 0;
      for (const album of group?.albums ?? []) {
        if (cancelRequested) break;
        try {
          // Tracks already downloaded or queued are skipped inside downloadTracks.
          await downloadTracks(album, await getAlbumTracks(api, session.userId, album.id));
        } catch (e) {
          // One broken album shouldn't stop the rest.
          console.warn(`[download all] ${album.name} failed:`, e instanceof Error ? e.message : e);
        }
        done += 1;
        downloadAllStore.set({ albumsDone: done });
      }
      await waitForQueueToFinish();
    }
  } finally {
    downloadAllStore.set({ running: false, letter: '', albumsDone: 0, albumsTotal: 0, queue: [] });
  }
}
