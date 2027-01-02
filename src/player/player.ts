import {
  createAudioPlaylist, type AudioPlaylist, type AudioPlaylistStatus, type AudioSource,
} from 'expo-audio';
import { Alert } from 'react-native';
import { reportProgress, reportStart, reportStopped } from '../api/playback';
import type { Track } from '../api/types';
import { authHeaders, imageUrl, streamUrl } from '../api/urls';
import { getCurrent } from '../auth/SessionContext';
import { addHistory, addYearPlay, logPendingPlay, savePendingProgress, readAlbumImage, setLocalPosition } from '../db/database';
import { imageFileUri, localTrackUri } from '../downloads/manager';
import { createStore } from '../lib/store';
import { albumInOrder, clearSpot, noteSpot } from '../core/resume';
import { rememberCover, settingsStore, updateSettings } from '../core/settings';
import { loadLyricsFor } from '../lyrics/lyrics';
import { confirmOnline, networkStore } from '../sync/sync';
import { nextPlayable } from '../core/playable';
import { sleepLabel, sleepOf, type Sleep, type SleepChoice } from './sleep';
import { enterExclusiveSession } from './audioSession';
import { tuningOf } from '../core/tuning';
import { getSystemVolume, NativePlaylist, nativeGaplessAvailable, onNativeRemote, setSystemVolume } from './nativeGapless';

const REPORT_INTERVAL_MS = 10_000;
/** How many songs are kept loaded after the current one. With the next song ready, the change is gapless. */
const AHEAD = 2;

export interface PlayerState {
  /** The sleep timer. */
  sleep: Sleep;
  queue: Track[];
  index: number;
  playing: boolean;
  buffering: boolean;
  position: number;
  duration: number;
  isLocal: boolean;
  error: string | null;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  /** Whether Now Playing counts "3 of 12": for albums and playlists. */
  numbered: boolean;
}

export type RepeatMode = 'off' | 'all' | 'one';

export const playerStore = createStore<PlayerState>({
  sleep: null,
  queue: [], index: -1, playing: false, buffering: false, position: 0, duration: 0, isLocal: false, error: null, volume: 1,
  // Repeat All is the default; shuffle is only on when something was started shuffled.
  shuffle: false, repeat: 'all', numbered: false,
});

/** Queue in its original order, so turning shuffle off restores it. */
let originalQueue: Track[] = [];

/**
 * Gapless playback. The app's queue (`playerStore.queue`) is the source of truth. The native playlist only holds a
 * short window of it: the song that is playing and the next few, so the next song is already loaded when this one
 * ends and iOS moves on without a gap. `loaded[k]` is the queue index of the native playlist's item k; the window
 * is refilled as songs go by, and rebuilt when the queue order changes (a new song picked, shuffle, repeat).
 */
let playlist: AudioPlaylist | null = null;
let loaded: number[] = [];
/** The native playlist item that is playing. */
let nativeIndex = 0;
/** True while the window is being rebuilt, so half-finished native state isn't mistaken for a song change. */
let starting = false;
/** The playlist reached its end (Repeat Off): play starts the queue's last song again instead of doing nothing. */
let ended = false;
/** A change of song made by the user (next, previous): the song that was left is reported as stopped, not finished. */
let userChange = false;
let lastReport = 0;

export const currentTrack = (): Track | null => {
  const { queue, index } = playerStore.get();
  return queue[index] ?? null;
};

/**
 * Two engines can play the queue. expo-audio's playlist (AVQueuePlayer) plays anything, streamed or downloaded, but is
 * not always gapless. The native gapless engine (modules/jellypod-audio) plays downloaded files back to back sample by
 * sample, so it is used when the whole queue is downloaded (and only in the standalone build, with the Gapless Engine
 * setting on). Both look the same to the rest of this file.
 */
let expoInstance: AudioPlaylist | null = null;
let nativeInstance: NativePlaylist | null = null;
/** The gapless engine reported a problem: stay on expo-audio until the app restarts. */
let nativeBroken = false;

const usingNative = () => nativeInstance !== null && (playlist as unknown) === nativeInstance;

function expoBackend(): AudioPlaylist {
  if (!expoInstance) {
    enterExclusiveSession();
    expoInstance = createAudioPlaylist({ updateInterval: 200, loop: 'none' });
    expoInstance.addListener('playlistStatusUpdate', onStatus);
    expoInstance.addListener('trackChanged', ({ currentIndex }) => onNativeIndex(currentIndex));
  }
  return expoInstance;
}

function nativeBackend(): AudioPlaylist {
  if (!nativeInstance) {
    const engine = (nativeInstance = new NativePlaylist());
    const tune = () => {
      const { tuneHz, tuneMethod, slowedPercent, slowedReverb } = settingsStore.get();
      const { rate, cents } = tuningOf(tuneHz, tuneMethod, slowedPercent);
      engine.setTuning(rate, cents, slowedPercent > 0 && slowedReverb);
    };
    tune();
    settingsStore.subscribe(tune);
    nativeInstance.addListener('playlistStatusUpdate', onStatus);
    nativeInstance.addListener('trackChanged', ({ currentIndex }: { currentIndex: number }) => onNativeIndex(currentIndex));
    // Next, previous and scrubbing from the lock screen go through the same functions as the buttons.
    onNativeRemote((command, position) => {
      if (command === 'next') void next();
      else if (command === 'previous') void previous();
      else void seek(position);
    });
  }
  return nativeInstance as unknown as AudioPlaylist;
}

const nativeAllowed = () => nativeGaplessAvailable && !nativeBroken && settingsStore.get().gaplessEngine;
const isDownloaded = (q: number | undefined) => q !== undefined && !!localTrackUri(playerStore.get().queue[q]?.id ?? '');

/** The gapless engine needs files: it plays from any downloaded song (when the engine exists and is switched on). */
const shouldUseNative = (q: number) => nativeAllowed() && isDownloaded(q);

/** Makes one of the two engines the active one; the other is stopped and lets go of the lock screen. */
function selectBackend(native: boolean): AudioPlaylist {
  const wanted = native ? nativeBackend() : expoBackend();
  if (playlist && playlist !== wanted) {
    try {
      playlist.pause();
      playlist.clear();
      if (usingNative()) nativeInstance?.setActiveForLockScreen(false);
      else playlist.clearLockScreenControls();
    } catch { /* the old engine had nothing to let go of */ }
  }
  playlist = wanted;
  wanted.volume = getSystemVolume() !== null ? 1 : playerStore.get().volume;
  return wanted;
}

function ensurePlaylist(): AudioPlaylist {
  return playlist ?? selectBackend(false);
}

/** Where a song plays from: the downloaded file, or the server's stream (when online). Null when neither is possible. */
function sourceFor(t: Track): AudioSource | null {
  const local = localTrackUri(t.id);
  if (local) return { uri: local };
  const { session } = getCurrent();
  if (!session || !networkStore.get().online) return null;
  return { uri: streamUrl(session, t.id), headers: authHeaders(session) };
}

/** Downloaded songs always play; others only while the server answers. */
const canPlay = (t: Track | undefined) => !!t && (!!localTrackUri(t.id) || networkStore.get().online);

export const notConnected = () => Alert.alert('Not connected to Jellyfin', 'Please download this music to play it here.');

/** Asks the server first when the song would be streamed, so a dead connection says so instead of stalling. */
const confirmServer = (t: Track | undefined) => (t && localTrackUri(t.id) ? Promise.resolve() : confirmOnline());

/** The next queue position in this direction that can be played, so songs that aren't downloaded are passed over. */
function stepFrom(q: number, dir: 1 | -1, wrap: boolean): number | undefined {
  const { queue } = playerStore.get();
  return nextPlayable(q, dir, queue.length, wrap, (i) => canPlay(queue[i]));
}

/** The queue index that follows `q` when playing on by itself. Undefined at the end of the queue (Repeat Off). */
const followingIndex = (q: number): number | undefined => stepFrom(q, 1, playerStore.get().repeat === 'all');

/** Whether the current song should simply repeat: Repeat One, or Repeat All with a single song. */
function loopsCurrent(): boolean {
  const { repeat, queue } = playerStore.get();
  return repeat === 'one' || (repeat === 'all' && queue.length === 1);
}

/** Removes the items after the playing one. */
function trimAhead() {
  if (!playlist) return;
  while (loaded.length - 1 > nativeIndex) {
    try { playlist.remove(loaded.length - 1); } catch { /* already gone */ }
    loaded.pop();
  }
}

/** Keeps the next songs loaded behind the playing one. */
function refill() {
  const p = playlist;
  if (!p) return;
  const { queue } = playerStore.get();
  // Repeat One (and a single song on repeat) loops natively: nothing needs to be queued behind it.
  // Sleeping at the end of the song: it may not loop, and nothing may follow on by itself.
  const sleeping = playerStore.get().sleep === 'song';
  p.loop = !sleeping && loopsCurrent() ? 'single' : 'none';
  if (p.loop === 'single') { trimAhead(); return; }
  if (sleeping) return;
  while (loaded.length - 1 - nativeIndex < AHEAD) {
    const following = followingIndex(loaded[loaded.length - 1]);
    if (following === undefined) break;
    const source = sourceFor(queue[following]);
    // The gapless engine only plays files: a song that isn't downloaded stops the preparing. The other way round,
    // expo-audio stops before a run of two or more downloaded songs, so that run plays gapless. In both cases the
    // other engine takes over once the song before has ended (see onStatus).
    if (!source) break;
    if (usingNative() ? !isDownloaded(following) : nativeAllowed() && isDownloaded(following) && isDownloaded(followingIndex(following))) break;
    p.add(source);
    loaded.push(following);
  }
}

/** Everything that belongs to a song starting: the screen, the cover on the main menu, lyrics, lock screen, the server. */
function beginTrack(q: number, resumeAt = 0) {
  const t = playerStore.get().queue[q];
  if (!t) return;
  const { api } = getCurrent();
  const local = !!localTrackUri(t.id);
  playerStore.set({ index: q, isLocal: local, error: null, position: resumeAt, duration: t.duration });
  rememberCover(t.albumId, t.imageItemId);
  void loadLyricsFor(t.id);
  void addHistory(t).catch(() => {});
  lastReport = Date.now();
  noteSpot(playerStore.get().queue, playerStore.get().shuffle, t.id, resumeAt);
  try {
    playlist?.updateLockScreenMetadata({
      title: t.name,
      artist: t.artist,
      albumTitle: t.albumName,
      artworkUrl: lockScreenArt(t),
    });
  } catch { /* not available in Expo Go */ }
  if (api && networkStore.get().online) reportStart(api, t.id, resumeAt, local).catch(() => {});
}

/** The downloaded cover where there is one, so it also shows without a connection to the server. */
function lockScreenArt(t: Track): string | undefined {
  const file = t.albumId ? readAlbumImage(t.albumId) : null;
  if (file) return imageFileUri(file);
  const { session } = getCurrent();
  return session && t.imageItemId ? imageUrl(session, t.imageItemId, 600) : undefined;
}

/** The native playlist moved to another item: the song changed (it ended and the next one began, or it was skipped). */
function onNativeIndex(index: number) {
  if (starting || index === nativeIndex || index < 0 || index >= loaded.length) return;
  const previous = playerStore.get().queue[loaded[nativeIndex]];
  nativeIndex = index;
  // A song that ended by itself counts as played; one the user skipped was already reported when they skipped it.
  if (previous && !userChange) void reportStop(previous, previous.duration, true);
  userChange = false;
  ended = false;
  beginTrack(loaded[index]);
  refill();
}

function onStatus(s: AudioPlaylistStatus) {
  // The gapless engine could not open a file or start: carry on with expo-audio from the start of this song.
  const error = (s as { error?: string }).error;
  if (error) {
    console.warn('[player] gapless engine:', error);
    if (usingNative()) {
      nativeBroken = true;
      // After the current start has finished (it is not asynchronous, so a timer is enough).
      setTimeout(() => void startAt(playerStore.get().index, true), 0);
    }
    return;
  }
  if (starting) return;
  checkSleep();
  onNativeIndex(s.currentIndex);
  const t = currentTrack();
  // A click while the song was still loading switched to the mixing session, which iOS pauses in the background.
  if (s.playing && !playerStore.get().playing) enterExclusiveSession();
  playerStore.set({
    playing: s.playing,
    buffering: s.isBuffering,
    position: s.currentTime,
    duration: s.duration || t?.duration || 0,
  });
  if (!t) return;
  // The prepared songs ran out but the queue goes on (the next song is for the other engine): start it.
  if (s.didJustFinish && nativeIndex === loaded.length - 1) {
    const following = followingIndex(loaded[nativeIndex]);
    if (following !== undefined) {
      // Once: the status can say "finished" again while the next song is still being started.
      if (ended) return;
      ended = true;
      // Sleeping at the end of the song: the next one is made ready, but not started.
      const stop = playerStore.get().sleep === 'song';
      if (stop) {
        playerStore.set({ sleep: null });
        void reportStop(t, t.duration, true);
      }
      void startAt(following, !stop);
      return;
    }
  }
  // The last song of the queue ended and nothing follows (Repeat Off).
  if (s.didJustFinish && !s.playing && nativeIndex === loaded.length - 1 && followingIndex(loaded[nativeIndex]) === undefined) {
    if (!ended) {
      ended = true;
      if (playerStore.get().sleep === 'song') playerStore.set({ sleep: null });
      void reportStop(t, t.duration, true);
      playerStore.set({ playing: false, position: 0 });
    }
    return;
  }
  if (s.playing && Date.now() - lastReport > REPORT_INTERVAL_MS) {
    lastReport = Date.now();
    void report(t, s.currentTime, false);
  }
}

let sleepTimeout: ReturnType<typeof setTimeout> | undefined;

/** Both the timeout and the status updates look: the timeout may run late in the background. */
function checkSleep() {
  const { sleep } = playerStore.get();
  if (!sleep || sleep === 'song' || Date.now() < sleep.until) return;
  clearTimeout(sleepTimeout);
  playerStore.set({ sleep: null });
  pauseMain();
}

/** For the screens: 'Off', '12 min' or 'End of Song'. */
export const sleepText = (sleep: Sleep) => sleepLabel(sleep, Date.now());

/** Stops the iPhone's playback after a while, or when the song ends. Speakers are not touched. */
export function setSleep(choice: SleepChoice) {
  clearTimeout(sleepTimeout);
  const sleep = sleepOf(choice, Date.now());
  const before = playerStore.get().sleep;
  playerStore.set({ sleep });
  if (sleep && sleep !== 'song') sleepTimeout = setTimeout(checkSleep, sleep.until - Date.now());
  // End of Song takes away what is prepared behind the song; leaving it puts that back.
  if (sleep === 'song' || before === 'song') resyncWindow();
}

/** Reports progress to the server, or stores it locally to sync later. */
async function report(t: Track, position: number, paused: boolean) {
  void setLocalPosition(t.id, position);
  noteSpot(playerStore.get().queue, playerStore.get().shuffle, t.id, position);
  const { api } = getCurrent();
  if (api && networkStore.get().online) {
    try {
      await reportProgress(api, t.id, position, paused);
      return;
    } catch { /* fall through */ }
  }
  await savePendingProgress(t.id, position, false);
}

async function reportStop(t: Track, position: number, played: boolean) {
  const { queue, shuffle } = playerStore.get();
  if (played) {
    void addYearPlay(t).catch(() => {});
    const album = albumInOrder(queue, shuffle);
    if (album && queue[queue.length - 1].id === t.id) clearSpot(album);
  } else {
    noteSpot(queue, shuffle, t.id, position);
  }
  await setLocalPosition(t.id, played ? 0 : position);
  const { api } = getCurrent();
  if (api && networkStore.get().online) {
    try {
      await reportStopped(api, t.id, played ? t.duration : position);
      return;
    } catch { /* fall through */ }
  }
  await savePendingProgress(t.id, played ? 0 : position, false);
  // Every finished play is kept on its own, so a song heard three times offline counts three times.
  if (played) await logPendingPlay(t.id);
}

/**
 * Starts the queue's song `q` from scratch: the native playlist is rebuilt with it and the next songs behind it.
 * (Moving on to a song that is already loaded, like Next, doesn't come through here: that is a plain skip, gapless.)
 */
async function startAt(q: number, autoplay: boolean): Promise<void> {
  const t = playerStore.get().queue[q];
  if (!t) return;
  const asked = ++asks;
  await confirmServer(t);
  // Something else was started while the server was being asked.
  if (asked !== asks) return;
  const source = sourceFor(t);
  if (!source) {
    const following = followingIndex(q);
    if (following !== undefined) return startAt(following, autoplay);
    playerStore.set({ index: q, error: 'Not connected to Jellyfin, and this song is not downloaded.', playing: false });
    return;
  }
  // The engine from this song on: the gapless one for downloaded songs, expo-audio for streamed ones.
  const p = selectBackend(shouldUseNative(q));
  // Music needs the exclusive session (the clicker sound may have switched it to mixing).
  enterExclusiveSession();
  starting = true;
  try {
    p.pause();
    p.clear();
    loaded = [q];
    nativeIndex = 0;
    ended = false;
    userChange = false;
    p.add(source);
    refill();
    // (No skipTo(0) here: on iOS that rebuilds every prepared item. The first item added is already the one that plays.)

    // A song you start always begins at the start; only pausing and pressing play continues where it stopped
    // (that never comes through here).
    beginTrack(q, 0);
    // isLiveStream must be said explicitly: the song isn't loaded yet, so its length is still unknown, and without
    // this iOS treats it as a live stream ("LIVE" and no progress bar on the lock screen / Control Centre).
    p.setActiveForLockScreen(
      true,
      {
        title: t.name,
        artist: t.artist,
        albumTitle: t.albumName,
        artworkUrl: lockScreenArt(t),
      },
      { isLiveStream: false, showNextTrack: true, showPreviousTrack: true },
    );
    if (autoplay) p.play();
  } catch (e) {
    console.warn('[player] could not start:', e instanceof Error ? e.message : e);
  } finally {
    starting = false;
  }
}

// ---- public controls ----

/**
 * Starts playing a list. shuffle is set every time: on when the list was started shuffled (Play Shuffled,
 * Random Shuffled), off when started in order, so the shuffle icon always shows what is really happening.
 * With shuffle the song at startIndex plays first and the rest follow in random order.
 */
export async function playQueue(tracks: Track[], startIndex = 0, shuffle = false, playlistList = false): Promise<boolean> {
  const asked = ++asks;
  await confirmServer(tracks[startIndex]);
  if (asked !== asks) return false;
  if (!canPlay(tracks[startIndex])) {
    // Shuffled, any song may go first; otherwise the one asked for can't be replaced.
    const others = shuffle ? tracks.flatMap((t, i) => (canPlay(t) ? [i] : [])) : [];
    if (!others.length) {
      notConnected();
      return false;
    }
    startIndex = others[Math.floor(Math.random() * others.length)];
  }
  generation += 1;
  const prev = currentTrack();
  if (prev && playlist) void reportStop(prev, playlist.currentTime, false);
  originalQueue = tracks;
  // A list of one album's songs counts as an album, wherever it was started from.
  const oneAlbum = tracks.length > 1 && !!tracks[0].albumId && tracks.every((t) => t.albumId === tracks[0].albumId);
  playerStore.set({ shuffle, numbered: playlistList || oneAlbum });
  if (shuffle) {
    const first = tracks[startIndex];
    const rest = shuffled(tracks.filter((_, i) => i !== startIndex));
    playerStore.set({ queue: first ? [first, ...rest] : rest, index: -1 });
    await startAt(0, true);
  } else {
    playerStore.set({ queue: tracks, index: -1 });
    await startAt(startIndex, true);
  }
  return true;
}

/** Counts the requests to start a song, so a slow server check never overrides a newer one. */
let asks = 0;

/** Counts the lists started, so songs loaded afterwards only join the list they were loaded for. */
let generation = 0;
export const queueGeneration = () => generation;

/** Adds the rest of a list that started with only its first songs. Does nothing when something else was started since. */
export function extendQueue(of: number, more: Track[]) {
  if (of !== generation) return;
  const { queue } = playerStore.get();
  const have = new Set(queue.map((t) => t.id));
  const fresh = more.filter((t) => !have.has(t.id));
  if (!fresh.length) return;
  originalQueue = [...originalQueue, ...fresh];
  playerStore.set({ queue: [...queue, ...fresh] });
  refill();
}

function shuffled<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** After the queue's order changed under the playing song: what was loaded behind it is out of date, so it is reloaded. */
function resyncWindow() {
  if (!playlist || !loaded.length) return;
  const { index } = playerStore.get();
  // The playing song may have a new position in the queue; the songs before it are no longer reachable by a plain skip.
  loaded = loaded.map((_, k) => (k === nativeIndex ? index : -1));
  trimAhead();
  refill();
}

/** Shuffle keeps the current song playing and shuffles the rest; off restores the album order. */
export function setShuffle(on: boolean) {
  const { queue, index } = playerStore.get();
  const current = queue[index];
  if (!current) return playerStore.set({ shuffle: on });
  if (on) {
    const rest = shuffled(queue.filter((_, i) => i !== index));
    playerStore.set({ shuffle: true, queue: [current, ...rest], index: 0 });
  } else {
    const base = originalQueue.length ? originalQueue : queue;
    playerStore.set({ shuffle: false, queue: base, index: Math.max(0, base.findIndex((t) => t.id === current.id)) });
  }
  resyncWindow();
}

export function setRepeat(repeat: RepeatMode) {
  playerStore.set({ repeat });
  // Remembered between launches.
  updateSettings({ repeat });
  // Repeat One loops the song itself; the other modes need the songs behind it loaded.
  refill();
}

export function togglePlay() {
  const p = ensurePlaylist();
  const t = currentTrack();
  if (!t) return;
  if (p.playing) {
    p.pause();
    void report(t, p.currentTime, true);
  } else if (ended) {
    // The queue played to its end: start the last song again.
    void startAt(playerStore.get().index, true);
  } else {
    enterExclusiveSession();
    p.play();
  }
}

/** Next song. If it is already loaded (it normally is) this is a plain skip, without a gap. */
export async function next() {
  const { index, repeat } = playerStore.get();
  const t = currentTrack();
  if (!t || !playlist) return;
  const target = stepFrom(index, 1, repeat !== 'off');
  if (target === undefined) return;
  void reportStop(t, playlist.currentTime, false);
  if (loaded[nativeIndex + 1] === target) {
    userChange = true;
    // next() moves on to the item that is already prepared. (skipTo rebuilds the whole queue on iOS, which is never gapless.)
    playlist.next();
  } else {
    await startAt(target, true);
  }
}

export async function previous() {
  const { index } = playerStore.get();
  if (playlist && playlist.currentTime > 3) return void playlist.seekTo(0);
  const t = currentTrack();
  if (!t || !playlist) return;
  void reportStop(t, playlist.currentTime, false);
  // On the first song, previous goes round to the last song of the list.
  const target = stepFrom(index, -1, true);
  if (target === undefined) return;
  if (target < index && loaded[nativeIndex - 1] === target) {
    userChange = true;
    playlist.skipTo(nativeIndex - 1);
  } else {
    await startAt(target, true);
  }
}

// ---- the queue (Up Next) ----

/** Stores a changed queue: keeps the playing song playing, and reloads what is prepared behind it. */
function commitQueue(queue: Track[], index: number) {
  playerStore.set({ queue, index });
  // Without shuffle the queue is its own "original order"; with shuffle the original order is edited separately.
  if (!playerStore.get().shuffle) originalQueue = queue;
  resyncWindow();
}

/** Plays the song at this position of the queue right away. */
export async function playQueueIndex(i: number) {
  const { queue } = playerStore.get();
  if (i < 0 || i >= queue.length) return;
  await confirmServer(queue[i]);
  if (!canPlay(queue[i])) return notConnected();
  const t = currentTrack();
  if (t && playlist) void reportStop(t, playlist.currentTime, false);
  await startAt(i, true);
}

/** Puts a song right after the playing one. Starts it when nothing is playing. */
export async function playNext(track: Track): Promise<unknown> {
  const { queue, index } = playerStore.get();
  if (index < 0 || !queue.length) return playQueue([track], 0, false);
  const current = queue[index];
  if (playerStore.get().shuffle) {
    const at = originalQueue.findIndex((t) => t.id === current.id);
    originalQueue = [...originalQueue.slice(0, at + 1), track, ...originalQueue.slice(at + 1)];
  }
  commitQueue([...queue.slice(0, index + 1), track, ...queue.slice(index + 1)], index);
}

/** Puts a song at the end of the queue. Starts it when nothing is playing. */
export async function addToQueue(track: Track): Promise<unknown> {
  const { queue, index } = playerStore.get();
  if (index < 0 || !queue.length) return playQueue([track], 0, false);
  if (playerStore.get().shuffle) originalQueue = [...originalQueue, track];
  commitQueue([...queue, track], index);
}

/** Takes a song out of the queue. The playing song stays. */
export function removeFromQueue(i: number) {
  const { queue, index } = playerStore.get();
  if (i < 0 || i >= queue.length || i === index) return;
  if (playerStore.get().shuffle) {
    const at = originalQueue.findIndex((t) => t.id === queue[i].id);
    if (at >= 0) originalQueue = originalQueue.filter((_, k) => k !== at);
  }
  commitQueue(queue.filter((_, k) => k !== i), i < index ? index - 1 : index);
}

/** Moves a song one place up or down in the queue (the playing song stays where it is). Returns the new position. */
export function moveInQueue(from: number, dir: 1 | -1): number {
  const { queue, index } = playerStore.get();
  const to = from + dir;
  if (from === index || to < 0 || to >= queue.length) return from;
  const next = [...queue];
  [next[from], next[to]] = [next[to], next[from]];
  // Swapping with the playing song moves that one too.
  commitQueue(next, to === index ? from : index);
  return to;
}

/** Removes everything after the playing song. */
export function clearUpNext() {
  const { queue, index } = playerStore.get();
  if (index < 0 || index >= queue.length - 1) return;
  const kept = queue.slice(0, index + 1);
  if (playerStore.get().shuffle) {
    const ids = new Set(kept.map((t) => t.id));
    originalQueue = originalQueue.filter((t) => ids.has(t.id));
  }
  commitQueue(kept, index);
}

// Leaving or reaching the server changes what can be played: what is prepared behind the song is prepared again.
let wasOnline = networkStore.get().online;
networkStore.subscribe(() => {
  if (networkStore.get().online === wasOnline) return;
  wasOnline = !wasOnline;
  resyncWindow();
});

/** Pauses playback without touching the queue (the Music Quiz does this before it starts). */
export function pauseMain() {
  if (playlist?.playing) {
    const t = currentTrack();
    playlist.pause();
    if (t) void report(t, playlist.currentTime, true);
  }
}

export async function seek(seconds: number) {
  await playlist?.seekTo(seconds);
}

/** App volume, 0..1 (on top of the phone's own volume). */
export function setVolume(v: number) {
  const volume = Math.max(0, Math.min(1, v));
  // In the standalone build this is the iPhone's volume (the player itself stays at full); in Expo Go, the player's.
  if (getSystemVolume() !== null) setSystemVolume(volume);
  else if (playlist) playlist.volume = volume;
  playerStore.set({ volume });
}

/** Picks up what the side buttons did to the iPhone's volume. */
export function refreshVolume() {
  const volume = getSystemVolume();
  if (volume !== null) playerStore.set({ volume });
}
