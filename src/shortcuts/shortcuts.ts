import {
  getAlbumTracks, getGenres, getPlaylists, getPlaylistTracks, getRandomAlbum, getSongs, searchLibrary,
} from '../api/library';
import type { Track } from '../api/types';
import { getCurrent } from '../auth/SessionContext';
import { getCachedAlbums, getCachedPlaylists, getCachedTracks } from '../db/database';
import { downloadStore } from '../downloads/manager';
import { createStore } from '../lib/store';
import { selectDevice } from '../core/devices';
import { playAndShow } from '../core/pages';
import { withoutIgnored } from '../core/skipIgnored';
import { notConnected } from '../player/player';
import { confirmOnline, networkStore } from '../sync/sync';

/**
 * Siri Shortcuts. The Shortcuts app's "Open URLs" action opens links like `jellypod://play?album=Chromatica`; give the
 * shortcut a name ("Play Chromatica") and Siri runs it by voice. The link lands on app/play.tsx, which hands the request
 * here once the iPod screen is up. Without a connection the request is answered from the downloaded music.
 *
 *   albumId=ID  playlistId=ID (home screen quick actions)
 *   album=NAME  playlist=NAME  artist=NAME  genre=NAME  song=NAME  favorites=1  all=1  random=album|songs
 *   shuffle=1 (or 0) overrides the default: albums, playlists and songs play in order, the rest shuffled.
 */

export type ShortcutParams = Record<string, string | undefined>;

/** A shortcut waiting for the iPod screen to be ready (the link may open the app from scratch). */
export const shortcutStore = createStore<{ request: ShortcutParams | null }>({ request: null });

/** The parameters of a jellypod://play?... link. */
export function paramsOfLink(url: string): ShortcutParams {
  const params: ShortcutParams = {};
  for (const part of (url.split('?')[1] ?? '').split('&')) {
    const [key, value = ''] = part.split('=');
    if (key) params[decodeURIComponent(key)] = decodeURIComponent(value);
  }
  return params;
}

const isOn = (v: string | undefined) => v === '1' || v?.toLowerCase() === 'true' || v?.toLowerCase() === 'yes';

/** Ignores accents and capitals, so "beyonce" finds "Beyoncé". */
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** The exact match for a spoken name, otherwise the first one that contains it. */
function best<T>(items: T[], name: (item: T) => string, wanted: string): T | undefined {
  const w = norm(wanted);
  return items.find((i) => norm(name(i)) === w) ?? items.find((i) => norm(name(i)).includes(w));
}

interface Resolved { tracks: Track[]; shuffle: boolean }

const byDisc = (a: Track, b: Track) => (a.discNumber ?? 0) - (b.discNumber ?? 0) || (a.indexNumber ?? 0) - (b.indexNumber ?? 0);

async function resolveOnline(p: ShortcutParams): Promise<Resolved | null> {
  const { api, session } = getCurrent();
  if (!api || !session) return null;
  const user = session.userId;
  if (p.albumId) return { tracks: await getAlbumTracks(api, user, p.albumId), shuffle: false };
  if (p.playlistId) return { tracks: await getPlaylistTracks(api, user, p.playlistId), shuffle: false };
  if (p.album) {
    const found = await searchLibrary(api, user, p.album);
    const album = best(found.albums, (a) => a.name, p.album);
    return album ? { tracks: await getAlbumTracks(api, user, album.id), shuffle: false } : null;
  }
  if (p.playlist) {
    const playlist = best(await getPlaylists(api, user), (x) => x.name, p.playlist);
    return playlist ? { tracks: await getPlaylistTracks(api, user, playlist.id), shuffle: false } : null;
  }
  if (p.artist) {
    const found = await searchLibrary(api, user, p.artist);
    const artist = best(found.artists, (a) => a.name, p.artist);
    return artist ? { tracks: await getSongs(api, user, { artistId: artist.id }), shuffle: true } : null;
  }
  if (p.genre) {
    const genre = best(await getGenres(api, user), (g) => g.name, p.genre);
    return genre ? { tracks: await getSongs(api, user, { genreId: genre.id }), shuffle: true } : null;
  }
  if (p.song) {
    const found = await searchLibrary(api, user, p.song);
    const track = best(found.tracks, (t) => t.name, p.song);
    return track ? { tracks: [track], shuffle: false } : null;
  }
  if (isOn(p.favorites)) return { tracks: await getSongs(api, user, { favorite: true }), shuffle: true };
  if (p.random === 'album') {
    const album = await getRandomAlbum(api, user);
    return album ? { tracks: await getAlbumTracks(api, user, album.id), shuffle: false } : null;
  }
  if (p.random === 'songs' || isOn(p.all)) return { tracks: await getSongs(api, user, { random: true }), shuffle: true };
  return null;
}

async function resolveOffline(p: ShortcutParams): Promise<Resolved | null> {
  const rows = downloadStore.get().rows;
  const tracks = (await getCachedTracks()).filter((t) => rows[t.id]?.status === 'done');
  const albums = (await getCachedAlbums()).filter((a) => tracks.some((t) => t.albumId === a.id));
  const ofAlbum = (id: string) => tracks.filter((t) => t.albumId === id).sort(byDisc);
  if (p.albumId) return { tracks: ofAlbum(p.albumId), shuffle: false };
  if (p.playlistId) {
    const ids = (await getCachedPlaylists()).find((x) => x.id === p.playlistId)?.trackIds ?? [];
    const byId = new Map(tracks.map((t) => [t.id, t]));
    return { tracks: ids.map((id) => byId.get(id)).filter((t): t is Track => !!t), shuffle: false };
  }
  if (p.album) {
    const album = best(albums, (a) => a.name, p.album);
    return album ? { tracks: ofAlbum(album.id), shuffle: false } : null;
  }
  if (p.playlist) {
    const playlist = best(await getCachedPlaylists(), (x) => x.name, p.playlist);
    if (!playlist) return null;
    const byId = new Map(tracks.map((t) => [t.id, t]));
    return { tracks: playlist.trackIds.map((id) => byId.get(id)).filter((t): t is Track => !!t), shuffle: false };
  }
  if (p.artist) {
    const wanted = norm(p.artist);
    const list = tracks.filter((t) => norm(t.artist).includes(wanted));
    return list.length ? { tracks: list, shuffle: true } : null;
  }
  if (p.genre) {
    const wanted = norm(p.genre);
    const ids = new Set(albums.filter((a) => a.genres?.some((g) => norm(g) === wanted)).map((a) => a.id));
    const list = tracks.filter((t) => (t.albumId && ids.has(t.albumId)) || t.genres?.some((g) => norm(g) === wanted));
    return list.length ? { tracks: list, shuffle: true } : null;
  }
  if (p.song) {
    const track = best(tracks, (t) => t.name, p.song);
    return track ? { tracks: [track], shuffle: false } : null;
  }
  if (isOn(p.favorites)) return { tracks: tracks.filter((t) => t.favorite), shuffle: true };
  if (p.random === 'album') {
    const album = albums[Math.floor(Math.random() * albums.length)];
    return album ? { tracks: ofAlbum(album.id), shuffle: false } : null;
  }
  if (p.random === 'songs' || isOn(p.all)) return { tracks, shuffle: true };
  return null;
}

/** Finds what the link asks for and plays it, showing Now Playing. Returns what Siri should say. */
export async function runShortcut(p: ShortcutParams): Promise<string> {
  // A link can start the app away from home, before the first check has answered.
  await confirmOnline();
  const resolved = networkStore.get().online ? await resolveOnline(p) : await resolveOffline(p);
  if (!resolved || !resolved.tracks.length) {
    console.warn('[shortcut] nothing found for', JSON.stringify(p));
    if (!networkStore.get().online) notConnected();
    return 'Nothing found';
  }
  // Shuffles leave ignored songs out; an album, playlist or song asked for by name plays as it is.
  if (p.artist || p.genre || p.random || isOn(p.all)) {
    const wanted = await withoutIgnored(resolved.tracks);
    if (wanted.length) resolved.tracks = wanted;
  }
  const shuffle = p.shuffle === undefined ? resolved.shuffle : isOn(p.shuffle);
  const start = shuffle ? Math.floor(Math.random() * resolved.tracks.length) : 0;
  // Siri plays on the iPhone, whatever player was last looked at.
  selectDevice(null);
  return (await playAndShow(resolved.tracks, start, shuffle)) ? 'Playing' : 'Not connected to Jellyfin';
}
