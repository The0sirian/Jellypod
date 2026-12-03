import type { Album, Artist, Track } from '../api/types';

/** The albums that have at least one of these songs. */
export function albumsWithSongs<A extends Pick<Album, 'id'>>(albums: A[], tracks: Pick<Track, 'albumId'>[]): A[] {
  const have = new Set(tracks.map((t) => t.albumId));
  return albums.filter((a) => have.has(a.id));
}

/** The artists of these albums. Without a server an artist is known by name only, so the name is the id. */
export function artistsOf(albums: Pick<Album, 'artist' | 'added'>[], favorites: Set<string>): Artist[] {
  const byName = new Map<string, Artist>();
  for (const a of albums) {
    if (!a.artist) continue;
    const added = Math.max(byName.get(a.artist)?.added ?? 0, a.added ?? 0) || undefined;
    byName.set(a.artist, { id: a.artist, name: a.artist, favorite: favorites.has(a.artist), added });
  }
  return [...byName.values()];
}

/** The newest first. */
export const recentlyAdded = <A extends Pick<Album, 'added'>>(albums: A[], n: number): A[] =>
  [...albums].sort((a, b) => (b.added ?? 0) - (a.added ?? 0)).slice(0, n);

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Whether a name contains what was typed, ignoring accents and capitals. */
export const matches = (name: string, term: string) => plain(name).includes(plain(term));
