import type { Api } from '@jellyfin/sdk';
import { setFavorite } from '../api/favorites';
import { setIgnored } from '../api/ignore';
import { addToPlaylist, createPlaylist, getPlaylistTracks, removeFromPlaylist } from '../api/library';
import { getCurrent } from '../auth/SessionContext';
import { getDb, getKv, setKv } from '../db/database';
import { isLocalPlaylist, queueEdit, type Edit } from './editQueue';

/**
 * Favourites, ignores and playlist changes made without the server: kept on the phone, shown in the offline lists at
 * once, and sent when the server answers again.
 */
const KEY = 'pendingEdits';

// One at a time, so a change made while sending can't be lost.
let last: Promise<unknown> = Promise.resolve();
function locked<T>(task: () => Promise<T>): Promise<T> {
  const run = last.then(task, task);
  last = run.catch(() => {});
  return run;
}

export const pendingEdits = async () => (await getKv<Edit[]>(KEY)) ?? [];

export const saveEdit = (edit: Edit) => locked(async () => setKv(KEY, queueEdit(await pendingEdits(), edit)));

/** The server already has this mark: an older one still waiting must not undo it. */
export const dropMark = (kind: 'favorite' | 'ignore', id: string) =>
  locked(async () => setKv(KEY, (await pendingEdits()).filter((e) => !(e.kind === kind && e.id === id))));

/** Writes a favourite or ignore mark into the kept details, which the offline lists are built from. */
export async function markCached(field: 'favorite' | 'ignored', id: string, on: boolean) {
  for (const table of ['tracks', 'albums', 'playlists']) {
    await getDb().runAsync(`UPDATE ${table} SET json = json_set(json, '$.${field}', json(?)) WHERE id = ?`, String(on), id);
  }
}

export async function cachedIgnored(id: string): Promise<boolean> {
  const r = await getDb().getFirstAsync<{ on: number | null }>(
    "SELECT json_extract(json, '$.ignored') AS \"on\" FROM (SELECT id, json FROM tracks UNION ALL SELECT id, json FROM albums) WHERE id = ?", id,
  );
  return !!r?.on;
}

/** A playlist change: shown on the phone straight away and queued. */
export async function editPlaylist(edit: Extract<Edit, { kind: 'add' | 'remove' | 'create' }>) {
  const db = getDb();
  if (edit.kind === 'create') {
    await db.runAsync('INSERT INTO playlists (id, json, track_ids) VALUES (?, ?, ?)',
      edit.playlistId, JSON.stringify({ id: edit.playlistId, name: edit.name, added: Date.now() }), JSON.stringify(edit.trackIds));
  } else {
    const row = await db.getFirstAsync<{ track_ids: string }>('SELECT track_ids FROM playlists WHERE id = ?', edit.playlistId);
    if (row) {
      const ids = JSON.parse(row.track_ids) as string[];
      const at = ids.indexOf(edit.trackId);
      if (edit.kind === 'add') ids.push(edit.trackId);
      else if (at >= 0) ids.splice(at, 1);
      await db.runAsync('UPDATE playlists SET track_ids = ? WHERE id = ?', JSON.stringify(ids), edit.playlistId);
    }
  }
  await saveEdit(edit);
}

/** Sends one change. Returns what is still left of it, which takes its place in the queue. */
async function send(api: Api, userId: string, e: Edit): Promise<Edit[] | void> {
  if (e.kind === 'favorite') return setFavorite(api, userId, e.id, e.on);
  if (e.kind === 'ignore') return setIgnored(api, userId, e.id, e.on);
  if (e.kind === 'create') {
    // A playlist needs at least the song it was made with; all of them taken out again means there is nothing to make.
    const [first, ...rest] = e.trackIds;
    if (!first) return;
    const made = await createPlaylist(api, userId, e.name, first);
    if (!made) return;
    // The kept playlist takes the server's id, so later changes to it are sent.
    await getDb().runAsync("UPDATE playlists SET id = ?, json = json_set(json, '$.id', ?) WHERE id = ?", made, made, e.playlistId);
    // The other songs wait as plain additions: a failure then never makes the playlist twice.
    return rest.map((trackId) => ({ kind: 'add' as const, playlistId: made, trackId }));
  }
  if (isLocalPlaylist(e.playlistId)) return;
  if (e.kind === 'add') return addToPlaylist(api, userId, e.playlistId, e.trackId);
  const entry = (await getPlaylistTracks(api, userId, e.playlistId)).find((t) => t.id === e.trackId)?.entryId;
  if (entry) await removeFromPlaylist(api, e.playlistId, entry);
}

/** Sends what is waiting, oldest first. Stops when the server can't be reached and tries again another time. */
export const flushEdits = () => locked(async () => {
  const { api, session } = getCurrent();
  if (!api || !session) return;
  let queue = await pendingEdits();
  while (queue.length) {
    let left: Edit[] = [];
    try {
      left = (await send(api, session.userId, queue[0])) ?? [];
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status ?? 0;
      // Refused for good (the song or playlist is gone): drop it, so it can't block the rest.
      if (status !== 400 && status !== 404) break;
    }
    queue = [...left, ...queue.slice(1)];
    await setKv(KEY, queue);
  }
});
