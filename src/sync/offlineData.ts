import type { Api } from '@jellyfin/sdk';
import type { Album } from '../api/types';
import { getArtists, getItemsByIds, getPlaylists, getPlaylistTracks, toAlbum, toTrack } from '../api/library';
import { getCurrent } from '../auth/SessionContext';
import {
  cacheAlbum, cacheTrack, getCachedAlbums, getCachedLyrics, getCachedPlaylists, getCachedTracks, getDownloads, getKv, readAlbumImage, replaceCachedPlaylists, setKv, type CachedPlaylist,
} from '../db/database';
import { moveDownload, pruneAlbums, removeImage, refreshCover, savePlaylistCover } from '../downloads/manager';
import { createStore } from '../lib/store';
import { refreshLyrics } from '../lyrics/lyrics';
import { flushEdits, pendingEdits } from './edits';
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

/**
 * What the last sync saw: each album's cover tag, and each song's change marker (Jellyfin's Etag). Covers and lyrics
 * are only fetched again when these differ.
 */
type Seen = Record<string, string>;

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
    // First: the server's playlists and flags replace what is kept here.
    await flushEdits();
    if ((await pendingEdits()).length) throw new Error('Changes not sent yet');
    const [albums, tracks] = await Promise.all([getCachedAlbums(), getCachedTracks()]);
    // Downloads without kept details are asked about too.
    const downloaded = (await getDownloads()).map((d) => d.item_id);
    const asked = [...new Set([...tracks.map((t) => t.id), ...downloaded])];
    const tags = new Map<string, string>();
    const found = await refreshItems(api, session.userId, albums.map((a) => a.id), asked, tags);
    const covers = (await getKv<Seen>('coverTags')) ?? {};
    await refreshAlbums(api, session.userId, covers);
    const seen = (await getKv<Seen>('songTags')) ?? {};

    const songs: { item_id: string }[] = [];
    for (const d of await getDownloads()) {
      if (d.status !== 'done' || !found.has(d.item_id) || seen[d.item_id] === tags.get(d.item_id)) continue;
      // A new download got its lyrics while downloading: only remember its marker.
      if (seen[d.item_id] === undefined && (await getCachedLyrics(d.item_id)) !== null) seen[d.item_id] = tags.get(d.item_id) ?? '';
      else songs.push(d);
    }
    for (const [i, d] of songs.entries()) {
      progress('Lyrics', i + 1, songs.length);
      await refreshLyrics(d.item_id);
      seen[d.item_id] = tags.get(d.item_id) ?? '';
      // Kept as it goes: an interrupted sync doesn't start over.
      await setKv('songTags', seen);
    }
    await setKv('songTags', seen);

    const favoriteArtists = await getArtists(api, session.userId, undefined, true);
    await setKv('favoriteArtists', favoriteArtists.map((a) => a.name));

    const kept: CachedPlaylist[] = [];
    const playlists = await getPlaylists(api, session.userId);
    const before = new Map((await getCachedPlaylists()).map((p) => [p.id, p]));
    for (const [i, p] of playlists.entries()) {
      progress('Checking playlists', i + 1, playlists.length);
      const items = await getPlaylistTracks(api, session.userId, p.id);
      const old = before.get(p.id);
      const fresh = p.imageTag && (!old?.imageFile || old.imageTag !== p.imageTag) ? await savePlaylistCover(p.id, p.imageTag) : undefined;
      // A failed fetch keeps the old cover; a cover removed on the server is dropped.
      const cover = !p.imageTag ? {} : fresh ? { imageFile: fresh, imageTag: p.imageTag } : { imageFile: old?.imageFile, imageTag: old?.imageTag };
      if (old?.imageFile && old.imageFile !== cover.imageFile) await removeImage(old.imageFile);
      kept.push({ id: p.id, name: p.name, added: p.added, favorite: p.favorite, ...cover, trackIds: items.map((t) => t.id) });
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
async function refreshItems(api: Api, userId: string, albumIds: string[], trackIds: string[], tags?: Map<string, string>) {
  for (let i = 0; i < albumIds.length; i += CHUNK) {
    for (const dto of await getItemsByIds(api, userId, albumIds.slice(i, i + CHUNK))) await cacheAlbum(toAlbum(dto), null);
  }
  const found = new Set<string>();
  for (let i = 0; i < trackIds.length; i += CHUNK) {
    if (tags) progress('Checking songs', Math.min(i + CHUNK, trackIds.length), trackIds.length);
    for (const dto of await getItemsByIds(api, userId, trackIds.slice(i, i + CHUNK))) {
      await cacheTrack(toTrack(dto));
      found.add(dto.Id!);
      tags?.set(dto.Id!, dto.Etag ?? '');
    }
  }
  return found;
}

/** Follows songs that moved to another album, then refreshes the downloaded albums and changed covers. */
async function refreshAlbums(api: Api, userId: string, covers: Seen) {
  const downloaded = new Set((await getDownloads()).map((d) => d.item_id));
  for (const t of await getCachedTracks()) {
    if (t.albumId && downloaded.has(t.id)) await moveDownload(t.id, t.albumId);
  }
  const ids = [...new Set((await getDownloads()).map((d) => d.album_id).filter((id): id is string => !!id))];
  const changed: { album: Album; tag: string }[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    for (const dto of await getItemsByIds(api, userId, ids.slice(i, i + CHUNK))) {
      const album = toAlbum(dto);
      await cacheAlbum(album, null);
      const tag = dto.ImageTags?.Primary;
      if (!tag || covers[album.id] === tag) continue;
      // A newly downloaded album already has this cover: only remember it.
      if (covers[album.id] === undefined && readAlbumImage(album.id)) covers[album.id] = tag;
      else changed.push({ album, tag });
    }
  }
  for (const [i, { album, tag }] of changed.entries()) {
    progress('Covers', i + 1, changed.length);
    if (await refreshCover(album)) {
      covers[album.id] = tag;
      await setKv('coverTags', covers);
    }
  }
  await setKv('coverTags', covers);
  await pruneAlbums();
}
