import * as api from '../api/library';
import type { Album, Artist, Genre, Playlist, Track } from '../api/types';
import { imageUrl } from '../api/urls';
import { getCurrent } from '../auth/SessionContext';
import { getCachedAlbums, getCachedPlaylists, getCachedTracks, getKv } from '../db/database';
import { downloadStore, imageFileUri } from '../downloads/manager';
import { networkStore } from '../sync/sync';
import { albumsWithSongs, artistsOf, matches, recentlyAdded } from './offlineFilter';

/**
 * The music library for screens: from the server, or from what is downloaded when offline. Everything comes with
 * `art`, a cover that can be shown as it is (a saved file offline).
 */
export type Art<T> = T & { art: string | null };
export interface AlbumFilter { artistId?: string; genreId?: string; favorite?: boolean }

const online = () => networkStore.get().online;
const authed = () => {
  const { api: client, session } = getCurrent();
  if (!client || !session) throw new Error('Not signed in');
  return { client, session, user: session.userId };
};

function remote<T extends { imageItemId?: string }>(items: T[], size = 400): Art<T>[] {
  const { session } = authed();
  return items.map((i) => ({ ...i, art: i.imageItemId ? imageUrl(session, i.imageItemId, size) : null }));
}

const byDisc = (a: Track, b: Track) => (a.discNumber ?? 0) - (b.discNumber ?? 0) || (a.indexNumber ?? 0) - (b.indexNumber ?? 0);

/** What is downloaded. */
async function local() {
  const rows = downloadStore.get().rows;
  const [cachedAlbums, cachedTracks] = await Promise.all([getCachedAlbums(), getCachedTracks()]);
  const covers = new Map(cachedAlbums.map((a) => [a.id, a.imageFile ? imageFileUri(a.imageFile) : null]));
  const tracks: Art<Track>[] = cachedTracks
    .filter((t) => rows[t.id]?.status === 'done')
    .map((t) => ({ ...t, art: (t.albumId && covers.get(t.albumId)) || null }));
  const albums: Art<Album>[] = albumsWithSongs(cachedAlbums, tracks).map((a) => ({ ...a, art: covers.get(a.id) ?? null }));
  return { albums, tracks };
}

type Local = Awaited<ReturnType<typeof local>>;

/** An album's genres; when it has none of its own, those of its downloaded songs. */
const genresOf = (l: Local, a: Album): string[] =>
  a.genres?.length ? a.genres : [...new Set(l.tracks.filter((t) => t.albumId === a.id).flatMap((t) => t.genres ?? []))];

export async function albums(q: AlbumFilter = {}): Promise<Art<Album>[]> {
  if (online()) {
    const { client, user } = authed();
    return remote(await api.getAlbums(client, user, q));
  }
  const l = await local();
  return l.albums.filter((a) =>
    (!q.artistId || a.artist === q.artistId) && (!q.genreId || genresOf(l, a).includes(q.genreId)) && (!q.favorite || a.favorite));
}

/** The albums with downloaded songs, also while online. */
export const downloadedAlbums = async () => (await local()).albums;

export async function artists(favorite = false): Promise<Art<Artist>[]> {
  if (online()) {
    const { client, user } = authed();
    return remote(await api.getArtists(client, user, undefined, favorite), 120);
  }
  const l = await local();
  const favorites = new Set((await getKv<string[]>('favoriteArtists')) ?? []);
  return artistsOf(l.albums, favorites)
    .filter((a) => !favorite || a.favorite)
    .map((a) => ({ ...a, art: l.albums.find((x) => x.artist === a.name)?.art ?? null }));
}

export async function songs(favorite = false): Promise<Art<Track>[]> {
  if (online()) {
    const { client, user } = authed();
    return remote(await api.getSongs(client, user, { favorite }), 120);
  }
  return (await local()).tracks.filter((t) => !favorite || t.favorite);
}

export async function genres(): Promise<Genre[]> {
  if (online()) {
    const { client, user } = authed();
    return api.getGenres(client, user);
  }
  const l = await local();
  return [...new Set(l.albums.flatMap((a) => genresOf(l, a)))].map((name) => ({ id: name, name }));
}

/** Offline: the playlists with downloaded songs, counting only those. */
export async function playlists(): Promise<Art<Playlist>[]> {
  if (online()) {
    const { client, user } = authed();
    return remote(await api.getPlaylists(client, user), 120);
  }
  const byId = new Map((await local()).tracks.map((t) => [t.id, t]));
  return (await getCachedPlaylists()).flatMap((p) => {
    const have = p.trackIds.map((id) => byId.get(id)).filter((t): t is Art<Track> => !!t);
    return have.length
      ? [{ id: p.id, name: p.name, count: have.length, added: p.added, favorite: p.favorite, art: p.imageFile ? imageFileUri(p.imageFile) : have.find((t) => t.art)?.art ?? null }]
      : [];
  });
}

export async function album(id: string): Promise<{ album: Art<Album>; tracks: Art<Track>[] }> {
  if (online()) {
    const { client, user } = authed();
    const [found, tracks] = await Promise.all([api.getAlbum(client, user, id), api.getAlbumTracks(client, user, id)]);
    return { album: remote([found], 800)[0], tracks: remote(tracks, 120) };
  }
  const l = await local();
  const found = l.albums.find((a) => a.id === id);
  if (!found) throw new Error('This album is not downloaded');
  return { album: found, tracks: l.tracks.filter((t) => t.albumId === id).sort(byDisc) };
}

export async function playlistTracks(id: string): Promise<Art<Track>[]> {
  if (online()) {
    const { client, user } = authed();
    return remote(await api.getPlaylistTracks(client, user, id), 120);
  }
  const byId = new Map((await local()).tracks.map((t) => [t.id, t]));
  const found = (await getCachedPlaylists()).find((p) => p.id === id);
  return (found?.trackIds ?? []).map((t) => byId.get(t)).filter((t): t is Art<Track> => !!t);
}

export const recent = async (n = 30) => recentlyAdded(await albums(), n);

export async function search(term: string): Promise<{ artists: Art<Artist>[]; albums: Art<Album>[]; tracks: Art<Track>[] }> {
  if (online()) {
    const { client, user } = authed();
    const r = await api.withRelatedAlbums(client, user, await api.searchLibrary(client, user, term));
    return { artists: remote(r.artists, 120), albums: remote(r.albums, 120), tracks: remote(r.tracks, 120) };
  }
  const l = await local();
  return {
    artists: artistsOf(l.albums, new Set()).filter((a) => matches(a.name, term))
      .map((a) => ({ ...a, art: l.albums.find((x) => x.artist === a.name)?.art ?? null })),
    albums: l.albums.filter((a) => matches(a.name, term)),
    tracks: l.tracks.filter((t) => matches(t.name, term)),
  };
}
