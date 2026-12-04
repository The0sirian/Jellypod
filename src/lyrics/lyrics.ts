import { fetchLyrics, type LyricLine } from '../api/lyrics';
import { getCurrent } from '../auth/SessionContext';
import { cacheLyrics, getCachedLyrics } from '../db/database';
import { createStore } from '../lib/store';
import { networkStore } from '../sync/sync';

/**
 * Lyrics of the song that is playing. `lines` is null until they are known, and empty when the song has none.
 * They are kept on the phone once fetched, so lyrics of downloaded songs also work offline.
 */
export const lyricsStore = createStore<{ trackId: string | null; lines: LyricLine[] | null }>({ trackId: null, lines: null });

const memory = new Map<string, LyricLine[]>();

/** The lyrics of a song: from memory, then the phone's cache, then (when online) the server. */
export async function ensureLyrics(trackId: string): Promise<LyricLine[]> {
  const known = memory.get(trackId);
  if (known) return known;

  const cached = await getCachedLyrics(trackId).catch(() => null);
  if (cached !== null) {
    const lines = JSON.parse(cached) as LyricLine[];
    memory.set(trackId, lines);
    return lines;
  }

  const { api } = getCurrent();
  if (!api || !networkStore.get().online) return [];
  const lines = await fetchLyrics(api, trackId);
  memory.set(trackId, lines);
  await cacheLyrics(trackId, JSON.stringify(lines)).catch(() => {});
  return lines;
}

/** Asks the server again (Sync Offline Data). Kept lyrics are only replaced by new ones, never by an empty answer. */
export async function refreshLyrics(trackId: string) {
  const { api } = getCurrent();
  if (!api) return;
  const lines = await fetchLyrics(api, trackId);
  if (!lines.length) return;
  memory.set(trackId, lines);
  await cacheLyrics(trackId, JSON.stringify(lines));
}

/** Called when a song starts: loads its lyrics for the Now Playing screen. */
export async function loadLyricsFor(trackId: string) {
  lyricsStore.set({ trackId, lines: memory.get(trackId) ?? null });
  const lines = await ensureLyrics(trackId);
  // The song may have changed while this was loading.
  if (lyricsStore.get().trackId === trackId) lyricsStore.set({ lines });
}
