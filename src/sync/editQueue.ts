/** Changes made without the server, waiting to be sent. No imports: scripts/test-edit-queue.mjs runs this as it is. */
export type Edit =
  | { kind: 'favorite'; id: string; on: boolean }
  | { kind: 'ignore'; id: string; on: boolean }
  | { kind: 'add'; playlistId: string; trackId: string }
  | { kind: 'remove'; playlistId: string; trackId: string }
  | { kind: 'create'; playlistId: string; name: string; trackIds: string[] };

/** A playlist made offline has this kind of id until the server gives it a real one. */
export const isLocalPlaylist = (id: string) => id.startsWith('local-');

/** The queue with one more change in it, leaving out what the new change makes pointless. */
export function queueEdit(queue: Edit[], edit: Edit): Edit[] {
  if (edit.kind === 'favorite' || edit.kind === 'ignore') {
    return [...queue.filter((e) => !(e.kind === edit.kind && e.id === edit.id)), edit];
  }
  if (edit.kind === 'create') return [...queue, edit];
  const { kind, playlistId, trackId } = edit;
  // A playlist the server doesn't have yet: change what it will be made with.
  if (isLocalPlaylist(playlistId)) {
    return queue.map((e) => (e.kind !== 'create' || e.playlistId !== playlistId ? e
      : { ...e, trackIds: kind === 'add' ? [...e.trackIds, trackId] : e.trackIds.filter((id) => id !== trackId) }));
  }
  if (kind === 'remove') {
    // Taking out a song that was only added offline: neither needs sending.
    const added = queue.findIndex((e) => e.kind === 'add' && e.playlistId === playlistId && e.trackId === trackId);
    if (added >= 0) return queue.filter((_, i) => i !== added);
  }
  return [...queue, edit];
}
