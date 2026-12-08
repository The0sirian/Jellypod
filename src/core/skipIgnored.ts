import { getAllAlbums, getArtists, getGenres, getSongs } from '../api/library';
import type { Track } from '../api/types';
import { getCurrent } from '../auth/SessionContext';
import { getKv, setKv } from '../db/database';
import { networkStore } from '../sync/sync';
import { effectiveIgnored, ignoredStore } from './ignored';
import { settingsStore } from './settings';

/**
 * Leaves ignored songs out of shuffles, mixes and quizzes (App Settings > Skip Ignored). What you pick yourself still
 * plays. A song is out when it is ignored itself, or its album, artist or genre is.
 */
const KEY = 'ignoredSongs';

let songs: Promise<Set<string>> | null = null;
// Anything ignored or un-ignored changes the list.
ignoredStore.subscribe(() => { songs = null; });

/** The list as it was the last time online. */
const kept = async () => new Set(await getKv<string[]>(KEY) ?? []);

/** The songs of every ignored album, artist and genre. */
async function collect(): Promise<Set<string>> {
  const { api, session } = getCurrent();
  if (!api || !session) return kept();
  const user = session.userId;
  const [albums, artists, genres] = await Promise.all([getAllAlbums(api, user), getArtists(api, user), getGenres(api, user)]);
  const out = <T extends { id: string; ignored?: boolean }>(list: T[]) => list.filter((i) => effectiveIgnored(i.id, i.ignored));
  const lists = await Promise.all([
    ...out(albums).map((a) => getSongs(api, user, { parentId: a.id })),
    ...out(artists).map((a) => getSongs(api, user, { artistId: a.id })),
    ...out(genres).map((g) => getSongs(api, user, { genreId: g.id })),
  ]);
  const ids = lists.flat().map((t) => t.id);
  await setKv(KEY, ids);
  return new Set(ids);
}

export async function withoutIgnored(tracks: Track[]): Promise<Track[]> {
  if (!settingsStore.get().skipIgnored) return tracks;
  let skip: Set<string>;
  try {
    // Offline never waits for a request started while the server still seemed to be there.
    skip = await (networkStore.get().online ? (songs ??= collect()) : kept());
  } catch (e) {
    console.warn('[ignore] list not available:', e instanceof Error ? e.message : e);
    songs = null;
    skip = await kept();
  }
  return tracks.filter((t) => !skip.has(t.id) && !effectiveIgnored(t.id, t.ignored) && !(t.albumId && effectiveIgnored(t.albumId)));
}
