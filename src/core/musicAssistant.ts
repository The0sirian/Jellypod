import * as SecureStore from 'expo-secure-store';
import type { Track } from '../api/types';
import { createStore } from '../lib/store';
import { settingsStore } from './settings';
import { sortSpeakers } from './speakerOrder';

/**
 * Music Assistant speakers: they play from the same Jellyfin library, so a song is named by its Jellyfin id.
 * The address and token are kept in the phone's secure storage.
 */

const KEY = 'music-assistant';
const TIMEOUT_MS = 8000;
/** Songs sent in one go. */
const MAX_QUEUE = 200;

export interface Speaker {
  player_id: string;
  name: string;
  available: boolean;
  enabled?: boolean;
  hide_in_ui?: boolean;
  playback_state?: string;
  provider?: string;
  volume_level?: number | null;
  group_members?: string[];
  can_group_with?: string[];
}

/** A speaker with the others that play along, kept to start again in one go. */
export interface SavedGroup { name: string; leader: string; members: string[] }

/** hidden: speakers switched off in App Settings, left out of the device list and Play On. */
export const maStore = createStore<{ server: string; token: string; recent: string[]; hidden: string[]; groups: SavedGroup[] }>({ server: '', token: '', recent: [], hidden: [], groups: [] });
export const speakersConfigured = () => !!(maStore.get().server && maStore.get().token);

let loaded: Promise<void> | null = null;
export const loadMusicAssistant = () => (loaded ??= SecureStore.getItemAsync(KEY)
  .then((raw) => { if (raw) maStore.set(JSON.parse(raw)); })
  .catch((e) => console.warn('[music assistant]', e instanceof Error ? e.message : e)));

export async function saveMusicAssistant(patch: Partial<ReturnType<typeof maStore.get>>) {
  maStore.set(patch);
  await SecureStore.setItemAsync(KEY, JSON.stringify(maStore.get()));
}

export async function forgetMusicAssistant() {
  maStore.set({ server: '', token: '', recent: [], hidden: [], groups: [] });
  await SecureStore.deleteItemAsync(KEY);
}

export async function callMusicAssistant<T>(command: string, args: object = {}): Promise<T> {
  await loadMusicAssistant();
  const { server, token } = maStore.get();
  if (settingsStore.get().offlineMode) throw new Error('Offline Mode is on');
  if (!server || !token) throw new Error('Music Assistant is not set up');
  const base = /^https?:\/\//.test(server) ? server : `http://${server}`;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ message_id: '1', command, args }),
      signal: abort.signal,
    }).catch(() => { throw new Error('Can’t reach Music Assistant'); });
    if (res.status === 401 || res.status === 403) throw new Error('Token not accepted');
    if (!res.ok) throw new Error(`Music Assistant: HTTP ${res.status}`);
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** Every speaker that can be used now, also the switched off ones (for App Settings). */
export async function listAllSpeakers(): Promise<Speaker[]> {
  const all = await callMusicAssistant<Speaker[]>('players/all');
  return all.filter((s) => s.available && s.enabled !== false && !s.hide_in_ui);
}

/** The speakers to choose from: playing ones first, then the recently used, then by name. */
export async function listSpeakers(): Promise<Speaker[]> {
  const usable = await listAllSpeakers();
  const { recent, hidden } = maStore.get();
  return sortSpeakers(usable.filter((s) => !hidden.includes(s.player_id)), recent);
}

export const setSpeakerShown = (id: string, shown: boolean) => saveMusicAssistant({
  hidden: [...maStore.get().hidden.filter((h) => h !== id), ...(shown ? [] : [id])],
});

const mediaOf = (tracks: Track[]) => tracks.slice(0, MAX_QUEUE).map((t) => `jellyfin://track/${t.id}`);

/** Play Next ('next') or Add to Queue ('add') on a speaker. */
export const queueOnSpeaker = (speakerId: string, track: Track, option: 'next' | 'add') =>
  callMusicAssistant('player_queues/play_media', { queue_id: speakerId, media: mediaOf([track]), option });

/** Replaces the speaker's queue with these songs. */
export async function playOnSpeaker(speakerId: string, tracks: Track[]) {
  const media = mediaOf(tracks);
  if (!media.length) throw new Error('No songs');
  await callMusicAssistant('player_queues/play_media', { queue_id: speakerId, media, option: 'replace' });
  await saveMusicAssistant({ recent: [speakerId, ...maStore.get().recent.filter((id) => id !== speakerId)].slice(0, 10) });
}
