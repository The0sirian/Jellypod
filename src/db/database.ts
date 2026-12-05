import type { Play } from '../core/yearStats';
import * as SQLite from 'expo-sqlite';
import type { Album, Track } from '../api/types';

export type DownloadStatus = 'queued' | 'downloading' | 'paused' | 'done' | 'error';

export interface DownloadRow {
  item_id: string;
  album_id: string | null;
  status: DownloadStatus;
  /** File name relative to the downloads folder (the app container path changes on re-sign). */
  file_name: string;
  bytes_written: number;
  bytes_total: number;
  resume_data: string | null;
  error: string | null;
  created_at: number;
}

export interface PendingProgressRow {
  item_id: string;
  position: number;
  played: number;
  updated_at: number;
}

let db: SQLite.SQLiteDatabase | null = null;

export function getDb(): SQLite.SQLiteDatabase {
  if (db) return db;
  db = SQLite.openDatabaseSync('jellypod.db');
  db.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS downloads (
      item_id TEXT PRIMARY KEY NOT NULL,
      album_id TEXT,
      status TEXT NOT NULL,
      file_name TEXT NOT NULL,
      bytes_written INTEGER NOT NULL DEFAULT 0,
      bytes_total INTEGER NOT NULL DEFAULT 0,
      resume_data TEXT,
      error TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tracks (id TEXT PRIMARY KEY NOT NULL, album_id TEXT, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS albums (id TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL, image_file TEXT);
    CREATE TABLE IF NOT EXISTS pending_progress (
      item_id TEXT PRIMARY KEY NOT NULL,
      position REAL NOT NULL,
      played INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS year_plays (played_at INTEGER NOT NULL, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS pending_plays (item_id TEXT NOT NULL, played_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS local_positions (item_id TEXT PRIMARY KEY NOT NULL, position REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS lyrics (item_id TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS history (played_at INTEGER NOT NULL, item_id TEXT NOT NULL, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS playlists (id TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL, track_ids TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS page_cache (key TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL);
  `);
  return db;
}

// ---- metadata cache ----

export async function cacheAlbum(album: Album, imageFile: string | null) {
  await getDb().runAsync(
    'INSERT OR REPLACE INTO albums (id, json, image_file) VALUES (?, ?, COALESCE(?, (SELECT image_file FROM albums WHERE id = ?)))',
    album.id, JSON.stringify(album), imageFile, album.id,
  );
}

/** The kept cover's file name of a downloaded album (read at once, for the lock screen). */
export function readAlbumImage(albumId: string): string | null {
  return getDb().getFirstSync<{ image_file: string | null }>('SELECT image_file FROM albums WHERE id = ?', albumId)?.image_file ?? null;
}

export async function cacheTrack(track: Track) {
  await getDb().runAsync('INSERT OR REPLACE INTO tracks (id, album_id, json) VALUES (?, ?, ?)', track.id, track.albumId ?? null, JSON.stringify(track));
}

export async function getCachedAlbums(): Promise<(Album & { imageFile: string | null })[]> {
  const rows = await getDb().getAllAsync<{ json: string; image_file: string | null }>('SELECT json, image_file FROM albums');
  return rows.map((r) => ({ ...(JSON.parse(r.json) as Album), imageFile: r.image_file }));
}

export async function getCachedTracks(): Promise<Track[]> {
  const rows = await getDb().getAllAsync<{ json: string }>('SELECT json FROM tracks');
  return rows.map((r) => JSON.parse(r.json) as Track);
}

// ---- playlists and favourites, kept for offline browsing ----

export interface CachedPlaylist {
  id: string;
  name: string;
  added?: number;
  favorite?: boolean;
  /** The playlist's own cover as last synced: its file and the server's tag for it. */
  imageFile?: string;
  imageTag?: string;
  /** Song ids in playlist order (also songs that aren't downloaded). */
  trackIds: string[];
}

/** Replaces the kept playlists with the server's current ones. */
export async function replaceCachedPlaylists(list: CachedPlaylist[]) {
  const d = getDb();
  await d.withTransactionAsync(async () => {
    await d.runAsync('DELETE FROM playlists');
    for (const p of list) {
      const { trackIds, ...info } = p;
      await d.runAsync('INSERT INTO playlists (id, json, track_ids) VALUES (?, ?, ?)', p.id, JSON.stringify(info), JSON.stringify(trackIds));
    }
  });
}

export async function getCachedPlaylists(): Promise<CachedPlaylist[]> {
  const rows = await getDb().getAllAsync<{ json: string; track_ids: string }>('SELECT json, track_ids FROM playlists');
  return rows.map((r) => ({ ...(JSON.parse(r.json) as Omit<CachedPlaylist, 'trackIds'>), trackIds: JSON.parse(r.track_ids) as string[] }));
}

export async function setKv(key: string, value: unknown) {
  await getDb().runAsync('INSERT OR REPLACE INTO kv (key, json) VALUES (?, ?)', key, JSON.stringify(value));
}

export async function getKv<T>(key: string): Promise<T | null> {
  const r = await getDb().getFirstAsync<{ json: string }>('SELECT json FROM kv WHERE key = ?', key);
  return r ? (JSON.parse(r.json) as T) : null;
}

// ---- library cache: the lists as last loaded from the server, so they open at once next time ----

/** Read straight away (not async), so a list can show its saved rows on the very first render. */
export function readPageCache(key: string): unknown {
  try {
    const r = getDb().getFirstSync<{ json: string }>('SELECT json FROM page_cache WHERE key = ?', key);
    return r ? JSON.parse(r.json) : undefined;
  } catch {
    return undefined;
  }
}

export function writePageCache(key: string, data: unknown) {
  void getDb()
    .runAsync('INSERT OR REPLACE INTO page_cache (key, json) VALUES (?, ?)', key, JSON.stringify(data))
    .catch(() => {});
}

/** Forgets the saved lists (signing out: they belong to that server and user). */
export function clearPageCache() {
  try { getDb().execSync('DELETE FROM page_cache'); } catch { /* nothing to clear */ }
}

// ---- downloads ----

export async function getDownloads(): Promise<DownloadRow[]> {
  return getDb().getAllAsync<DownloadRow>('SELECT * FROM downloads ORDER BY created_at');
}

export async function getDownload(itemId: string): Promise<DownloadRow | null> {
  return getDb().getFirstAsync<DownloadRow>('SELECT * FROM downloads WHERE item_id = ?', itemId);
}

export async function insertDownload(row: Pick<DownloadRow, 'item_id' | 'album_id' | 'file_name'>) {
  await getDb().runAsync(
    "INSERT OR IGNORE INTO downloads (item_id, album_id, status, file_name, created_at) VALUES (?, ?, 'queued', ?, ?)",
    row.item_id, row.album_id, row.file_name, Date.now(),
  );
}

export async function updateDownload(itemId: string, patch: Partial<Omit<DownloadRow, 'item_id'>>) {
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  if (!keys.length) return;
  const sql = `UPDATE downloads SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE item_id = ?`;
  await getDb().runAsync(sql, ...keys.map((k) => (patch[k] ?? null) as SQLite.SQLiteBindValue), itemId);
}

export async function deleteDownloadRow(itemId: string) {
  await getDb().runAsync('DELETE FROM downloads WHERE item_id = ?', itemId);
}

/** Removes album metadata once no downloaded tracks reference it. Returns image file names to delete. */
export async function pruneOrphans(): Promise<string[]> {
  const d = getDb();
  await d.runAsync('DELETE FROM tracks WHERE id NOT IN (SELECT item_id FROM downloads)');
  const orphans = await d.getAllAsync<{ image_file: string | null }>(
    'SELECT image_file FROM albums WHERE id NOT IN (SELECT album_id FROM downloads WHERE album_id IS NOT NULL)',
  );
  await d.runAsync('DELETE FROM albums WHERE id NOT IN (SELECT album_id FROM downloads WHERE album_id IS NOT NULL)');
  return orphans.map((o) => o.image_file).filter((f): f is string => !!f);
}

// ---- playback progress ----

export async function savePendingProgress(itemId: string, position: number, played: boolean) {
  await getDb().runAsync(
    'INSERT OR REPLACE INTO pending_progress (item_id, position, played, updated_at) VALUES (?, ?, MAX(?, COALESCE((SELECT played FROM pending_progress WHERE item_id = ?), 0)), ?)',
    itemId, position, played ? 1 : 0, itemId, Date.now(),
  );
}

export async function getPendingProgress(): Promise<PendingProgressRow[]> {
  return getDb().getAllAsync<PendingProgressRow>('SELECT * FROM pending_progress ORDER BY updated_at');
}

export async function clearPendingProgress(itemId: string, updatedAt: number) {
  await getDb().runAsync('DELETE FROM pending_progress WHERE item_id = ? AND updated_at = ?', itemId, updatedAt);
}

/** Plays the server hasn't heard of yet, one row each; a row goes once it has been sent. */
export async function logPendingPlay(itemId: string) {
  await getDb().runAsync('INSERT INTO pending_plays (item_id, played_at) VALUES (?, ?)', itemId, Date.now());
}

export async function getPendingPlays() {
  return getDb().getAllAsync<{ id: number; item_id: string; played_at: number }>('SELECT rowid AS id, item_id, played_at FROM pending_plays ORDER BY played_at');
}

export async function clearPendingPlay(id: number) {
  await getDb().runAsync('DELETE FROM pending_plays WHERE rowid = ?', id);
}

export async function setLocalPosition(itemId: string, position: number) {
  await getDb().runAsync('INSERT OR REPLACE INTO local_positions (item_id, position) VALUES (?, ?)', itemId, position);
}

export async function getLocalPosition(itemId: string): Promise<number> {
  const r = await getDb().getFirstAsync<{ position: number }>('SELECT position FROM local_positions WHERE item_id = ?', itemId);
  return r?.position ?? 0;
}

export async function clearAllData() {
  getDb().execSync('DELETE FROM downloads; DELETE FROM tracks; DELETE FROM albums; DELETE FROM pending_progress; DELETE FROM pending_plays; DELETE FROM year_plays; DELETE FROM local_positions; DELETE FROM playlists; DELETE FROM kv;');
}

// ---- lyrics ----

/** Lyrics kept on the phone as JSON (an empty list means the song has none), so they also work offline. */
export async function getCachedLyrics(itemId: string): Promise<string | null> {
  const r = await getDb().getFirstAsync<{ json: string }>('SELECT json FROM lyrics WHERE item_id = ?', itemId);
  return r?.json ?? null;
}

export async function cacheLyrics(itemId: string, json: string) {
  await getDb().runAsync('INSERT OR REPLACE INTO lyrics (item_id, json) VALUES (?, ?)', itemId, json);
}

// ---- year in music: every finished play, kept for good (Jellyfin only keeps a count and the last date) ----

export async function addYearPlay(t: Track) {
  const play = { id: t.id, name: t.name, artist: t.artist, album: t.albumName, duration: t.duration };
  await getDb().runAsync('INSERT INTO year_plays (played_at, json) VALUES (?, ?)', Date.now(), JSON.stringify(play));
}

export async function getYearPlays(): Promise<Play[]> {
  const rows = await getDb().getAllAsync<{ played_at: number; json: string }>('SELECT played_at, json FROM year_plays');
  return rows.map((r) => ({ ...(JSON.parse(r.json) as Omit<Play, 'playedAt'>), playedAt: r.played_at }));
}

// ---- recently played ----

/** Remembers that a song started playing. Only the last 300 plays are kept. */
export async function addHistory(track: Track) {
  await getDb().runAsync('INSERT INTO history (played_at, item_id, json) VALUES (?, ?, ?)', Date.now(), track.id, JSON.stringify(track));
  await getDb().runAsync('DELETE FROM history WHERE rowid <= (SELECT MAX(rowid) FROM history) - 300');
}

/** The most recently played songs, newest first, each song once (at its latest play). */
export async function getHistory(limit: number): Promise<Track[]> {
  const rows = await getDb().getAllAsync<{ json: string }>(
    'SELECT json FROM history WHERE rowid IN (SELECT MAX(rowid) FROM history GROUP BY item_id) ORDER BY rowid DESC LIMIT ?',
    limit,
  );
  return rows.map((r) => JSON.parse(r.json) as Track);
}
