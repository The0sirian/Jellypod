import type { Api } from '@jellyfin/sdk';
import { getArtists, getItemsByIds, getPlaylists, getPlaylistTracks, toAlbum, toTrack } from '../api/library';
import { getCurrent } from '../auth/SessionContext';
import {
  cacheAlbum, cacheTrack, getCachedAlbums, getCachedTracks, getKv, replaceCachedPlaylists, setKv, type CachedPlaylist,
} from '../db/database';
import { createStore } from '../lib/store';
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

/** When the last full sync finished (milliseconds, 0 = never). */
export const lastSyncStore = createStore({ at: 0 });

export async function loadLastSync() {
  lastSyncStore.set({ at: (await getKv<number>('lastSync')) ?? 0 });
}

let syncing = false;

/** The full sync, started from Settings. Throws when it can't run, so the row can say "Failed". */
export async function syncOfflineData() {
  const { api, session } = getCurrent();
  if (!api || !session) throw new Error('Not signed in');
  if (!networkStore.get().online) throw new Error('Offline');
  if (syncing) return;
  syncing = true;
  try {
    const [albums, tracks] = await Promise.all([getCachedAlbums(), getCachedTracks()]);
    await refreshItems(api, session.userId, albums.map((a) => a.id), tracks.map((t) => t.id));

    const favoriteArtists = await getArtists(api, session.userId, undefined, true);
    await setKv('favoriteArtists', favoriteArtists.map((a) => a.name));

    const kept: CachedPlaylist[] = [];
    for (const p of await getPlaylists(api, session.userId)) {
      const items = await getPlaylistTracks(api, session.userId, p.id);
      kept.push({ id: p.id, name: p.name, added: p.added, favorite: p.favorite, trackIds: items.map((t) => t.id) });
    }
    await replaceCachedPlaylists(kept);

    const at = Date.now();
    await setKv('lastSync', at);
    lastSyncStore.set({ at });
  } finally {
    syncing = false;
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

/** Fetches the albums and songs again, now with their genres, and keeps them. */
async function refreshItems(api: Api, userId: string, albumIds: string[], trackIds: string[]) {
  for (let i = 0; i < albumIds.length; i += CHUNK) {
    for (const dto of await getItemsByIds(api, userId, albumIds.slice(i, i + CHUNK))) await cacheAlbum(toAlbum(dto), null);
  }
  for (let i = 0; i < trackIds.length; i += CHUNK) {
    for (const dto of await getItemsByIds(api, userId, trackIds.slice(i, i + CHUNK))) await cacheTrack(toTrack(dto));
  }
}
