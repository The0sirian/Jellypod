import type { Api } from '@jellyfin/sdk';
import { getArtists, getItemsByIds, getPlaylists, getPlaylistTracks, toAlbum, toTrack } from '../api/library';
import { getCurrent } from '../auth/SessionContext';
import {
  cacheAlbum, cacheTrack, getCachedAlbums, getCachedTracks, replaceCachedPlaylists, setKv, type CachedPlaylist,
} from '../db/database';
import { networkStore } from './sync';

/**
 * Keeps what offline browsing needs up to date while there is a connection: genres and favourite flags of the
 * downloaded albums and songs, the favourite artists, and the playlists (which songs are in them). Offline, the
 * Genres, Favorites, Playlists and Search pages are built from this and from the downloads. It refreshes when the
 * app starts, when the connection comes back, and whenever something new is queued for download.
 */

const MIN_GAP_MS = 10 * 60 * 1000;
const CHUNK = 50;

let running = false;
let again = false;
let lastRun = 0;

export async function refreshOfflineData(force = false) {
  const { api, session } = getCurrent();
  if (!api || !session || !networkStore.get().online) return;
  if (running) {
    again = again || force;
    return;
  }
  if (!force && Date.now() - lastRun < MIN_GAP_MS) return;
  running = true;
  try {
    await refresh(api, session.userId);
    lastRun = Date.now();
  } catch (e) {
    console.warn('[offline data] refresh failed:', e instanceof Error ? e.message : e);
  } finally {
    running = false;
    if (again) {
      again = false;
      void refreshOfflineData(true);
    }
  }
}

async function refresh(api: Api, userId: string) {
  // Albums and songs that are kept on the phone: genres and the favourite flag may have changed on the server.
  const albums = await getCachedAlbums();
  for (let i = 0; i < albums.length; i += CHUNK) {
    for (const dto of await getItemsByIds(api, userId, albums.slice(i, i + CHUNK).map((a) => a.id))) {
      await cacheAlbum(toAlbum(dto), null);
    }
  }
  const tracks = await getCachedTracks();
  for (let i = 0; i < tracks.length; i += CHUNK) {
    for (const dto of await getItemsByIds(api, userId, tracks.slice(i, i + CHUNK).map((t) => t.id))) {
      await cacheTrack(toTrack(dto));
    }
  }

  const favoriteArtists = await getArtists(api, userId, undefined, true);
  await setKv('favoriteArtists', favoriteArtists.map((a) => a.name));

  const playlists = await getPlaylists(api, userId);
  const kept: CachedPlaylist[] = [];
  for (const p of playlists) {
    const items = await getPlaylistTracks(api, userId, p.id);
    kept.push({ id: p.id, name: p.name, added: p.added, favorite: p.favorite, trackIds: items.map((t) => t.id) });
  }
  await replaceCachedPlaylists(kept);
}

/** Refreshes now and again each time the connection (or Offline Mode) lets the app go online. */
export function watchOfflineData() {
  void refreshOfflineData();
  let wasOnline = networkStore.get().online;
  return networkStore.subscribe(() => {
    const online = networkStore.get().online;
    if (online && !wasOnline) void refreshOfflineData();
    wasOnline = online;
  });
}
