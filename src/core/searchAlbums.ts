/**
 * The albums a search shows: named like what was typed, then those by a matching artist or holding a matching song.
 * `typed` is already in plain form. `close` (near spellings) is only used when nothing contains it.
 */
export function searchAlbums<A extends { id: string; name: string; artist: string }>(
  albums: A[],
  tracks: { name: string; artist: string; albumId?: string }[],
  typed: string,
  plain: (s: string) => string,
  close: () => A[],
): A[] {
  const has = (s: string) => plain(s).includes(typed);
  const inside = new Set(tracks.filter((t) => has(t.name) || has(t.artist)).map((t) => t.albumId));
  const named = albums.filter((a) => has(a.name));
  const related = albums.filter((a) => !has(a.name) && (has(a.artist) || inside.has(a.id)));
  return named.length || related.length ? [...named, ...related] : close();
}
