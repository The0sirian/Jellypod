/** What Now Playing shows of a speaker, read from Music Assistant's player and queue. */
export interface SpeakerState {
  title: string | null;
  artist: string;
  album: string;
  image: string | null;
  playing: boolean;
  duration: number;
  /** Seconds into the song at the moment `at` (ms). */
  elapsed: number;
  at: number;
  /** 0..1 */
  volume: number;
  shuffle: boolean;
  repeat: 'off' | 'one' | 'all';
  /** How many other speakers play along. */
  others: number;
}

interface Timed { elapsed_time?: number | null; elapsed_time_last_updated?: number | null }
export interface MaPlayer extends Timed {
  playback_state?: string;
  player_id?: string;
  group_members?: string[];
  volume_level?: number | null;
  current_media?: (Timed & { title?: string | null; artist?: string | null; album?: string | null; image_url?: string | null; duration?: number | null }) | null;
}
export interface MaQueue extends Timed {
  state?: string;
  shuffle_enabled?: boolean;
  repeat_mode?: string;
  current_item?: { name?: string; duration?: number | null } | null;
}

export function readSpeaker(player: MaPlayer, queue: MaQueue | null, now: number): SpeakerState {
  const media = player.current_media;
  const playing = (queue?.state ?? player.playback_state) === 'playing' || player.playback_state === 'playing';
  const clock = [queue, media, player].find((c) => typeof c?.elapsed_time === 'number');
  // The server's reading may be a while old; its time stamp is in seconds since 1970.
  const age = playing && clock?.elapsed_time_last_updated ? Math.max(0, now / 1000 - clock.elapsed_time_last_updated) : 0;
  return {
    title: media?.title || queue?.current_item?.name || null,
    artist: media?.artist ?? '',
    album: media?.album ?? '',
    image: media?.image_url?.startsWith('http') ? media.image_url : null,
    playing,
    duration: media?.duration ?? queue?.current_item?.duration ?? 0,
    elapsed: (clock?.elapsed_time ?? 0) + age,
    at: now,
    volume: Math.max(0, Math.min(1, (player.volume_level ?? 0) / 100)),
    others: (player.group_members ?? []).filter((m) => m !== player.player_id).length,
    shuffle: !!queue?.shuffle_enabled,
    repeat: queue?.repeat_mode === 'one' || queue?.repeat_mode === 'all' ? queue.repeat_mode : 'off',
  };
}

/** Where the song is now. */
export const speakerPosition = (s: SpeakerState, now: number) => {
  const position = s.elapsed + (s.playing ? Math.max(0, now - s.at) / 1000 : 0);
  return s.duration ? Math.min(s.duration, position) : position;
};
