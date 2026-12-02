/**
 * Sorting for the Music lists and Cover Flow. Each kind of list has a SortConfig (what it can be sorted by),
 * and the user's choice for it is saved under the config's id, so every list of that kind shares one choice
 * (the Albums lists and Cover Flow, for example, are all "albums").
 */

export interface SortOption {
  key: string;
  label: string;
  /** Words for [ascending, descending], shown next to "Order". */
  orders: [string, string];
  /** Sorts by a name, so the fast-scroll letter indicator makes sense. */
  alpha?: boolean;
}

export interface SortConfig {
  id: string;
  options: SortOption[];
}

export interface SortChoice {
  key: string;
  desc: boolean;
}

const AZ: [string, string] = ['A to Z', 'Z to A'];
const TITLE: SortOption = { key: 'title', label: 'Title', orders: AZ, alpha: true };
const NAME: SortOption = { key: 'name', label: 'Name', orders: AZ, alpha: true };
/** Newest first when ascending: the sort key is the negative date, so a bigger (newer) date sorts first. */
const RECENT: SortOption = { key: 'added', label: 'Recently added', orders: ['Newest first', 'Oldest first'] };
const LENGTH: SortOption = { key: 'length', label: 'Length', orders: ['Shortest first', 'Longest first'] };

export const ALBUM_SORT: SortConfig = {
  id: 'albums',
  options: [
    { key: 'album', label: 'Album', orders: AZ, alpha: true },
    { key: 'artist', label: 'Artist', orders: AZ, alpha: true },
    { key: 'year', label: 'Year', orders: ['Oldest first', 'Newest first'] },
    LENGTH,
    RECENT,
  ],
};

export const ARTIST_SORT: SortConfig = { id: 'artists', options: [NAME, RECENT] };
export const GENRE_SORT: SortConfig = { id: 'genres', options: [NAME] };
export const PLAYLIST_SORT: SortConfig = {
  id: 'playlists',
  options: [NAME, { key: 'size', label: 'Size', orders: ['Smallest first', 'Largest first'] }, RECENT],
};

const SONG_OPTIONS: SortOption[] = [
  TITLE,
  { key: 'artist', label: 'Artist', orders: AZ, alpha: true },
  { key: 'album', label: 'Album', orders: AZ, alpha: true },
  LENGTH,
  RECENT,
];

export const SONG_SORT: SortConfig = { id: 'songs', options: SONG_OPTIONS };
/** Recently Played keeps its own order (most recent first); the only choice is to reverse it. */
export const RECENT_SORT: SortConfig = {
  id: 'recent',
  options: [{ key: 'order', label: 'Played', orders: ['Most recent first', 'Oldest first'] }],
};
export const ALBUM_TRACK_SORT: SortConfig = {
  id: 'album-tracks',
  options: [{ key: 'order', label: 'Track order', orders: ['As on album', 'Reversed'] }, TITLE, LENGTH],
};
export const PLAYLIST_TRACK_SORT: SortConfig = {
  id: 'playlist-tracks',
  options: [{ key: 'order', label: 'Playlist order', orders: ['As saved', 'Reversed'] }, ...SONG_OPTIONS],
};

/** The saved choice for a list, or its first option (ascending) when nothing valid is saved. */
export function currentSort(config: SortConfig, sorts: Record<string, SortChoice>): SortChoice {
  const saved = sorts[config.id];
  if (saved && config.options.some((o) => o.key === saved.key)) return saved;
  return { key: config.options[0].key, desc: false };
}

export function sortOption(config: SortConfig, choice: SortChoice): SortOption {
  return config.options.find((o) => o.key === choice.key) ?? config.options[0];
}

/**
 * A name as it is sorted: without a leading "The", "A" or "An" (Jellyfin's default), so "The Beatles" files under B.
 * The letter indicator uses the same rule (indexChar in LetterBadge.tsx).
 */
export const sortableName = (name: string) => name.trim().replace(/^(the|a|an)\s+(?=\S)/i, '');

/**
 * The letter or number a name is filed under (for the letter indicator and Download All). Leading
 * "The", "A" and "An" are skipped, accents are dropped, and anything else (symbols, other scripts) is "#".
 */
export function indexChar(name: string): string {
  const first = sortableName(name).normalize('NFD')[0]?.toUpperCase() ?? '';
  return /[A-Z0-9]/.test(first) ? first : '#';
}

const text = (a: string, b: string) =>
  sortableName(a).localeCompare(sortableName(b), undefined, { sensitivity: 'base', numeric: true });

/**
 * Sorted copy. `keys` gives each option's value for an item (a string or a number); ties fall back to
 * `tieBreak` A to Z. The "order" option means the list's own order: ascending leaves it, descending reverses it.
 */
export function sortBy<T>(
  list: T[],
  choice: SortChoice,
  keys: Record<string, (item: T) => string | number>,
  tieBreak: (item: T) => string,
): T[] {
  if (choice.key === 'order') return choice.desc ? [...list].reverse() : list;
  const get = keys[choice.key];
  if (!get) return list;
  const dir = choice.desc ? -1 : 1;
  return [...list].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    const r = typeof x === 'number' && typeof y === 'number' ? x - y : text(String(x), String(y));
    return r !== 0 ? r * dir : text(tieBreak(a), tieBreak(b));
  });
}

/** The text an item is filed under for the letter indicator, or undefined when the sort isn't by name. */
export function sortKeyText<T>(
  config: SortConfig,
  choice: SortChoice,
  keys: Record<string, (item: T) => string | number>,
  item: T,
): string | undefined {
  if (!sortOption(config, choice).alpha) return undefined;
  return String(keys[choice.key]?.(item) ?? '');
}
