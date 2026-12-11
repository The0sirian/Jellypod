/** Pure logic for playlists and home screen quick actions. No imports: scripts/test-picks.mjs runs this as it is. */

/** The list with the playlist that was added to last moved to the front. */
export function lastUsedFirst<T extends { id: string }>(list: T[], lastId: string | undefined): T[] {
  const at = list.findIndex((p) => p.id === lastId);
  return at > 0 ? [list[at], ...list.slice(0, at), ...list.slice(at + 1)] : list;
}

/** What one of the quick actions does. */
export type QuickPick =
  | { kind: 'random-album' | 'shuffle-all' | 'favorites' }
  | { kind: 'album' | 'playlist'; id: string; name: string; shuffle?: boolean };

/** icon is an SF Symbol name. */
export interface QuickAction { title: string; icon: string; link: string }

/** iOS shows at most four on the app icon. */
export const QUICK_SLOTS = 4;

const FIXED = {
  'random-album': { title: 'Random Album', icon: 'dice', link: 'jellypod://play?random=album' },
  'shuffle-all': { title: 'Shuffle All Songs', icon: 'shuffle', link: 'jellypod://play?random=songs' },
  favorites: { title: 'Favorites', icon: 'heart', link: 'jellypod://play?favorites=1' },
};

export function quickAction(p: QuickPick): QuickAction {
  if (p.kind !== 'album' && p.kind !== 'playlist') return FIXED[p.kind];
  return {
    title: p.name,
    icon: p.kind === 'album' ? 'square.stack' : 'music.note.list',
    link: `jellypod://play?${p.kind}Id=${encodeURIComponent(p.id)}${p.shuffle ? '&shuffle=1' : ''}`,
  };
}

/** What a long press on the app icon offers: the filled slots, in order. */
export const quickActions = (slots: (QuickPick | null)[]): QuickAction[] =>
  slots.filter((p): p is QuickPick => !!p).slice(0, QUICK_SLOTS).map(quickAction);

/** The slots from the first version's settings: Random Album was fixed, with two chosen next to it. */
export const slotsFromPicks = (picks: (QuickPick | null)[]): (QuickPick | null)[] => [{ kind: 'random-album' }, ...picks];
