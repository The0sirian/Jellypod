import type { Api } from '@jellyfin/sdk';
import { getLyricApi } from '@jellyfin/sdk/lib/utils/api/lyric-api';
import { TICKS_PER_SECOND } from './types';

/** One line of synced lyrics: when it starts (seconds) and what is sung. */
export interface LyricLine {
  time: number;
  text: string;
}

/**
 * The synced lyrics of a song, in order. Empty when the song has none, or only lyrics without timestamps
 * (those can't follow the music, so they are left out). A song without lyrics is a normal answer, not an error.
 */
export async function fetchLyrics(api: Api, itemId: string): Promise<LyricLine[]> {
  try {
    const res = await getLyricApi(api).getLyrics({ itemId });
    const lines = res.data.Lyrics ?? [];
    return lines
      .filter((l) => l.Start !== null && l.Start !== undefined)
      .map((l) => ({ time: (l.Start as number) / TICKS_PER_SECOND, text: (l.Text ?? '').trim() }))
      .sort((a, b) => a.time - b.time);
  } catch {
    return [];
  }
}
