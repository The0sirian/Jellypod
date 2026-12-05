import * as FileSystem from 'expo-file-system/legacy';
import type { Album, Track } from '../api/types';
import { authHeaders, downloadUrl, imageUrl } from '../api/urls';
import { getCurrent } from '../auth/SessionContext';
import {
  cacheAlbum, cacheTrack, deleteDownloadRow, getDownload, getDownloads, insertDownload,
  pruneOrphans, updateDownload, type DownloadRow,
} from '../db/database';
import { createStore } from '../lib/store';
import { settingsStore } from '../core/settings';
import { ensureLyrics } from '../lyrics/lyrics';
import { excludeFromBackup } from '../player/nativeGapless';
import { syncNewDownloads } from '../sync/offlineData';
import { networkStore } from '../sync/sync';

/**
 * Foreground download queue built on expo-file-system's resumable downloads.
 * Works in Expo Go. Downloads only progress while the app is running; paused or
 * interrupted downloads resume from where they stopped on next launch.
 * TODO(custom-build): move to a native background URLSession so downloads continue with the app closed.
 */

const MAX_CONCURRENT = 2;
/**
 * Downloads live in the app's Documents folder, not in a cache: iOS keeps Documents when the app is updated or re-signed in
 * place (same bundle id). The music folder is left out of backups (see initDownloads). With file sharing on (app.json) the folder also shows up in the
 * Files app under On My iPhone > Jellypod. Only deleting the app, or installing it under a different bundle id, removes it.
 */
const MUSIC_DIR = `${FileSystem.documentDirectory}music/`;
const IMAGE_DIR = `${FileSystem.documentDirectory}images/`;

export const downloadStore = createStore<{ rows: Record<string, DownloadRow> }>({ rows: {} });

const active = new Map<string, FileSystem.DownloadResumable>();
let initialised = false;

/**
 * Why downloads aren't running right now, or null when they can: 'offline' (no connection, or Offline Mode is on),
 * or 'wifi' (Wi-Fi only is on and the phone is on mobile data). Waiting downloads carry on by themselves afterwards.
 */
export type DownloadBlock = 'offline' | 'wifi' | null;
export function downloadBlock(): DownloadBlock {
  const network = networkStore.get();
  if (!network.online) return 'offline';
  if (settingsStore.get().wifiOnlyDownloads && !network.wifi) return 'wifi';
  return null;
}

/** Pauses everything that is downloading but keeps it queued, so it resumes by itself when downloads are allowed again. */
async function suspendActive() {
  for (const [id, resumable] of [...active]) {
    active.delete(id);
    try {
      const saved = await resumable.pauseAsync();
      await persist(id, { status: 'queued', resume_data: saved.resumeData ?? null });
    } catch {
      await persist(id, { status: 'queued' });
    }
  }
}

/** Called when the connection, Offline Mode or the Wi-Fi only setting changes. */
function reconsider() {
  if (downloadBlock()) void suspendActive();
  else pump();
}

/** Paths are stored relative and resolved at runtime: the app container path changes when you re-sign. */
export const trackFileUri = (fileName: string) => MUSIC_DIR + fileName;
export const imageFileUri = (fileName: string) => IMAGE_DIR + fileName;

function setRow(id: string, patch: Partial<DownloadRow> | null) {
  downloadStore.set((s) => {
    const rows = { ...s.rows };
    if (patch === null) delete rows[id];
    else rows[id] = { ...(rows[id] as DownloadRow), ...patch };
    return { rows };
  });
}

async function persist(id: string, patch: Partial<DownloadRow>) {
  setRow(id, patch);
  await updateDownload(id, patch);
}

export async function initDownloads() {
  if (initialised) return;
  initialised = true;
  await FileSystem.makeDirectoryAsync(MUSIC_DIR, { intermediates: true }).catch(() => {});
  await FileSystem.makeDirectoryAsync(IMAGE_DIR, { intermediates: true }).catch(() => {});
  // The songs can be downloaded again, so they don't belong in the user's iCloud backup. (Covers are small and stay.)
  excludeFromBackup(MUSIC_DIR);
  const rows = await getDownloads();
  // One look at the music folder: a download marked as done whose file has gone missing (a cleared folder, a
  // restore from a backup without the files) is marked as failed, so it shows up and can be downloaded again
  // instead of silently refusing to play.
  const present = new Set(await FileSystem.readDirectoryAsync(MUSIC_DIR).catch(() => [] as string[]));
  for (const r of rows) {
    if (r.status === 'downloading') {
      r.status = 'queued';
      await updateDownload(r.item_id, { status: 'queued' });
    } else if (r.status === 'done' && !present.has(r.file_name)) {
      r.status = 'error';
      r.error = 'File missing';
      await updateDownload(r.item_id, { status: 'error', error: 'File missing' });
    }
  }
  downloadStore.set({ rows: Object.fromEntries(rows.map((r) => [r.item_id, r])) });
  // Pause and resume by themselves when the connection or the settings change.
  networkStore.subscribe(reconsider);
  settingsStore.subscribe(reconsider);
  pump();
}

function extensionFor(track: Track): string {
  const c = (track.container ?? 'mp3').split(',')[0].toLowerCase();
  if (c === 'mp4' || c === 'mov') return 'm4a';
  return c;
}

export async function downloadTracks(album: Album | null, tracks: Track[]) {
  const { session } = getCurrent();
  if (!session) throw new Error('Not signed in');
  await initDownloads();

  if (album) {
    let imageFile: string | null = null;
    // The cover is skipped when there is no connection or Offline Mode is on.
    if (album.imageItemId && networkStore.get().online) {
      imageFile = `${album.id}.jpg`;
      const exists = (await FileSystem.getInfoAsync(imageFileUri(imageFile))).exists;
      if (!exists) {
        try {
          await FileSystem.downloadAsync(imageUrl(session, album.imageItemId, 600), imageFileUri(imageFile), {
            sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
          });
        } catch {
          imageFile = null;
        }
      }
    }
    await cacheAlbum(album, imageFile);
  }

  for (const t of tracks) {
    if (downloadStore.get().rows[t.id]) continue;
    await cacheTrack(t);
    const fileName = `${t.id}.${extensionFor(t)}`;
    await insertDownload({ item_id: t.id, album_id: t.albumId ?? album?.id ?? null, file_name: fileName });
    const row = await getDownload(t.id);
    if (row) setRow(t.id, row);
  }
  pump();
  // The new albums and songs: fetch their genres and flags for offline browsing (the rest is Settings > Sync Offline Data).
  void syncNewDownloads(
    [...new Set([album?.id, ...tracks.map((t) => t.albumId)].filter((id): id is string => !!id))],
    tracks.map((t) => t.id),
  );
}

function pump() {
  if (downloadBlock()) return;
  const rows = Object.values(downloadStore.get().rows).sort((a, b) => a.created_at - b.created_at);
  for (const r of rows) {
    if (active.size >= MAX_CONCURRENT) return;
    if (r.status === 'queued' && !active.has(r.item_id)) void run(r);
  }
}

async function run(row: DownloadRow) {
  const { session } = getCurrent();
  if (!session) return;
  const id = row.item_id;
  let lastDbWrite = 0;

  const resumable = FileSystem.createDownloadResumable(
    downloadUrl(session, id),
    trackFileUri(row.file_name),
    // Foreground session: the default background session crashes the standalone build on iOS 27 (its setup touches
    // main-thread-only state from a worker thread). Downloads only ran while the app is open anyway.
    { headers: authHeaders(session), sessionType: FileSystem.FileSystemSessionType.FOREGROUND },
    (p) => {
      const patch = { bytes_written: p.totalBytesWritten, bytes_total: p.totalBytesExpectedToWrite };
      setRow(id, patch);
      if (Date.now() - lastDbWrite > 2000) {
        lastDbWrite = Date.now();
        void updateDownload(id, patch);
      }
    },
    row.resume_data ?? undefined,
  );
  active.set(id, resumable);
  await persist(id, { status: 'downloading', error: null });

  try {
    const result = row.resume_data ? await resumable.resumeAsync() : await resumable.downloadAsync();
    if (!result) return; // paused or cancelled; pause()/remove() already updated state
    if (result.status < 200 || result.status >= 300) throw new Error(`HTTP ${result.status}`);
    const info = await FileSystem.getInfoAsync(result.uri);
    const size = info.exists ? info.size : 0;
    await persist(id, { status: 'done', resume_data: null, bytes_written: size, bytes_total: size });
    // Keep the lyrics too, so they also work offline (best effort).
    void ensureLyrics(id).catch(() => {});
  } catch (e) {
    console.warn(`[download] ${id} failed:`, e instanceof Error ? e.message : e);
    if (downloadBlock()) {
      // The connection dropped (or was switched off): wait in the queue instead of failing.
      if (downloadStore.get().rows[id]?.status === 'downloading') await persist(id, { status: 'queued', resume_data: null });
    } else if (downloadStore.get().rows[id]?.status === 'downloading') {
      await persist(id, { status: 'error', error: e instanceof Error ? e.message : String(e), resume_data: null });
    }
  } finally {
    active.delete(id);
    pump();
  }
}

export async function pauseDownload(id: string) {
  const r = active.get(id);
  if (r) {
    setRow(id, { status: 'paused' });
    try {
      const saved = await r.pauseAsync();
      await persist(id, { status: 'paused', resume_data: saved.resumeData ?? null });
    } catch {
      await persist(id, { status: 'paused' });
    }
    active.delete(id);
    pump();
  } else if (downloadStore.get().rows[id]?.status === 'queued') {
    await persist(id, { status: 'paused' });
  }
}

export async function resumeDownload(id: string) {
  const row = downloadStore.get().rows[id];
  if (!row || row.status === 'done' || active.has(id)) return;
  await persist(id, { status: 'queued', error: null });
  pump();
}

/** Cancel (if running) and delete a download, its file, and any metadata no longer needed. */
export async function removeDownload(id: string) {
  const row = downloadStore.get().rows[id];
  setRow(id, null);
  const r = active.get(id);
  if (r) {
    active.delete(id);
    await r.pauseAsync().catch(() => {});
  }
  if (row) await FileSystem.deleteAsync(trackFileUri(row.file_name), { idempotent: true });
  await deleteDownloadRow(id);
  for (const img of await pruneOrphans()) {
    await FileSystem.deleteAsync(imageFileUri(img), { idempotent: true });
  }
  pump();
}

export async function removeAllDownloads() {
  for (const id of Object.keys(downloadStore.get().rows)) await removeDownload(id);
}

/** A song that now belongs to another album on the server. */
export async function moveDownload(id: string, albumId: string) {
  const row = downloadStore.get().rows[id];
  if (row && row.album_id !== albumId) await persist(id, { album_id: albumId });
}

/** Removes the details and covers of albums no download belongs to any more. */
export async function pruneAlbums() {
  for (const img of await pruneOrphans()) await FileSystem.deleteAsync(imageFileUri(img), { idempotent: true });
}

export const removeImage = (name: string) => FileSystem.deleteAsync(imageFileUri(name), { idempotent: true });

/** Keeps a playlist's own cover for offline browsing; returns its file name. */
export async function savePlaylistCover(id: string, tag: string): Promise<string | undefined> {
  const { session } = getCurrent();
  if (!session) return undefined;
  // The tag is in the name, so a changed cover isn't hidden by the cached old one.
  const name = `playlist-${id}-${tag}.jpg`;
  if ((await FileSystem.getInfoAsync(imageFileUri(name))).exists) return name;
  await FileSystem.makeDirectoryAsync(IMAGE_DIR, { intermediates: true }).catch(() => {});
  const temp = imageFileUri(`${name}.new`);
  const result = await FileSystem.downloadAsync(imageUrl(session, id, 600), temp, {
    sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
  }).catch(() => null);
  if (result?.status !== 200) {
    await FileSystem.deleteAsync(temp, { idempotent: true });
    return undefined;
  }
  await FileSystem.moveAsync({ from: temp, to: imageFileUri(name) });
  return name;
}

/** Fetches an album's cover again. The old one stays if that fails (false). */
export async function refreshCover(album: Album): Promise<boolean> {
  const { session } = getCurrent();
  if (!session || !album.imageItemId) return false;
  const name = `${album.id}.jpg`;
  const temp = imageFileUri(`${name}.new`);
  const result = await FileSystem.downloadAsync(imageUrl(session, album.imageItemId, 600), temp, {
    sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
  });
  if (result.status !== 200) {
    await FileSystem.deleteAsync(temp, { idempotent: true });
    return false;
  }
  await FileSystem.deleteAsync(imageFileUri(name), { idempotent: true });
  await FileSystem.moveAsync({ from: temp, to: imageFileUri(name) });
  await cacheAlbum(album, name);
  return true;
}

/** Local file URI if the track is fully downloaded. */
export function localTrackUri(id: string): string | null {
  const row = downloadStore.get().rows[id];
  return row?.status === 'done' ? trackFileUri(row.file_name) : null;
}
