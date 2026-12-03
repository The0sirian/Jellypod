import { createStore } from '../lib/store';
import { callMusicAssistant, listSpeakers, speakersConfigured, type Speaker } from './musicAssistant';
import { readSpeaker, speakerPosition, type MaPlayer, type MaQueue, type SpeakerState } from './speakerState';

/**
 * Which device Now Playing shows and controls: the iPhone (speaker: null) or a speaker. Choosing one only changes what
 * is looked at; nothing starts, stops or moves.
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
  deviceStore.set({ speaker, state: null });
}

export async function refreshSpeakers() {
  if (!speakersConfigured()) return;
  try {
    deviceStore.set({ speakers: await listSpeakers() });
  } catch {
    deviceStore.set({ speakers: [] });
    selectDevice(null);
  }
}

/** Tapping the title: iPhone, then each speaker, and round again. */
export async function nextDevice() {
  if (!deviceStore.get().speakers.length) await refreshSpeakers();
  const { speakers, speaker } = deviceStore.get();
  const at = speakers.findIndex((s) => s.player_id === speaker?.player_id);
  selectDevice(speakers[at + 1] ?? null);
}

async function read(id: string) {
  const [player, queue] = await Promise.all([
    callMusicAssistant<MaPlayer>('players/get', { player_id: id }),
    callMusicAssistant<MaQueue | null>('player_queues/get', { queue_id: id }),
  ]);
  if (deviceStore.get().speaker?.player_id === id && Date.now() - touched > SETTLE_MS) {
    deviceStore.set({ state: readSpeaker(player, queue, Date.now()) });
  }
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
  const queued = waiting.has(command);
  waiting.set(command, args);
  if (queued) return;
  setTimeout(() => {
    const latest = waiting.get(command);
    waiting.delete(command);
    if (latest) send(command, latest);
  }, 250);
}

/** Shuffle and repeat belong to the speaker's queue. */
function sendQueue(command: string, args: object) {
  const id = deviceStore.get().speaker?.player_id;
  if (!id) return;
  callMusicAssistant(command, { queue_id: id, ...args }).catch((e) => console.warn('[speaker]', e instanceof Error ? e.message : e));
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
    const playing = deviceStore.get().state?.playing;
    expect({ playing: !playing });
    send(playing ? 'players/cmd/pause' : 'players/cmd/play');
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
