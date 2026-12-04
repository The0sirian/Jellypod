import { createStore } from '../lib/store';
import { callMusicAssistant, listSpeakers, speakersConfigured, type Speaker } from './musicAssistant';
import { readSpeaker, speakerPosition, type MaPlayer, type MaQueue, type SpeakerState } from './speakerState';

/**
 * The active player: the iPhone (speaker: null) or a speaker. Now Playing shows it, and what you start plays on it.
 * Choosing one starts, stops or moves nothing.
 */
export const deviceStore = createStore<{ speaker: Speaker | null; speakers: Speaker[]; state: SpeakerState | null }>({
  speaker: null, speakers: [], state: null,
});

const POLL_MS = 2000;
/** After a change by hand, readings older than the change would make the bar jump back. */
const SETTLE_MS = 1500;
let touched = 0;

export function selectDevice(speaker: Speaker | null) {
  if (speaker?.player_id === deviceStore.get().speaker?.player_id) return;
  // What was last read of it shows at once; the next reading corrects it.
  deviceStore.set({ speaker, state: (speaker && seen[speaker.player_id]) || null });
}

const seen: Record<string, SpeakerState> = {};
/** What was last read of a speaker (for the card sliding out of view). */
export const seenState = (id: string) => seen[id] ?? null;

/** Reads the players a swipe leads to next, so their cards are there already. */
export function preloadNeighbours(onImage: (url: string) => void) {
  const { speakers, speaker } = deviceStore.get();
  const all = [null, ...speakers];
  const at = Math.max(0, all.findIndex((s) => s?.player_id === speaker?.player_id));
  for (const dir of [-1, 1]) {
    const next = all[(at + dir + all.length) % all.length];
    if (!next || next.player_id === speaker?.player_id) continue;
    read(next.player_id).then(() => { const image = seen[next.player_id]?.image; if (image) onImage(image); }, () => {});
  }
}

/** The next (1) or previous (-1) player: the iPhone, then the speakers, round and round. */
export function cycleDevice(dir: 1 | -1) {
  const { speakers, speaker } = deviceStore.get();
  const all = [null, ...speakers];
  const at = all.findIndex((s) => s?.player_id === speaker?.player_id);
  selectDevice(all[(Math.max(0, at) + dir + all.length) % all.length]);
}

export async function refreshSpeakers() {
  if (!speakersConfigured()) return;
  try {
    const speakers = await listSpeakers();
    deviceStore.set({ speakers });
    // A speaker that was switched off or went away is no longer shown.
    const selected = deviceStore.get().speaker?.player_id;
    if (selected && !speakers.some((s) => s.player_id === selected)) selectDevice(null);
  } catch {
    deviceStore.set({ speakers: [] });
    selectDevice(null);
  }
}

async function read(id: string) {
  const [player, queue] = await Promise.all([
    callMusicAssistant<MaPlayer>('players/get', { player_id: id }),
    callMusicAssistant<MaQueue | null>('player_queues/get', { queue_id: id }),
  ]);
  const state = readSpeaker(player, queue, Date.now());
  const shown = deviceStore.get().speaker?.player_id === id;
  if (shown && Date.now() - touched <= SETTLE_MS) return;
  seen[id] = state;
  if (shown) deviceStore.set({ state });
}

/** Keeps reading the selected speaker until the returned function is called. Two failures in a row: back to iPhone. */
export function watchSpeaker(id: string): () => void {
  let stopped = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout>;
  const poll = async () => {
    try {
      await read(id);
      failures = 0;
    } catch (e) {
      console.warn('[speaker]', e instanceof Error ? e.message : e);
      if (++failures >= 2 && !stopped) selectDevice(null);
    }
    if (!stopped) timer = setTimeout(poll, POLL_MS);
  };
  void poll();
  return () => { stopped = true; clearTimeout(timer); };
}

function send(command: string, args: object = {}) {
  const id = deviceStore.get().speaker?.player_id;
  if (!id) return;
  callMusicAssistant(command, { player_id: id, ...args }).catch((e) => console.warn('[speaker]', e instanceof Error ? e.message : e));
}

/** Shows a change at once, before the speaker reports it. */
function expect(patch: Partial<SpeakerState>) {
  const { state } = deviceStore.get();
  if (!state) return;
  touched = Date.now();
  deviceStore.set({ state: { ...state, elapsed: speakerPosition(state, touched), at: touched, ...patch } });
}

// Turning the wheel gives many values: only the latest is sent, a few times a second.
const waiting = new Map<string, object>();
function sendLatest(command: string, args: object) {
  const key = `${command} ${(args as { player_id?: string }).player_id ?? ''}`;
  const queued = waiting.has(key);
  waiting.set(key, args);
  if (queued) return;
  setTimeout(() => {
    const latest = waiting.get(key);
    waiting.delete(key);
    if (latest) send(command, latest);
  }, 250);
}

/** Shuffle and repeat belong to the speaker's queue. */
function sendQueue(command: string, args: object) {
  const id = deviceStore.get().speaker?.player_id;
  if (!id) return;
  callMusicAssistant(command, { queue_id: id, ...args }).catch((e) => console.warn('[speaker]', e instanceof Error ? e.message : e));
}

/** Volume within a group: of one speaker (`one`), or of all of them together. */
export function setMemberVolume(playerId: string, volume: number, one: boolean) {
  sendLatest(one ? 'players/cmd/volume_set' : 'players/cmd/group_volume', { player_id: playerId, volume_level: Math.round(volume * 100) });
}

export const speakerControls = {
  setShuffle: (shuffle: boolean) => {
    expect({ shuffle });
    sendQueue('player_queues/shuffle', { shuffle_enabled: shuffle });
  },
  setRepeat: (repeat: SpeakerState['repeat']) => {
    expect({ repeat });
    sendQueue('player_queues/repeat', { repeat_mode: repeat });
  },
  playPause: () => {
    // The speaker decides which of the two it is: away from Now Playing what was last read may be old.
    expect({ playing: !deviceStore.get().state?.playing });
    send('players/cmd/play_pause');
  },
  next: () => send('players/cmd/next'),
  previous: () => send('players/cmd/previous'),
  seek: (seconds: number) => {
    expect({ elapsed: seconds });
    sendLatest('players/cmd/seek', { position: Math.round(seconds) });
  },
  setVolume: (volume: number) => {
    const level = Math.max(0, Math.min(1, volume));
    expect({ volume: level });
    sendLatest('players/cmd/volume_set', { volume_level: Math.round(level * 100) });
  },
};
