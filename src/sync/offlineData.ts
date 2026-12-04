import type { Api } from '@jellyfin/sdk';
import { getArtists, getItemsByIds, getPlaylists, getPlaylistTracks, toAlbum, toTrack } from '../api/library';
import { getCurrent } from '../auth/SessionContext';
import {
  cacheAlbum, cacheTrack, getCachedAlbums, getCachedTracks, getDownloads, getKv, replaceCachedPlaylists, setKv, type CachedPlaylist,
} from '../db/database';
import { moveDownload, pruneAlbums, refreshCover } from '../downloads/manager';
import { createStore } from '../lib/store';
import { refreshLyrics } from '../lyrics/lyrics';
import { networkStore } from './sync';

/**
 * What offline browsing needs besides the downloads themselves: genres and favourite flags of the downloaded albums
 * and songs, the favourite artists, and the playlists (which songs are in them). Offline, the Genres, Favorites,
 * Playlists and Search pages are built from this.
 *
 * Nothing runs by itself on app start. It is refreshed by hand (Settings > Sync Offline Data), and when something is
 * queued for download only that album's and those songs' details are fetched.
 */

const CHUNK = 50;

/** How far the running sync is, e.g. "Covers 3/20" (null when none is running). */
export const syncProgressStore = createStore<{ text: string | null }>({ text: null });
const progress = (what: string, done: number, total: number) => syncProgressStore.set({ text: `${what} ${done}/${total}` });

/** When the last full sync finished (milliseconds, 0 = never). */
export const lastSyncStore = createStore({ at: 0 });

export async function loadLastSync() {
  lastSyncStore.set({ at: (await getKv<number>('lastSync')) ?? 0 });
}

let syncing = false;

/**
 * The full sync, started from Settings. Throws when it can't run, so the row can say "Failed". Returns the downloaded
 * songs the server no longer has; nothing is removed here.
 */
export async function syncOfflineData(): Promise<string[]> {
  const { api, session } = getCurrent();
  if (!api || !session) throw new Error('Not signed in');
  if (!networkStore.get().online) throw new Error('Offline');
  if (syncing) return [];
  syncing = true;
  try {
    const [albums, tracks] = await Promise.all([getCachedAlbums(), getCachedTracks()]);
    // Downloads without kept details are asked about too.
    const downloaded = (await getDownloads()).map((d) => d.item_id);
    const asked = [...new Set([...tracks.map((t) => t.id), ...downloaded])];
    const found = await refreshItems(api, session.userId, albums.map((a) => a.id), asked, true);
    await refreshAlbums(api, session.userId);

    const songs = (await getDownloads()).filter((d) => d.status === 'done' && found.has(d.item_id));
    for (const [i, d] of songs.entries()) {
      progress('Lyrics', i + 1, songs.length);
      await refreshLyrics(d.item_id);
    }

    const favoriteArtists = await getArtists(api, session.userId, undefined, true);
    await setKv('favoriteArtists', favoriteArtists.map((a) => a.name));

    const kept: CachedPlaylist[] = [];
    const playlists = await getPlaylists(api, session.userId);
    for (const [i, p] of playlists.entries()) {
      progress('Playlists', i + 1, playlists.length);
      const items = await getPlaylistTracks(api, session.userId, p.id);
      kept.push({ id: p.id, name: p.name, added: p.added, favorite: p.favorite, trackIds: items.map((t) => t.id) });
    }
    await replaceCachedPlaylists(kept);

    const at = Date.now();
    await setKv('lastSync', at);
    lastSyncStore.set({ at });
    // Only reached when every request succeeded, so a missing song really wasn't in the server's answer.
    return downloaded.filter((id) => !found.has(id));
  } finally {
    syncing = false;
    syncProgressStore.set({ text: null });
  }
}

/** Just-queued downloads: their genres and flags only (a couple of requests). Best effort, never throws. */
export async function syncNewDownloads(albumIds: string[], trackIds: string[]) {
  const { api, session } = getCurrent();
  if (!api || !session || !networkStore.get().online) return;
  try {
    await refreshItems(api, session.userId, albumIds, trackIds);
  } catch (e) {
    console.warn('[offline data] could not fetch details:', e instanceof Error ? e.message : e);
  }
}

/** Fetches the albums and songs again, now with their genres, and keeps them. Returns the song ids that came back. */
async function refreshItems(api: Api, userId: string, albumIds: string[], trackIds: string[], report = false) {
  for (let i = 0; i < albumIds.length; i += CHUNK) {
    for (const dto of await getItemsByIds(api, userId, albumIds.slice(i, i + CHUNK))) await cacheAlbum(toAlbum(dto), null);
  }
  const found = new Set<string>();
  for (let i = 0; i < trackIds.length; i += CHUNK) {
    if (report) progress('Songs', Math.min(i + CHUNK, trackIds.length), trackIds.length);
    for (const dto of await getItemsByIds(api, userId, trackIds.slice(i, i + CHUNK))) {
      await cacheTrack(toTrack(dto));
      found.add(dto.Id!);
    }
  }
  return found;
}

/** Follows songs that moved to another album, then fetches every downloaded album's details and cover again. */
async function refreshAlbums(api: Api, userId: string) {
  const downloaded = new Set((await getDownloads()).map((d) => d.item_id));
  for (const t of await getCachedTracks()) {
    if (t.albumId && downloaded.has(t.id)) await moveDownload(t.id, t.albumId);
  }
  const ids = [...new Set((await getDownloads()).map((d) => d.album_id).filter((id): id is string => !!id))];
  let done = 0;
  for (let i = 0; i < ids.length; i += CHUNK) {
    for (const dto of await getItemsByIds(api, userId, ids.slice(i, i + CHUNK))) {
      progress('Covers', ++done, ids.length);
      const album = toAlbum(dto);
      await cacheAlbum(album, null);
      await refreshCover(album);
    }
  }
  await pruneAlbums();
}
