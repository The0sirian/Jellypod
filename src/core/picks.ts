/** Pure logic for playlists and home screen quick actions. No imports: scripts/test-picks.mjs runs this as it is. */

/** The list with the playlist that was added to last moved to the front. */
export function lastUsedFirst<T extends { id: string }>(list: T[], lastId: string | undefined): T[] {
  const at = list.findIndex((p) => p.id === lastId);
  return at > 0 ? [list[at], ...list.slice(0, at), ...list.slice(at + 1)] : list;
}

/** An album or playlist chosen for a quick action. */
export interface QuickPick { kind: 'album' | 'playlist'; id: string; name: string }

/** icon is an SF Symbol name. */
export interface QuickAction { title: string; icon: string; link: string }

/** What a long press on the app icon offers: Random Album, then the chosen albums and playlists. */
export function quickActions(picks: (QuickPick | null)[]): QuickAction[] {
  return [
    { title: 'Random Album', icon: 'dice', link: 'jellypod://play?random=album' },
    ...picks.filter((p): p is QuickPick => !!p).map((p) => ({
      title: p.name,
      icon: p.kind === 'album' ? 'square.stack' : 'music.note.list',
      link: `jellypod://play?${p.kind}Id=${encodeURIComponent(p.id)}`,
    })),
  ];
}
