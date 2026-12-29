import { Alert } from 'react-native';
import { router } from 'expo-router';
import { getAlbum, getAlbums, getAllAlbums, getAlbumTracks, getArtists, getGenres, getLibraries, getPlaylists, getPlaylistTracks, getRandomAlbum, getSongs, getTrackArtist, getInstantMix, getMostPlayed, addToPlaylist, createPlaylist, removeFromPlaylist, searchLibrary, withRelatedAlbums, type SearchResults } from '../api/library';
import { fuzzyFind } from './fuzzy';
import { searchAlbums } from './searchAlbums';
import { lastUsedFirst } from './picks';
import * as library from './library';
import { ignoredStore } from './ignored';
import { editPlaylist } from '../sync/edits';
import { isLocalPlaylist } from '../sync/editQueue';
import { withoutIgnored } from './skipIgnored';
import type { Album, Artist, Genre, Library, Playlist, Track } from '../api/types';
import { getCurrent } from '../auth/SessionContext';
import { getCachedAlbums, getCachedPlaylists, getCachedTracks, getHistory, getKv, getYearPlays, readAlbumImage, type CachedPlaylist, type DownloadRow } from '../db/database';
import { downloadBlock, downloadStore, downloadTracks, imageFileUri, localTrackUri, removeDownload } from '../downloads/manager';
import { imageUrl } from '../api/urls';
import { confirmOnline, networkStore } from '../sync/sync';
import { formatTime } from '../lib/store';
import { playerStore, seek, playQueue, playQueueIndex, notConnected, playNext, addToQueue, queueGeneration, extendQueue, pauseMain } from '../player/player';
import { busyStore, closeQuickMenu, getPageData, navStore, pop, push, reloadStore, setScroll, setSelection, withBusy, type PlaylistEntry, type MenuContext, type MenuItem, type Page, type Playable } from './nav';
import { groupStore, loadGroup, toggleMember } from './speakerGroup';
import { deviceStore, selectDevice, speakerControls } from './devices';
import { listSpeakers, playOnSpeaker, type Speaker, callMusicAssistant, queueOnSpeaker } from './musicAssistant';
import { settingsStore, updateSettings } from './settings';
import { skinHooks } from './skinHooks';
import { filterKey, filterTitle, type QuizFilter } from './quizFilter';
import { loadResume, resumeStore } from './resume';
import { summarise, type Play } from './yearStats';
import { recentlyAdded } from './offlineFilter';
import { currentSort, indexChar, ALBUM_SORT, ALBUM_TRACK_SORT, ARTIST_SORT, GENRE_SORT, PLAYLIST_SORT, PLAYLIST_TRACK_SORT, RECENT_SORT, SONG_SORT, sortBy, sortKeyText, sortableName, type SortChoice, type SortConfig } from './sorting';

const authed = () => {
  const { api, session } = getCurrent();
  if (!api || !session) throw new Error('Not signed in');
  return { api, session };
};

const rowsOf = (rows: Record<string, unknown>) => rows as Record<string, DownloadRow>;

// ---------- sorting (Quick Settings on any of these lists) ----------

type Keys<T> = Record<string, (item: T) => string | number>;

/** The saved sort for a list; MenuView passes it in as ctx.sort. */
const choiceOf = (ctx: MenuContext, config: SortConfig): SortChoice =>
  ctx.sort ?? { key: config.options[0].key, desc: false };

const ALBUM_KEYS: Keys<Album> = {
  album: (a) => a.name, artist: (a) => a.artist, year: (a) => a.year ?? 0, length: (a) => a.duration ?? 0,
  // Negative, so ascending is newest first.
  added: (a) => -(a.added ?? 0),
};
const ARTIST_KEYS: Keys<Artist> = { name: (a) => a.name, added: (a) => -(a.added ?? 0) };
const GENRE_KEYS: Keys<Genre> = { name: (g) => g.name };
const PLAYLIST_KEYS: Keys<Playlist> = { name: (p) => p.name, size: (p) => p.count ?? 0, added: (p) => -(p.added ?? 0) };
/** Small covers for song rows. Offline they are the downloaded albums' files, looked up once per album. */
function songThumbs(online: boolean): (t: Track) => string | null {
  if (online) {
    const { session } = authed();
    return (t) => (t.imageItemId ? imageUrl(session, t.imageItemId, 80) : null);
  }
  const covers = new Map<string, string | null>();
  return (t) => {
    if (!t.albumId) return null;
    if (!covers.has(t.albumId)) {
      const file = readAlbumImage(t.albumId);
      covers.set(t.albumId, file ? imageFileUri(file) : null);
    }
    return covers.get(t.albumId)!;
  };
}

const TRACK_KEYS: Keys<Track> = {
  title: (t) => t.name, artist: (t) => t.artist, album: (t) => t.albumName ?? '', length: (t) => t.duration,
  added: (t) => -(t.added ?? 0),
};

export const nowPlayingPage: Page = { kind: 'nowPlaying', id: 'now-playing', title: 'Now Playing' };

/** Plays from index and opens Now Playing. shuffled: started shuffled (Play Shuffled, Random Shuffled), so shuffle turns on. */
export async function playAndShow(tracks: Track[], index: number, shuffled = false, playlistList = false): Promise<boolean> {
  const { speaker } = deviceStore.get();
  if (speaker) {
    // A speaker's queue starts at its first song: the chosen one goes first.
    const list = shuffled
      ? [tracks[index], ...shuffle(tracks.filter((_, i) => i !== index))]
      : [...tracks.slice(index), ...tracks.slice(0, index)];
    try {
      await callMusicAssistant('player_queues/shuffle', { queue_id: speaker.player_id, shuffle_enabled: shuffled });
      await playOnSpeaker(speaker.player_id, list);
    } catch (e) {
      // Never on the iPhone instead.
      Alert.alert(`Couldn’t play on ${speaker.name}`, e instanceof Error ? e.message : undefined);
      throw e;
    }
  } else if (!(await playQueue(tracks, index, shuffled, playlistList))) {
    return false;
  }
  skinHooks().showNowPlaying();
  return true;
}

function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Play Next and Add to Queue, on the active player. */
export async function queueSong(track: Track, option: 'next' | 'add') {
  const { speaker } = deviceStore.get();
  if (!speaker) return option === 'next' ? playNext(track) : addToQueue(track);
  try {
    await queueOnSpeaker(speaker.player_id, track, option);
  } catch (e) {
    Alert.alert(`Couldn’t queue on ${speaker.name}`, e instanceof Error ? e.message : undefined);
  }
}

function confirmPage(id: string, title: string, confirmLabel: string, onConfirm: () => Promise<void> | void, popCount = 1): Page {
  return {
    kind: 'menu', id: `confirm-${id}`, title,
    items: () => [
      { key: 'cancel', label: 'Cancel', action: pop },
      {
        key: 'ok', label: confirmLabel,
        action: async () => { await onConfirm(); for (let i = 0; i < popCount; i++) pop(); },
      },
    ],
  };
}

/** Shown while downloads are waiting: no connection or Offline Mode ("Offline"), or Wi-Fi only on mobile data. */
const blockLabel = (): string | undefined => {
  const block = downloadBlock();
  return block === 'wifi' ? 'Waiting for Wi-Fi' : block === 'offline' ? 'Offline' : undefined;
};

function downloadDetail(r: DownloadRow | undefined): string | undefined {
  if (!r) return undefined;
  const pct = r.bytes_total ? Math.round((r.bytes_written / r.bytes_total) * 100) : 0;
  switch (r.status) {
    case 'done': return undefined;
    case 'downloading': return `${pct}%`;
    case 'queued': return blockLabel() ?? 'Queued';
    case 'paused': return `Paused ${pct}%`;
    case 'error': return 'Failed';
  }
}

// ---------- speakers (Music Assistant) ----------

/** An album's songs in the order its page shows them; offline, the downloaded ones. */
async function songsOfAlbum(albumId: string): Promise<Track[]> {
  await confirmOnline();
  let tracks: Track[];
  if (networkStore.get().online) {
    const { api, session } = authed();
    tracks = await getAlbumTracks(api, session.userId, albumId);
  } else {
    tracks = (await downloadedTracks()).filter((t) => t.albumId === albumId).sort(sortTracks);
  }
  if (!tracks.length) {
    if (!networkStore.get().online) notConnected();
    throw new Error('Empty album');
  }
  return sortBy(tracks, currentSort(ALBUM_TRACK_SORT, settingsStore.get().sorts), TRACK_KEYS, (t) => t.name);
}

export const albumPlayable = (albumId: string): Playable =>
  ({ id: albumId, now: () => void playAlbumNow(albumId), songs: () => songsOfAlbum(albumId) });

/** A playlist's songs in the order its page shows them; offline, the downloaded ones. */
function playlistPlayable(id: string): Playable {
  const songs = async () => {
    await confirmOnline();
    let tracks: Track[];
    if (networkStore.get().online) {
      const { api, session } = authed();
      tracks = await getPlaylistTracks(api, session.userId, id);
    } else {
      const o = await loadOffline();
      const p = o.playlists.find((x) => x.id === id);
      tracks = p ? playlistTracks(o, p) : [];
    }
    if (!tracks.length) {
      if (!networkStore.get().online) notConnected();
      throw new Error('Empty playlist');
    }
    return sortBy(tracks, currentSort(PLAYLIST_TRACK_SORT, settingsStore.get().sorts), TRACK_KEYS, (t) => t.name);
  };
  return { id, songs, now: () => void withBusy(`play-playlist:${id}`, async () => playAndShow(await songs(), 0, false, true)) };
}

const randomAlbumPlayable: Playable = {
  id: 'random-album', now: () => void withBusy('random-album', playRandomAlbum), songs: () => randomAlbumTracks(),
};

const shuffleAllPlayable: Playable = {
  id: 'random-shuffled',
  now: () => void withBusy('random-shuffled', playRandomShuffled),
  songs: async () => {
    const { api, session } = authed();
    return withoutIgnored(await getSongs(api, session.userId, { random: true }));
  },
};

/** Play Now: on the iPhone, as always. */
export const playAlbumNow = (albumId: string) =>
  withBusy(`play-album:${albumId}`, async () => playAndShow(await songsOfAlbum(albumId), 0));

/** The device list of Play On; `songs` fetches what the chosen speaker gets. */
export function onSpeakerPage(songs: () => Promise<Track[]>, started?: (speakerId: string) => Promise<unknown>): Page {
  return {
    kind: 'menu', id: 'speakers', title: 'Play On', empty: 'No speakers',
    load: listSpeakers,
    items: (speakers: Speaker[]) => speakers.map((s) => ({
      key: s.player_id,
      label: busyLabel(`speaker:${s.player_id}`) ?? s.name,
      detail: s.playback_state === 'playing' ? 'Playing' : undefined,
      chevron: false,
      action: () => withBusy(`speaker:${s.player_id}`, async () => {
        await playOnSpeaker(s.player_id, await songs());
        await started?.(s.player_id);
        selectDevice(s);
        // Unless MENU already left the list while the speaker was starting.
        const { stack } = navStore.get();
        if (stack[stack.length - 1]?.id !== 'speakers') return;
        pop();
        const under = navStore.get().stack;
        if (under[under.length - 1]?.kind !== 'nowPlaying') push(nowPlayingPage);
      }),
    })),
  };
}

/** The playing song and what follows it go to a speaker, from where the iPhone is; the iPhone pauses. */
export const moveToSpeakerPage = (): Page => ({
  ...onSpeakerPage(async () => {
    const { queue, index } = playerStore.get();
    return queue.slice(Math.max(0, index));
  }, async (speakerId) => {
    const at = Math.round(playerStore.get().position);
    pauseMain();
    // Not worth failing the move over: the song then starts at the beginning.
    if (at > 0) await callMusicAssistant('players/cmd/seek', { player_id: speakerId, position: at }).catch(() => {});
  }),
  title: 'Move To',
});

/** Add speakers to the one that is playing, or take them out again. */
export function groupPage(leader: Speaker): Page {
  return {
    kind: 'menu', id: 'group', title: 'Group Speakers', empty: 'No speakers can join this one',
    load: () => loadGroup(leader.player_id),
    items: (speakers: Speaker[]) => speakers.map((s) => ({
      key: s.player_id,
      label: busyLabel(`group:${s.player_id}`) ?? s.name,
      detail: groupStore.get().members.includes(s.player_id) ? '✓' : undefined,
      chevron: false,
      action: () => withBusy(`group:${s.player_id}`, () => toggleMember(leader.player_id, s.player_id)),
    })),
  };
}

// ---------- from Now Playing ----------

export function goToAlbum(track: Track) {
  if (!track.albumId) return;
  const title = track.albumName ?? 'Album';
  push(networkStore.get().online ? albumPage(track.albumId, title) : offlineAlbumPage(track.albumId, title));
}

export async function goToArtist(track: Track) {
  if (!networkStore.get().online) return push(offlineAlbumsPage({ artist: track.artist }, track.artist));
  try {
    const { api, session } = authed();
    const artist = await getTrackArtist(api, session.userId, track.id);
    if (artist) push(albumsPage({ artistId: artist.id }, artist.name));
  } catch (e) {
    console.warn('[go to artist]', e instanceof Error ? e.message : e);
  }
}

/** The playlists to add a song to, with their covers; the one added to last comes first. */
export const playlistChoices = async () => lastUsedFirst(await allPlaylistChoices(), settingsStore.get().lastPlaylistId);

async function allPlaylistChoices() {
  if (!networkStore.get().online) {
    return (await getCachedPlaylists()).map((p) => ({ id: p.id, name: p.name, thumb: p.imageFile ? imageFileUri(p.imageFile) : null }));
  }
  const { api, session } = authed();
  return (await getPlaylists(api, session.userId)).map((p) => ({
    id: p.id, name: p.name, thumb: p.imageItemId ? imageUrl(session, p.imageItemId, 80) : null,
  }));
}

async function inPlaylist(playlistId: string, trackId: string): Promise<boolean> {
  if (!networkStore.get().online || isLocalPlaylist(playlistId)) {
    return !!(await getCachedPlaylists()).find((p) => p.id === playlistId)?.trackIds.includes(trackId);
  }
  const { api, session } = authed();
  return (await getPlaylistTracks(api, session.userId, playlistId)).some((t) => t.id === trackId);
}

/** Jellyfin 12 keeps a song twice when asked to (10.11 silently didn't), so it is asked first. */
const confirmDuplicate = (name: string) => new Promise<boolean>((resolve) => Alert.alert(
  'Already in Playlist', `“${name}” already has this song. Add it again?`,
  [{ text: 'Cancel', style: 'cancel', onPress: () => resolve(false) }, { text: 'Add', onPress: () => resolve(true) }],
));

export const addTrackToPlaylist = (playlistId: string, name: string, trackId: string, done: () => void) =>
  withBusy(`add:${playlistId}`, async () => {
    if ((await inPlaylist(playlistId, trackId)) && !(await confirmDuplicate(name))) return;
    if (!networkStore.get().online || isLocalPlaylist(playlistId)) {
      await editPlaylist({ kind: 'add', playlistId, trackId });
    } else {
      const { api, session } = authed();
      await addToPlaylist(api, session.userId, playlistId, trackId);
    }
    updateSettings({ lastPlaylistId: playlistId });
    done();
  });

/** Asks first, then takes the song out of the playlist (the song itself stays). */
export const removeEntryPage = (entry: PlaylistEntry): Page => confirmPage(`remove-${entry.entryId}`, entry.name,
  entry.copies > 1 ? `Remove All ${entry.copies} Copies` : 'Remove from Playlist', async () => {
  try {
    if (!networkStore.get().online || isLocalPlaylist(entry.playlistId)) {
      await editPlaylist({ kind: 'remove', playlistId: entry.playlistId, trackId: entry.trackId });
    } else {
      const { api } = authed();
      await removeFromPlaylist(api, entry.playlistId, entry.entryId);
    }
    reloadStore.set((s) => ({ n: s.n + 1 }));
  } catch (e) {
    Alert.alert('Couldn’t remove the song', e instanceof Error ? e.message : undefined);
  }
});

/** Asks for a name, then makes a playlist with this song in it. */
export function newPlaylist(trackId: string, done: () => void) {
  Alert.prompt('New Playlist', undefined, async (name) => {
    if (!name.trim()) return;
    try {
      if (!networkStore.get().online) {
        const playlistId = `local-${Date.now()}`;
        await editPlaylist({ kind: 'create', playlistId, name: name.trim(), trackIds: [trackId] });
        updateSettings({ lastPlaylistId: playlistId });
      } else {
        const { api, session } = authed();
        const made = await createPlaylist(api, session.userId, name.trim(), trackId);
        if (made) updateSettings({ lastPlaylistId: made });
      }
      reloadStore.set((s) => ({ n: s.n + 1 }));
      done();
    } catch (e) {
      Alert.alert('Couldn’t create the playlist', e instanceof Error ? e.message : undefined);
    }
  });
}

/** The letters of a list sorted by a name; picking one moves the highlight to its first row. */
export function letterPage(list: Extract<Page, { kind: 'menu' }>): Page {
  const sort = list.sort ? currentSort(list.sort, settingsStore.get().sorts) : undefined;
  const rows = list.items(getPageData(list.id), { rows: downloadStore.get().rows, online: networkStore.get().online, sort });
  const first = new Map<string, number>();
  rows.forEach((row, i) => {
    const name = row.header ? undefined : list.sort ? row.sortText : row.label;
    if (name !== undefined && !first.has(indexChar(name))) first.set(indexChar(name), i);
  });
  return {
    kind: 'menu', id: `letters-${list.id}`, title: 'Jump to Letter', empty: 'Nothing to jump to',
    items: () => [...first].map(([letter, i]) => ({
      key: letter, label: letter, chevron: false,
      action: () => { setSelection(list.id, i); setScroll(list.id, i); pop(); },
    })),
  };
}

// ---------- main menu ----------

// ---------- random ----------

/** "Loading…" or "Failed" while a slow action runs (shown in place of the row's label). */
const busyLabel = (key: string): string | undefined => {
  const busy = busyStore.get().key;
  return busy === key ? 'Loading…' : busy === `${key}:failed` ? 'Failed' : undefined;
};

/** Downloaded tracks (what's available offline). */
async function downloadedTracks(): Promise<Track[]> {
  const rows = downloadStore.get().rows;
  return (await getCachedTracks()).filter((t) => rows[t.id]?.status === 'done');
}

async function randomAlbumTracks(tries = 0): Promise<Track[]> {
  const { api, session } = authed();
  const album = await getRandomAlbum(api, session.userId);
  if (!album) throw new Error('No albums');
  const wanted = await withoutIgnored(await getAlbumTracks(api, session.userId, album.id));
  // Empty or ignored: pick another (a few tries, in case everything is).
  if (!wanted.length && tries < 5) return randomAlbumTracks(tries + 1);
  if (!wanted.length) throw new Error('Nothing to play');
  return wanted;
}

/** The next random album, fetched ahead so a click on Random Album starts at once. */
let readyAlbum: { token: string; tracks: Promise<Track[] | null> } | null = null;
export function prepareRandomAlbum() {
  const token = getCurrent().session?.token;
  if (!token || readyAlbum?.token === token) return;
  readyAlbum = { token, tracks: randomAlbumTracks().catch(() => null) };
}

export const startRandomAlbum = () => withBusy('random-album', playRandomAlbum);

/** Starts a random album from the first track. Offline it picks from the downloaded albums. */
async function playRandomAlbum() {
  await confirmOnline();
  if (networkStore.get().online) {
    const ready = readyAlbum?.token === getCurrent().session?.token ? await readyAlbum?.tracks : null;
    readyAlbum = null;
    // Something on it may have been ignored since it was fetched.
    const still = ready ? await withoutIgnored(ready) : [];
    await playAndShow(still.length ? still : await randomAlbumTracks(), 0);
    prepareRandomAlbum();
    return;
  }
  const tracks = await withoutIgnored(await downloadedTracks());
  const albumIds = [...new Set(tracks.map((t) => t.albumId).filter((id): id is string => !!id))];
  if (!albumIds.length) throw new Error('Nothing downloaded');
  const albumId = albumIds[Math.floor(Math.random() * albumIds.length)];
  await playAndShow(tracks.filter((t) => t.albumId === albumId).sort(sortTracks), 0);
}

/**
 * Shuffles the songs of the library, or of one artist or genre. The server picks in random order: a few songs start at
 * once and the rest join the queue while they play.
 */
async function shuffleFromServer(of: { parentId?: string; artistId?: string; genreId?: string }) {
  const { api, session } = authed();
  // Shuffling an ignored artist or genre yourself still plays it.
  const picked = of.artistId ?? of.genreId;
  const filter = picked && ignoredStore.get().ids[picked] ? async (list: Track[]) => list : withoutIgnored;
  // A speaker gets its queue in one go, so no quick first few there.
  if (deviceStore.get().speaker) {
    const all = await filter(await getSongs(api, session.userId, { ...of, random: true }));
    if (!all.length) throw new Error('No songs');
    return playAndShow(all, 0, true);
  }
  let first = await filter(await getSongs(api, session.userId, { ...of, random: true, limit: 20 }));
  if (!first.length) first = await filter(await getSongs(api, session.userId, { ...of, random: true }));
  if (!first.length) throw new Error('No songs');
  if (!(await playAndShow(first, 0, true))) return;
  const started = queueGeneration();
  void getSongs(api, session.userId, { ...of, random: true })
    .then(filter)
    .then((all) => extendQueue(started, all))
    .catch((e) => console.warn('[shuffle all]', e instanceof Error ? e.message : e));
}

const shuffleAllRow = (key: string, action: () => Promise<unknown>): MenuItem => ({
  key: 'shuffle-all', label: busyLabel(key) ?? 'Shuffle All', icon: 'shuffle', header: true, groupEnd: true, chevron: false,
  action: () => withBusy(key, action),
});

/** Starts a random song and shuffles through the rest of the library. */
async function playRandomShuffled() {
  await confirmOnline();
  if (networkStore.get().online) {
    await shuffleFromServer({});
    return;
  }
  const tracks = await withoutIgnored(await downloadedTracks());
  if (!tracks.length) throw new Error('Nothing downloaded');
  await playAndShow(tracks, randomIndex(tracks), true);
}

/** Plays one of the playlists that has songs; offline, one with downloaded songs. */
export const startRandomPlaylist = () => withBusy('random-playlist', async () => {
  await confirmOnline();
  const lists = (await library.playlists()).filter((p) => p.count !== 0);
  if (!lists.length) throw new Error('No playlists');
  await playAndShow(await playlistPlayable(lists[randomIndex(lists)].id).songs(), 0, false, true);
});

export const openPlaylists = () => push(networkStore.get().online ? playlistsPage : offlinePlaylistsPage);

export const startShuffleAll = () => withBusy('random-shuffled', playRandomShuffled);

export const mainMenu: Page = {
  kind: 'menu', id: 'main', title: 'Jellypod',
  // The last played album's cover floats across the right half of the screen.
  art: true,
  items: (_d, ctx) => {
    if (ctx.online) prepareRandomAlbum();
    // Offline there is only something to play when songs are downloaded.
    const nothingToPlay = !ctx.online && !Object.values(rowsOf(ctx.rows)).some((r) => r.status === 'done');
    return [
      // Dimmed while nothing is playing, but still opens (it says "Nothing playing").
      { key: 'np', label: 'Now Playing', open: () => nowPlayingPage, dim: !ctx.currentTrackId },
      { key: 'music', label: 'Music', open: () => musicMenu },
      { key: 'playlists', label: 'Playlists', open: () => (ctx.online ? playlistsPage : offlinePlaylistsPage) },
      {
        key: 'random-album', label: busyLabel('random-album') ?? 'Random Album', chevron: false, dim: nothingToPlay,
        play: nothingToPlay ? undefined : randomAlbumPlayable,
        action: () => withBusy('random-album', playRandomAlbum),
      },
      {
        key: 'random-shuffled', label: busyLabel('random-shuffled') ?? 'Shuffle All Songs', chevron: false, dim: nothingToPlay,
        play: nothingToPlay ? undefined : shuffleAllPlayable,
        action: () => withBusy('random-shuffled', playRandomShuffled),
      },
      // Works offline too, with downloaded songs.
      { key: 'games', label: 'Games', open: () => gamesMenu },
      // Downloads is inside Settings.
      { key: 'settings', label: 'Settings', open: () => settingsMenu },
    ];
  },
};

// ---------- cover flow ----------

/** All albums when online; only downloaded albums (with saved covers) when offline. */
function coverFlowPage(): Page {
  let offline = false;
  return {
    kind: 'coverFlow', id: 'coverflow', title: 'Cover Flow', empty: 'No albums',
    load: async () => {
      offline = !networkStore.get().online;
      if (offline) {
        const done = new Set(Object.values(downloadStore.get().rows).filter((r) => r.status === 'done').map((r) => r.album_id));
        const albums = (await getCachedAlbums()).filter((a) => done.has(a.id));
        // Order comes from the Cover Flow sort setting (Quick Settings while in Cover Flow).
        return albums.map((a) => ({
          id: a.id, title: a.name, subtitle: a.artist, year: a.year, duration: a.duration, added: a.added, favorite: a.favorite,
          imageUri: a.imageFile ? imageFileUri(a.imageFile) : undefined,
        }));
      }
      const { api, session } = authed();
      const albums = await getAlbums(api, session.userId, {});
      return albums.map((a) => ({
        id: a.id, title: a.name, subtitle: a.artist, year: a.year, duration: a.duration, added: a.added, favorite: a.favorite,
        imageUri: a.imageItemId ? imageUrl(session, a.imageItemId, 300) : undefined,
      }));
    },
    open: (item) => (offline ? offlineAlbumPage(item.id, item.title) : albumPage(item.id, item.title)),
  };
}

// ---------- online browsing ----------

/** Music: Cover Flow, Albums, Artists, Songs, Genres, Favorites. Cover Flow also works offline (downloaded albums). */
const musicMenu: Page = {
  kind: 'menu', id: 'music', title: 'Music', art: true,
  load: async () => {
    // Offline there is no server to ask for libraries.
    if (!networkStore.get().online) return [];
    const { api, session } = authed();
    return getLibraries(api, session.userId);
  },
  items: (libs: Library[], ctx) => {
    // Cover Flow only for skins that have it.
    const coverFlow: MenuItem[] = skinHooks().features.coverFlow ? [{ key: 'coverflow', label: 'Cover Flow', open: coverFlowPage }] : [];
    // Search is always the last row and needs the server.
    const search: MenuItem = { key: 'search', label: 'Search', open: () => searchPage };
    // What you played lately: kept on the phone, so it is there offline too.
    const recent: MenuItem = { key: 'recent', label: 'Recently Played', open: () => recentlyPlayedPage };
    const year: MenuItem = { key: 'year', label: 'Year in Music', open: () => yearPage };
    // Offline: browse what is downloaded (Playlists are on the main menu).
    if (!ctx.online) {
      return [
        ...coverFlow,
        { key: 'albums', label: 'Albums', open: () => offlineAlbumsPage() },
        { key: 'artists', label: 'Artists', open: () => offlineArtistsPage() },
        { key: 'songs', label: 'Songs', open: () => offlineSongsPage() },
        { key: 'genres', label: 'Genres', open: () => offlineGenresPage },
        recent,
        { key: 'recently-added', label: 'Recently Added', open: () => offlineRecentlyAddedPage },
        { key: 'most-played', label: 'Most Played', open: () => offlineMostPlayedPage },
        { key: 'favorites', label: 'Favorites', open: () => offlineFavoritesMenu },
        year,
        search,
      ];
    }
    if (!libs.length) return [...coverFlow, { key: 'none', label: 'No music libraries found', chevron: false, dim: true }, recent, search];
    const newest: MenuItem[] = [
      { key: 'recently-added', label: 'Recently Added', open: () => recentlyAddedPage },
      { key: 'most-played', label: 'Most Played', open: () => mostPlayedPage },
      year,
    ];
    // With a single music library its sections are listed here directly.
    if (libs.length === 1) {
      const sections = libraryItems(libs[0]).flatMap((item) => (item.key === 'favorites' ? [recent, item] : [item]));
      return [...coverFlow, ...sections, ...newest, search];
    }
    return [...coverFlow, ...libs.map((l) => ({ key: l.id, label: l.name, open: () => libraryMenu(l) })), ...newest, recent, search];
  },
};

/** The 50 newest albums, newest first. */
const recentlyAddedPage: Page = {
  kind: 'menu', id: 'recently-added', title: 'Recently Added', empty: 'No albums', rich: true, counter: true,
  load: async () => { const { api, session } = authed(); return recentlyAdded(await getAlbums(api, session.userId, {}), 50); },
  items: (albums: Album[]) => {
    const { session } = authed();
    return albums.map((a) => ({
      key: a.id, label: a.name, subtitle: a.artist, albumId: a.id, favId: a.id, ignoreId: a.id, ignored: a.ignored, favorite: a.favorite,
      thumb: a.imageItemId ? imageUrl(session, a.imageItemId, 160) : null,
      open: () => albumPage(a.id, a.name),
    }));
  },
};

/** The server's order (most played first) is the point, so this list has no sorting. */
const mostPlayedPage: Page = {
  kind: 'menu', id: 'most-played', title: 'Most Played', empty: 'Nothing played yet', counter: true,
  load: async () => { const { api, session } = authed(); return getMostPlayed(api, session.userId); },
  items: (tracks: Track[], ctx) => {
    const thumb = songThumbs(ctx.online);
    return !tracks.length ? [] : [
    ...playRows(tracks, { playLabel: 'Play All' }),
    ...tracks.map((t, i) => ({
      thumb: thumb(t),
      key: t.id, label: t.name, favId: t.id, ignoreId: t.id, ignored: t.ignored, favorite: t.favorite, track: t,
      playing: ctx.currentTrackId === t.id, action: () => playAndShow(tracks, i),
    })),
    ];
  },
};

/** Offline: the song (or album) itself, then downloaded songs by the same artist or in the same genre, shuffled. */
async function localMix(itemId: string): Promise<Track[]> {
  const all = await withoutIgnored(await downloadedTracks());
  const seeds = all.filter((t) => t.id === itemId || t.albumId === itemId);
  const artists = new Set(seeds.map((t) => t.artist));
  const genres = new Set(seeds.flatMap((t) => t.genres ?? []));
  const alike = all.filter((t) => !seeds.includes(t) && (artists.has(t.artist) || t.genres?.some((g) => genres.has(g))));
  for (let i = alike.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [alike[i], alike[j]] = [alike[j], alike[i]];
  }
  return seeds.length ? [seeds[0], ...alike].slice(0, 50) : [];
}

/** Plays a mix like this song, album or artist. If there is none, what is playing carries on. */
export const instantMix = (itemId: string) =>
  withBusy(`mix:${itemId}`, async () => {
    let tracks: Track[];
    if (networkStore.get().online) {
      const { api, session } = authed();
      tracks = await withoutIgnored(await getInstantMix(api, session.userId, itemId));
    } else {
      tracks = await localMix(itemId);
    }
    if (!tracks.length) throw new Error('No mix');
    await playAndShow(tracks, 0);
  });

/** What the app has seen you finish this year. Starts counting from the day this was installed. */
const yearPage: Page = {
  kind: 'menu', id: 'year', title: 'Year in Music', empty: 'Nothing counted yet',
  load: getYearPlays,
  items: (plays: Play[]) => {
    const s = summarise(plays, new Date().getFullYear());
    if (!s.plays) return [];
    const info = (key: string, label: string, detail?: string): MenuItem => ({ key, label, detail, chevron: false, action: () => {} });
    const section = (title: string, list: { name: string; plays: number }[]): MenuItem[] => [
      { ...info(title, title), header: true, icon: 'trophy' },
      ...list.map((t, i) => info(`${title}-${i}`, `${i + 1}. ${t.name}`, String(t.plays))),
    ];
    return [
      info('plays', 'Songs Played', String(s.plays)), info('minutes', 'Minutes', String(s.minutes)),
      ...section('Top Songs', s.songs), ...section('Top Artists', s.artists), ...section('Top Albums', s.albums),
    ];
  },
};

function libraryItems(lib: Library): MenuItem[] {
  return [
    { key: 'albums', label: 'Albums', open: () => albumsPage({ parentId: lib.id }, 'Albums') },
    { key: 'artists', label: 'Artists', open: () => artistsPage(lib.id) },
    { key: 'songs', label: 'Songs', open: () => songsPage(lib.id) },
    { key: 'genres', label: 'Genres', open: () => genresPage(lib.id) },
    { key: 'favorites', label: 'Favorites', open: () => favoritesMenu(lib.id) },
  ];
}

export const UP_NEXT_ID = 'up-next';

/** What is queued: the songs already played (dimmed), the playing one, and what comes next. Select plays that song. */
export const upNextPage: Page = {
  kind: 'menu', id: UP_NEXT_ID, title: 'Queue', empty: 'Nothing queued', counter: true,
  items: () => {
    const { queue, index } = playerStore.get();
    const thumb = songThumbs(networkStore.get().online);
    return queue.map((t, i) => ({
      thumb: thumb(t),
      // The same song can be in the queue twice, so the position is part of the key.
      key: `${t.id}:${i}`,
      label: t.name,
      detail: formatTime(t.duration),
      playing: i === index,
      dim: i < index,
      favId: t.id,
      favorite: t.favorite,
      queueIndex: i,
      action: () => playQueueIndex(i),
    }));
  },
};

/** The songs you played lately, most recent first. Offline, songs that aren't downloaded can't be played. */
const recentlyPlayedPage: Page = {
  kind: 'menu', id: 'recent', title: 'Recently Played', empty: 'Nothing played yet', counter: true,
  sort: RECENT_SORT,
  load: () => getHistory(100),
  items: (tracks: Track[], ctx) => !tracks.length ? [] : [
    { key: 'recent-albums', label: 'Recent Albums', header: true, icon: 'disc', open: () => recentAlbumsPage },
    ...trackItems(tracks, ctx, RECENT_SORT, 'Play All').map((item) =>
      !ctx.online && item.favId && !localTrackUri(item.favId) ? { ...item, dim: true } : item,
    ),
  ],
};

/** One song of each album you played lately, most recent first. */
const recentAlbums = (tracks: Track[]) => tracks.filter((t, i) => t.albumId && tracks.findIndex((o) => o.albumId === t.albumId) === i);

const recentAlbumsPage: Page = {
  kind: 'menu', id: 'recent-albums', title: 'Recent Albums', empty: 'Nothing played yet', rich: true,
  load: () => getHistory(100),
  items: (tracks: Track[], ctx) => recentAlbums(tracks).map((t) => {
    const file = ctx.online ? null : readAlbumImage(t.albumId!);
    const title = t.albumName ?? 'Album';
    return {
      key: t.albumId!, label: t.albumName ?? 'Unknown album', subtitle: t.artist, albumId: t.albumId,
      dim: !ctx.online && !Object.values(rowsOf(ctx.rows)).some((r) => r.album_id === t.albumId && r.status === 'done'),
      thumb: file ? imageFileUri(file) : ctx.online && t.imageItemId ? imageUrl(authed().session, t.imageItemId, 160) : null,
      open: () => (ctx.online ? albumPage(t.albumId!, title) : offlineAlbumPage(t.albumId!, title)),
    };
  }),
};

const brickPage: Page = { kind: 'brick', id: 'brick', title: 'Brick' };
const snakePage: Page = { kind: 'snake', id: 'snake', title: 'Snake' };
const solitairePage: Page = { kind: 'solitaire', id: 'solitaire', title: 'Solitaire' };
const sudokuPage: Page = { kind: 'sudoku', id: 'sudoku', title: 'Sudoku' };

const gamesMenu: Page = {
  kind: 'menu', id: 'games', title: 'Games',
  items: () => [
    { key: 'quiz', label: 'Music Quiz', open: () => quizMenu },
    { key: 'cover-quiz', label: 'Cover Quiz', open: () => quizPage({ kind: 'cover' }) },
    { key: 'year-quiz', label: 'Year Quiz', open: () => quizPage({ kind: 'year' }) },
    // Only the iPod skin draws these.
    ...(skinHooks().features.coverFlow ? [
      { key: 'brick', label: 'Brick', open: () => brickPage },
      { key: 'snake', label: 'Snake', open: () => snakePage },
      { key: 'solitaire', label: 'Solitaire', open: () => solitairePage },
      { key: 'sudoku', label: 'Sudoku', open: () => sudokuPage },
    ] : []),
  ],
};

/** A quiz game on one theme. */
const quizPage = (filter: QuizFilter): Page => ({ kind: 'quiz', id: `quiz-${filterKey(filter)}`, title: filterTitle(filter), filter });

/** Offline, the quiz themes are picked from what is downloaded. */
const offlineQuizPage = (kind: 'artist' | 'album' | 'genre' | 'playlist', title: string): Page => ({
  kind: 'menu', id: `quiz-offline-${kind}`, title, empty: 'Nothing downloaded', letters: true,
  load: loadOffline,
  items: (o: Offline) => {
    const choices: { id: string; name: string }[] = kind === 'playlist'
      ? o.playlists.filter((p) => playlistTracks(o, p).length)
      : kind === 'album' ? albumsWithSongs(o)
      : [...new Set(kind === 'artist'
        ? albumsWithSongs(o).map((a) => a.artist).filter(Boolean)
        : albumsWithSongs(o).flatMap((a) => genresOfAlbum(o, a)))].map((name) => ({ id: name, name }));
    return choices.sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({
      key: c.id, label: c.name, open: () => quizPage({ kind, id: c.id, name: c.name }),
    }));
  },
});

/**
 * Music Quiz main menu: what the questions are about. Everything, favourites, one artist, one genre, one playlist
 * or one decade. Offline the same themes, from the downloaded songs.
 */
const quizMenu: Page = {
  kind: 'menu', id: 'quiz-menu', title: 'Music Quiz',
  items: (_d, ctx) => {
    const all: MenuItem = { key: 'all', label: 'All Songs', open: () => quizPage({ kind: 'all' }) };
    const clip = settingsStore.get().quizClip;
    const toggle = () => updateSettings({ quizClip: clip === 'random' ? 'start' : 'random' });
    return [
      { key: 'clip', label: 'Clip', detail: clip === 'random' ? 'Random Part' : 'Start of Song', chevron: false, header: true, groupEnd: true, action: toggle, adjust: toggle },
      all,
      { key: 'favorites', label: 'Favorites', open: () => quizPage({ kind: 'favorites' }) },
      { key: 'artist', label: 'By Artist', open: () => (ctx.online ? quizArtistsPage : offlineQuizPage('artist', 'Artist')) },
      { key: 'album', label: 'By Album', open: () => (ctx.online ? quizAlbumsPage : offlineQuizPage('album', 'Album')) },
      { key: 'genre', label: 'By Genre', open: () => (ctx.online ? quizGenresPage : offlineQuizPage('genre', 'Genre')) },
      { key: 'playlist', label: 'By Playlist', open: () => (ctx.online ? quizPlaylistsPage : offlineQuizPage('playlist', 'Playlist')) },
      { key: 'decade', label: 'By Decade', open: () => quizDecadesPage },
    ];
  },
};

const quizArtistsPage: Page = {
  kind: 'menu', id: 'quiz-artists', title: 'Artist', empty: 'No artists', letters: true, counter: true,
  load: async () => { const { api, session } = authed(); return getArtists(api, session.userId); },
  items: (artists: Artist[]) =>
    sortBy(artists, { key: 'name', desc: false }, ARTIST_KEYS, (a) => a.name).map((a) => ({
      key: a.id, label: a.name, open: () => quizPage({ kind: 'artist', id: a.id, name: a.name }),
    })),
};

const quizAlbumsPage: Page = {
  kind: 'menu', id: 'quiz-albums', title: 'Album', empty: 'No albums', letters: true, counter: true,
  load: async () => { const { api, session } = authed(); return getAlbums(api, session.userId, {}); },
  items: (albums: Album[]) =>
    sortBy(albums, { key: 'name', desc: false }, ALBUM_KEYS, (a) => a.name).map((a) => ({
      key: a.id, label: a.name, detail: undefined, open: () => quizPage({ kind: 'album', id: a.id, name: a.name }),
    })),
};

const quizGenresPage: Page = {
  kind: 'menu', id: 'quiz-genres', title: 'Genre', empty: 'No genres', letters: true,
  load: async () => { const { api, session } = authed(); return getGenres(api, session.userId); },
  items: (genres: Genre[]) =>
    sortBy(genres, { key: 'name', desc: false }, GENRE_KEYS, (g) => g.name).map((g) => ({
      key: g.id, label: g.name, open: () => quizPage({ kind: 'genre', id: g.id, name: g.name }),
    })),
};

const quizPlaylistsPage: Page = {
  kind: 'menu', id: 'quiz-playlists', title: 'Playlist', empty: 'No playlists', letters: true,
  load: async () => { const { api, session } = authed(); return getPlaylists(api, session.userId); },
  items: (playlists: Playlist[]) =>
    sortBy(playlists, { key: 'name', desc: false }, PLAYLIST_KEYS, (p) => p.name).map((p) => ({
      key: p.id, label: p.name, open: () => quizPage({ kind: 'playlist', id: p.id, name: p.name }),
    })),
};

const quizDecadesPage: Page = {
  kind: 'menu', id: 'quiz-decades', title: 'Decade',
  items: () => [2020, 2010, 2000, 1990, 1980, 1970, 1960, 1950].map((start) => ({
    key: String(start), label: `${start}s`, open: () => quizPage({ kind: 'decade', start }),
  })),
};

/** Search box with the on-screen keyboard; what is typed becomes a list of artists, albums and songs. */
/** What a search result is, shown as a small icon on its second line. */
const ARTIST_KIND = { icon: 'person', label: 'Artist' } as const;
const ALBUM_KIND = { icon: 'disc', label: 'Album' } as const;
const SONG_KIND = { icon: 'musical-note', label: 'Song' } as const;

const PLAYLIST_KIND = { icon: 'list', label: 'Playlist' } as const;

/** Names to compare a misspelled search with: fetched the first time it is needed, kept until the app closes. */
let names: { user: string; all: Promise<SearchResults> } | null = null;

async function closeMatches(term: string): Promise<SearchResults> {
  const { api, session } = authed();
  const user = session.userId;
  if (names?.user !== user) {
    const all = Promise.all([getArtists(api, user), getAllAlbums(api, user), getSongs(api, user, {}), getPlaylists(api, user)])
      .then(([artists, albums, tracks, playlists]) => ({ artists, albums, tracks, playlists }));
    names = { user, all };
    all.catch(() => { names = null; });
  }
  const all = await names.all;
  const near = <T extends { name: string }>(list: T[], limit: number) => fuzzyFind(list, (i) => i.name, term, limit);
  return { artists: near(all.artists, 20), albums: near(all.albums, 30), tracks: near(all.tracks, 50), playlists: near(all.playlists, 20) };
}

export const searchPage: Page = {
  kind: 'search', id: 'search', title: 'Search',
  results: (term) => (!networkStore.get().online ? offlineSearchResults(term) : {
    kind: 'menu', id: `search-${term}`, title: 'Search', empty: 'No results', rich: true,
    load: async () => {
      const { api, session } = authed();
      const found = await searchLibrary(api, session.userId, term);
      return Object.values(found).some((list) => list.length) ? withRelatedAlbums(api, session.userId, found) : closeMatches(term);
    },
    items: (r: SearchResults) => {
      const { session } = authed();
      const art = (id?: string) => (id ? imageUrl(session, id, 160) : null);
      const artists: MenuItem[] = r.artists.map((a) => ({
        key: `artist-${a.id}`, label: a.name, subtitle: 'Artist', kind: ARTIST_KIND, thumb: art(a.imageItemId), favId: a.id, ignoreId: a.id, ignored: a.ignored, favorite: a.favorite,
        open: () => albumsPage({ artistId: a.id }, a.name),
      }));
      const albums: MenuItem[] = r.albums.map((a) => ({
        key: `album-${a.id}`, label: a.name, subtitle: a.artist || 'Album', kind: ALBUM_KIND, thumb: art(a.imageItemId), favId: a.id, ignoreId: a.id, ignored: a.ignored, favorite: a.favorite, albumId: a.id,
        open: () => albumPage(a.id, a.name),
      }));
      // Songs play from the one you pick, onwards through the other matches.
      const songs: MenuItem[] = r.tracks.map((t, i) => ({
        key: `song-${t.id}`, label: t.name, subtitle: t.artist || 'Song', kind: SONG_KIND, thumb: art(t.imageItemId), favId: t.id, ignoreId: t.id, ignored: t.ignored, favorite: t.favorite, track: t,
        action: () => playAndShow(r.tracks, i),
      }));
      const playlists: MenuItem[] = r.playlists.map((p) => ({
        key: `playlist-${p.id}`, label: p.name, subtitle: 'Playlist', kind: PLAYLIST_KIND, thumb: art(p.imageItemId),
        favId: p.id, play: playlistPlayable(p.id), open: () => playlistPage(p),
      }));
      // Albums, playlists, songs, then artists; unless an artist's name is what was typed.
      return searchOrder(term, r.artists, artists, r.albums, albums, songs, playlists);
    },
  }),
};

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Whether the typed text is (the start of) an artist's name: of the whole name or of one of its words. */
function artistTyped(term: string, artists: Artist[]): boolean {
  const typed = plain(term.trim());
  return artists.some((a) => {
    const name = plain(sortableName(a.name));
    return name.startsWith(typed) || name.split(/\s+/).some((word) => word.startsWith(typed));
  });
}

/**
 * Albums and songs named like what was typed come first, then the other albums (holding such a song, or by such an
 * artist), playlists and artists. Typing an artist's name puts the artists on top.
 */
function searchOrder(term: string, artists: Artist[], artistRows: MenuItem[], albums: { name: string }[], albumRows: MenuItem[], songs: MenuItem[], playlists: MenuItem[]): MenuItem[] {
  const typed = plain(term.trim());
  const named = (i: number) => plain(albums[i].name).includes(typed);
  const rest = [...albumRows.filter((_, i) => named(i)), ...songs, ...albumRows.filter((_, i) => !named(i)), ...playlists];
  return artistTyped(term, artists) ? [...artistRows, ...rest] : [...rest, ...artistRows];
}

const libraryMenu = (lib: Library): Page => ({
  kind: 'menu', id: `lib-${lib.id}`, title: lib.name, art: true, items: () => libraryItems(lib),
});

const artistsPage = (libId: string, favorite = false): Page => ({
  kind: 'menu', id: `artists-${libId}${favorite ? '-fav' : ''}`, title: favorite ? 'Artists' : 'Artists',
  empty: favorite ? 'No favorite artists' : 'No artists',
  letters: true, counter: true,
  sort: ARTIST_SORT,
  load: async () => { const { api, session } = authed(); return getArtists(api, session.userId, libId, favorite); },
  items: (artists: Artist[], ctx) => {
    const choice = choiceOf(ctx, ARTIST_SORT);
    const { session } = authed();
    return sortBy(artists, choice, ARTIST_KEYS, (a) => a.name).map((a) => ({
      thumb: a.imageItemId ? imageUrl(session, a.imageItemId, 80) : null,
      key: a.id, label: a.name, sortText: sortKeyText(ARTIST_SORT, choice, ARTIST_KEYS, a), favId: a.id, ignoreId: a.id, ignored: a.ignored, favorite: a.favorite,
      open: () => albumsPage({ artistId: a.id }, a.name),
    }));
  },
});

interface AlbumQuery { parentId?: string; artistId?: string; genreId?: string; favorite?: boolean }

const albumsPage = (q: AlbumQuery, title: string): Page => ({
  kind: 'menu', id: `albums-${[q.parentId, q.artistId, q.genreId, q.favorite ? 'fav' : ''].join('-')}`, title,
  empty: q.favorite ? 'No favorite albums' : 'No albums',
  letters: true, counter: true,
  sort: ALBUM_SORT,
  load: async () => { const { api, session } = authed(); return getAlbums(api, session.userId, q); },
  // Tall rows with the cover on the left and the artist under the title, like the original.
  rich: true,
  items: (albums: Album[], ctx) => {
    const { session } = authed();
    const choice = choiceOf(ctx, ALBUM_SORT);
    const rows: MenuItem[] = sortBy(albums, choice, ALBUM_KEYS, (a) => a.name).map((a) => ({
      key: a.id,
      label: a.name,
      sortText: sortKeyText(ALBUM_SORT, choice, ALBUM_KEYS, a),
      albumId: a.id,
      favId: a.id,
      ignoreId: a.id, ignored: a.ignored,
      favorite: a.favorite,
      // On an artist's own page the artist is the same on every row, so show the year instead.
      subtitle: q.artistId && a.year ? String(a.year) : a.artist,
      thumb: a.imageItemId ? imageUrl(session, a.imageItemId, 160) : null,
      open: () => albumPage(a.id, a.name),
    }));
    // An artist's or a genre's page can be shuffled as a whole.
    if (!rows.length || !(q.artistId || q.genreId)) return rows;
    const of = { parentId: q.parentId, artistId: q.artistId, genreId: q.genreId };
    return [shuffleAllRow(`shuffle:${q.artistId ?? q.genreId}`, () => shuffleFromServer(of)), ...rows];
  },
});

/**
 * "Play Album" / "Play Playlist" / "Play All" and "Play Shuffled": set apart from the tracks below them
 * (tinted, with icons). `playLabel` says what is being played.
 */
function playRows(tracks: Track[], opts: { playLabel: string; playlist?: boolean; fav?: { id: string; favorite?: boolean } }): MenuItem[] {
  const fav = opts.fav ? { favId: opts.fav.id, favorite: opts.fav.favorite } : {};
  return [
    { key: 'play', label: opts.playLabel, icon: 'play', header: true, chevron: false, action: () => playAndShow(tracks, 0, false, opts.playlist), ...fav },
    {
      key: 'play-shuffled', label: 'Play Shuffled', icon: 'shuffle', header: true, groupEnd: true, chevron: false,
      action: () => playAndShow(tracks, randomIndex(tracks), true, opts.playlist), ...fav,
    },
  ];
}

/** Adds "Resume" under Play Shuffled when this album was left part-way. Play Album stays first. */
function withResume(rows: MenuItem[], albumId: string, list: Track[]): MenuItem[] {
  void loadResume();
  const spot = resumeStore.get().spots[albumId];
  const at = spot ? list.findIndex((t) => t.id === spot.trackId) : -1;
  if (!spot || at < 0) return rows;
  const [play, shuffled] = rows;
  return [play, { ...shuffled, groupEnd: false }, {
    key: 'resume', label: 'Resume', detail: `${at + 1} · ${formatTime(spot.position)}`, icon: 'play-forward', header: true, groupEnd: true, chevron: false,
    action: async () => { await playAndShow(list, at);
      if (deviceStore.get().speaker) speakerControls.seek(spot.position);
      else await seek(spot.position);
    },
  }];
}

/** The last built song list: sorting thousands of songs on every wheel step made long lists lag. */
let builtSongs: { from: unknown[]; rows: MenuItem[] } | null = null;

/** Rows for a plain list of songs (Songs, Favorites, a playlist): Play and Play Shuffled first, then each song. */
function trackItems(tracks: Track[], ctx: MenuContext, config: SortConfig, playLabel: string): MenuItem[] {
  const choice = choiceOf(ctx, config);
  // Everything the rows are made from.
  const from = [tracks, ctx.rows, ctx.online, ctx.currentTrackId, config, choice.key, choice.desc, playLabel];
  if (builtSongs && from.every((v, i) => v === builtSongs?.from[i])) return builtSongs.rows;
  const rows = buildTrackItems(tracks, ctx, config, playLabel);
  builtSongs = { from, rows };
  return rows;
}

function buildTrackItems(tracks: Track[], ctx: MenuContext, config: SortConfig, playLabel: string): MenuItem[] {
  if (!tracks.length) return [];
  const rows = rowsOf(ctx.rows);
  const choice = choiceOf(ctx, config);
  // Play follows the sorted order: what you see is what plays.
  const list = sortBy(tracks, choice, TRACK_KEYS, (t) => t.name);
  const thumb = songThumbs(ctx.online);
  return [
    ...playRows(list, { playLabel, playlist: playLabel === 'Play Playlist' }),
    ...list.map((t, i) => ({
      thumb: thumb(t),
      // Playlists can contain the same song twice, so the position is part of the key.
      key: `${t.id}:${i}`,
      label: t.name,
      sortText: sortKeyText(config, choice, TRACK_KEYS, t),
      favId: t.id,
      ignoreId: t.id, ignored: t.ignored,
      favorite: t.favorite,
      track: t,
      detail: rows[t.id]?.status === 'done' ? '✓' : undefined,
      playing: ctx.currentTrackId === t.id,
      action: () => playAndShow(list, i, false, playLabel === 'Play Playlist'),
    })),
  ];
}

const FIRST_SONGS = 250;

const songsPage = (libId: string, favorite = false): Page => ({
  kind: 'menu', id: `songs-${libId}${favorite ? '-fav' : ''}`, title: 'Songs',
  empty: favorite ? 'No favorite songs' : 'No songs',
  letters: true, counter: true,
  sort: SONG_SORT,
  load: async (partial) => {
    const { api, session } = authed();
    const opts = { parentId: libId, favorite };
    // shortcut: Play and Play Shuffled cover only these until the rest arrives; the counter shows how many are in.
    const first = await getSongs(api, session.userId, { ...opts, limit: FIRST_SONGS });
    if (first.length < FIRST_SONGS) return first;
    partial(first);
    return getSongs(api, session.userId, opts);
  },
  items: (tracks: Track[], ctx) => trackItems(tracks, ctx, SONG_SORT, 'Play All'),
});

const genresPage = (libId: string): Page => ({
  kind: 'menu', id: `genres-${libId}`, title: 'Genres', empty: 'No genres', letters: true,
  sort: GENRE_SORT,
  load: async () => { const { api, session } = authed(); return getGenres(api, session.userId, libId); },
  items: (genres: Genre[], ctx) => {
    const choice = choiceOf(ctx, GENRE_SORT);
    return sortBy(genres, choice, GENRE_KEYS, (g) => g.name).map((g) => ({
      key: g.id, label: g.name, sortText: sortKeyText(GENRE_SORT, choice, GENRE_KEYS, g), ignoreId: g.id, ignored: g.ignored,
      open: () => albumsPage({ parentId: libId, genreId: g.id }, g.name),
    }));
  },
});

const favoritesMenu = (libId: string): Page => ({
  kind: 'menu', id: `favorites-${libId}`, title: 'Favorites',
  items: () => [
    { key: 'songs', label: 'Songs', open: () => songsPage(libId, true) },
    { key: 'albums', label: 'Albums', open: () => albumsPage({ parentId: libId, favorite: true }, 'Albums') },
    { key: 'artists', label: 'Artists', open: () => artistsPage(libId, true) },
  ],
});

/** Playlists aren't tied to one music library: Jellyfin keeps them in their own library. */
const playlistsPage: Page = {
  kind: 'menu', id: 'playlists', title: 'Playlists', empty: 'No playlists', letters: true, counter: true,
  sort: PLAYLIST_SORT,
  // Same tall rows as Albums: the playlist's cover on the left, its size under the name.
  rich: true,
  load: async () => { const { api, session } = authed(); return getPlaylists(api, session.userId); },
  items: (playlists: Playlist[], ctx) => {
    const { session } = authed();
    const choice = choiceOf(ctx, PLAYLIST_SORT);
    return sortBy(playlists, choice, PLAYLIST_KEYS, (p) => p.name).map((p) => ({
      key: p.id,
      label: p.name,
      sortText: sortKeyText(PLAYLIST_SORT, choice, PLAYLIST_KEYS, p),
      favId: p.id,
      favorite: p.favorite,
      subtitle: p.count !== undefined ? `${p.count} ${p.count === 1 ? 'song' : 'songs'}` : undefined,
      thumb: p.imageItemId ? imageUrl(session, p.imageItemId, 160) : null,
      open: () => playlistPage(p),
      play: playlistPlayable(p.id),
    }));
  },
};

/** How many rows one removal takes away: Jellyfin 12 gives every copy of a song the same entry id (10.11 didn't). */
const copiesOf = (tracks: Track[], track: Track) => tracks.filter((t) => (t.entryId ?? t.id) === (track.entryId ?? track.id)).length;

const playlistPage = (p: Playlist): Page => ({
  kind: 'menu', id: `playlist-${p.id}`, title: p.name, empty: 'This playlist is empty', letters: true,
  sort: PLAYLIST_TRACK_SORT,
  load: async () => { const { api, session } = authed(); return getPlaylistTracks(api, session.userId, p.id); },
  items: (tracks: Track[], ctx) => trackItems(tracks, ctx, PLAYLIST_TRACK_SORT, 'Play Playlist')
    .map((row) => (row.track?.entryId ? { ...row, entry: { playlistId: p.id, entryId: row.track.entryId, trackId: row.track.id, name: row.label, copies: copiesOf(tracks, row.track) } } : row)),
});

const albumPage = (albumId: string, title: string): Page => ({
  kind: 'menu', id: `album-${albumId}`, title, empty: 'No songs', letters: true,
  sort: ALBUM_TRACK_SORT,
  // Hold the centre button: Sort by / Order, Shuffle, Repeat, and Download as the very last row.
  quick: ({ album, tracks }: { album: Album; tracks: Track[] }) => [{
    key: 'download',
    label: 'Download',
    value: () => {
      const rows = rowsOf(downloadStore.get().rows);
      const have = tracks.filter((t) => rows[t.id]).length;
      const done = tracks.filter((t) => rows[t.id]?.status === 'done').length;
      if (!have) return 'Off';
      return done === tracks.length ? 'On' : `${done}/${tracks.length}`;
    },
    next: () => {
      const rows = rowsOf(downloadStore.get().rows);
      if (tracks.some((t) => !rows[t.id])) {
        void downloadTracks(album, tracks);
      } else {
        // Already downloaded (or downloading): pressing again removes it, after a confirmation.
        closeQuickMenu();
        push(confirmPage(album.id, 'Remove?', 'Remove Download', () => Promise.all(tracks.map((t) => removeDownload(t.id))).then(() => {})));
      }
    },
  }],
  load: async () => {
    const { api, session } = authed();
    const [album, tracks] = await Promise.all([getAlbum(api, session.userId, albumId), getAlbumTracks(api, session.userId, albumId)]);
    return { album, tracks };
  },
  items: ({ album, tracks }: { album: Album; tracks: Track[] }, ctx) => {
    const rows = rowsOf(ctx.rows);
    // Display and Play follow the chosen order. Downloading is a quick action (hold the centre button), not a row.
    const choice = choiceOf(ctx, ALBUM_TRACK_SORT);
    const list = sortBy(tracks, choice, TRACK_KEYS, (t) => t.name);
    return [
      // On Play Album / Play Shuffled, Favorite applies to the album itself.
      ...withResume(playRows(list, { playLabel: 'Play Album', fav: { id: album.id, favorite: album.favorite } }), album.id, list),
      ...list.map((t, i) => ({
        key: t.id,
        label: t.name,
        sortText: sortKeyText(ALBUM_TRACK_SORT, choice, TRACK_KEYS, t),
        favId: t.id,
        ignoreId: t.id, ignored: t.ignored,
        favorite: t.favorite,
        track: t,
        detail: downloadDetail(rows[t.id]) ?? (rows[t.id]?.status === 'done' ? '✓' : formatTime(t.duration)),
        playing: ctx.currentTrackId === t.id,
        action: () => playAndShow(list, i),
      })),
    ];
  },
});

/** A random starting point for shuffled play (the rest of the queue is shuffled by the player). */
const randomIndex = (list: unknown[]) => Math.floor(Math.random() * list.length);

// ---------- offline downloads ----------

type Cached = { albums: (Album & { imageFile: string | null })[]; tracks: Record<string, Track> };

async function loadCached(): Promise<Cached> {
  const [albums, tracks] = await Promise.all([getCachedAlbums(), getCachedTracks()]);
  return { albums, tracks: Object.fromEntries(tracks.map((t) => [t.id, t])) };
}

const sortTracks = (a: Track, b: Track) =>
  (a.discNumber ?? 0) - (b.discNumber ?? 0) || (a.indexNumber ?? 0) - (b.indexNumber ?? 0);

const offlineAlbumPage = (albumId: string, title: string): Page => ({
  kind: 'menu', id: `offline-${albumId}`, title, empty: 'No songs',
  // Hold the centre button: Download, which removes the album's download (after a confirmation).
  quick: () => [{
    key: 'download', label: 'Download', value: () => 'On',
    next: () => {
      const ids = Object.values(rowsOf(downloadStore.get().rows)).filter((r) => r.album_id === albumId).map((r) => r.item_id);
      closeQuickMenu();
      push(confirmPage(albumId, 'Remove?', 'Remove Download', () => Promise.all(ids.map(removeDownload)).then(() => {}), 2));
    },
  }],
  load: loadCached,
  items: (c: Cached, ctx) => {
    const rows = rowsOf(ctx.rows);
    const tracks = Object.values(rows)
      .filter((r) => r.album_id === albumId && r.status === 'done')
      .map((r) => c.tracks[r.item_id])
      .filter(Boolean)
      .sort(sortTracks);
    if (!tracks.length) return [];
    return [
      ...withResume(playRows(tracks, { playLabel: 'Play Album' }), albumId, tracks),
      ...tracks.map((t, i) => ({
        key: t.id, label: t.name, detail: formatTime(t.duration), track: t, favId: t.id, ignoreId: t.id, ignored: t.ignored, favorite: t.favorite,
        playing: ctx.currentTrackId === t.id, action: () => playAndShow(tracks, i),
      })),
    ];
  },
});

/**
 * Everything the offline pages browse: the downloaded songs and albums plus what was kept for browsing (genres,
 * favourites, playlists; see sync/offlineData.ts). Only downloaded music is listed.
 */
interface Offline {
  albums: (Album & { imageFile: string | null })[];
  tracks: Track[];
  favoriteArtists: Set<string>;
  playlists: CachedPlaylist[];
}

async function loadOffline(): Promise<Offline> {
  const [albums, tracks, favoriteArtists, playlists] = await Promise.all([
    getCachedAlbums(), downloadedTracks(), getKv<string[]>('favoriteArtists'), getCachedPlaylists(),
  ]);
  return { albums, tracks, favoriteArtists: new Set(favoriteArtists ?? []), playlists };
}

/** The albums that have at least one downloaded song. */
const albumsWithSongs = (o: Offline) => {
  const have = new Set(o.tracks.map((t) => t.albumId));
  return o.albums.filter((a) => have.has(a.id));
};

/** An album's genres; when the album has none of its own, those of its downloaded songs. */
function genresOfAlbum(o: Offline, album: Album): string[] {
  if (album.genres?.length) return album.genres;
  return [...new Set(o.tracks.filter((t) => t.albumId === album.id).flatMap((t) => t.genres ?? []))];
}

interface OfflineAlbumFilter { artist?: string; genre?: string; favorite?: boolean }

/** Offline Albums: all downloaded albums, or one artist's, one genre's, or the favourites. */
const offlineAlbumsPage = (filter: OfflineAlbumFilter = {}, title = 'Albums'): Page => ({
  kind: 'menu', id: `offline-albums-${filter.artist ?? ''}-${filter.genre ?? ''}-${filter.favorite ? 'fav' : ''}`, title,
  empty: filter.favorite ? 'No favorite albums' : 'No downloaded albums',
  letters: true, counter: true, sort: ALBUM_SORT, rich: true,
  load: loadOffline,
  items: (o: Offline, ctx) => {
    const albums = albumsWithSongs(o).filter((a) =>
      (filter.artist === undefined || a.artist === filter.artist)
      && (filter.genre === undefined || genresOfAlbum(o, a).includes(filter.genre))
      && (!filter.favorite || a.favorite));
    const choice = choiceOf(ctx, ALBUM_SORT);
    const rows: MenuItem[] = sortBy(albums, choice, ALBUM_KEYS, (a) => a.name).map((a) => ({
      key: a.id,
      label: a.name,
      sortText: sortKeyText(ALBUM_SORT, choice, ALBUM_KEYS, a),
      albumId: a.id, favId: a.id, ignoreId: a.id, ignored: a.ignored, favorite: a.favorite,
      subtitle: filter.artist && a.year ? String(a.year) : a.artist,
      thumb: a.imageFile ? imageFileUri(a.imageFile) : null,
      open: () => offlineAlbumPage(a.id, a.name),
    }));
    if (!rows.length || (filter.artist === undefined && filter.genre === undefined)) return rows;
    const shown = new Set(albums.map((a) => a.id));
    const songs = o.tracks.filter((t) => t.albumId && shown.has(t.albumId));
    return [shuffleAllRow(`shuffle:${filter.artist ?? filter.genre}`, async () => {
      const wanted = await withoutIgnored(songs);
      const list = wanted.length ? wanted : songs;
      await playAndShow(list, randomIndex(list), true);
    }), ...rows];
  },
});

const offlineRecentlyAddedPage: Page = {
  kind: 'menu', id: 'offline-recently-added', title: 'Recently Added', empty: 'No downloaded albums', rich: true, counter: true,
  load: loadOffline,
  items: (o: Offline) => recentlyAdded(albumsWithSongs(o), 50).map((a) => ({
    key: a.id, label: a.name, subtitle: a.artist, albumId: a.id, favId: a.id, ignoreId: a.id, ignored: a.ignored, favorite: a.favorite,
    thumb: a.imageFile ? imageFileUri(a.imageFile) : null, open: () => offlineAlbumPage(a.id, a.name),
  })),
};

/** Counted from what this phone has finished playing: the server's own counts aren't here. */
const offlineMostPlayedPage: Page = {
  kind: 'menu', id: 'offline-most-played', title: 'Most Played', empty: 'Nothing played yet', counter: true,
  load: async () => {
    const counts = new Map<string, number>();
    for (const p of await getYearPlays()) counts.set(p.id, (counts.get(p.id) ?? 0) + 1);
    return (await downloadedTracks()).filter((t) => counts.has(t.id)).sort((a, b) => counts.get(b.id)! - counts.get(a.id)!).slice(0, 50);
  },
  items: (tracks: Track[], ctx) => {
    const thumb = songThumbs(false);
    return !tracks.length ? [] : [
    ...playRows(tracks, { playLabel: 'Play All' }),
    ...tracks.map((t, i) => ({
      thumb: thumb(t),
      key: t.id, label: t.name, favId: t.id, ignoreId: t.id, ignored: t.ignored, favorite: t.favorite, track: t,
      playing: ctx.currentTrackId === t.id, action: () => playAndShow(tracks, i),
    })),
    ];
  },
};

/** Offline Artists: the artists of the downloaded albums (or only the favourite ones). */
const offlineArtistsPage = (favorite = false): Page => ({
  kind: 'menu', id: `offline-artists${favorite ? '-fav' : ''}`, title: 'Artists',
  empty: favorite ? 'No favorite artists' : 'No downloaded artists',
  letters: true, counter: true, sort: ARTIST_SORT,
  load: loadOffline,
  items: (o: Offline, ctx) => {
    const byName = new Map<string, Artist>();
    for (const a of albumsWithSongs(o)) {
      if (!a.artist || (favorite && !o.favoriteArtists.has(a.artist))) continue;
      const known = byName.get(a.artist);
      byName.set(a.artist, {
        id: a.artist, name: a.artist, favorite: o.favoriteArtists.has(a.artist),
        added: Math.max(known?.added ?? 0, a.added ?? 0) || undefined,
      });
    }
    const choice = choiceOf(ctx, ARTIST_SORT);
    // Offline there are no artist photos: the cover of one of their albums stands in.
    const covers = new Map(o.albums.filter((a) => a.imageFile).map((a) => [a.artist, imageFileUri(a.imageFile!)]));
    return sortBy([...byName.values()], choice, ARTIST_KEYS, (a) => a.name).map((a) => ({
      thumb: covers.get(a.name) ?? null,
      key: a.id, label: a.name, sortText: sortKeyText(ARTIST_SORT, choice, ARTIST_KEYS, a),
      open: () => offlineAlbumsPage({ artist: a.name }, a.name),
    }));
  },
});

/** Offline Songs: everything that is downloaded (or only the favourites). */
const offlineSongsPage = (favorite = false): Page => ({
  kind: 'menu', id: `offline-songs${favorite ? '-fav' : ''}`, title: 'Songs',
  empty: favorite ? 'No favorite songs' : 'No downloaded songs',
  letters: true, counter: true, sort: SONG_SORT,
  load: loadOffline,
  items: (o: Offline, ctx) => trackItems(favorite ? o.tracks.filter((t) => t.favorite) : o.tracks, ctx, SONG_SORT, 'Play All'),
});

/** Offline Genres: the genres of the downloaded albums. */
const offlineGenresPage: Page = {
  kind: 'menu', id: 'offline-genres', title: 'Genres', empty: 'No genres yet', letters: true, sort: GENRE_SORT,
  load: loadOffline,
  items: (o: Offline, ctx) => {
    const names = new Set(albumsWithSongs(o).flatMap((a) => genresOfAlbum(o, a)));
    const genres: Genre[] = [...names].map((name) => ({ id: name, name }));
    const choice = choiceOf(ctx, GENRE_SORT);
    return sortBy(genres, choice, GENRE_KEYS, (g) => g.name).map((g) => ({
      key: g.id, label: g.name, sortText: sortKeyText(GENRE_SORT, choice, GENRE_KEYS, g),
      open: () => offlineAlbumsPage({ genre: g.name }, g.name),
    }));
  },
};

/** Offline Favorites: the downloaded favourites (as last synced from the server). */
const offlineFavoritesMenu: Page = {
  kind: 'menu', id: 'offline-favorites', title: 'Favorites',
  items: () => [
    { key: 'songs', label: 'Songs', open: () => offlineSongsPage(true) },
    { key: 'albums', label: 'Albums', open: () => offlineAlbumsPage({ favorite: true }, 'Albums') },
    { key: 'artists', label: 'Artists', open: () => offlineArtistsPage(true) },
  ],
};

/** The downloaded songs of a playlist, in the playlist's order. */
function playlistTracks(o: Offline, p: CachedPlaylist): Track[] {
  const byId = new Map(o.tracks.map((t) => [t.id, t]));
  return p.trackIds.map((id) => byId.get(id)).filter((t): t is Track => !!t);
}

/** Offline Playlists: the playlists that have downloaded songs, showing only those songs. */
const offlinePlaylistsPage: Page = {
  kind: 'menu', id: 'offline-playlists', title: 'Playlists', empty: 'No playlists with downloaded songs',
  letters: true, counter: true, sort: PLAYLIST_SORT, rich: true,
  load: loadOffline,
  items: (o: Offline, ctx) => {
    const covers = new Map(o.albums.map((a) => [a.id, a.imageFile]));
    const entries = o.playlists
      .map((p) => ({ p, tracks: playlistTracks(o, p) }))
      .filter((e) => e.tracks.length);
    const choice = choiceOf(ctx, PLAYLIST_SORT);
    const list: Playlist[] = entries.map((e) => ({ id: e.p.id, name: e.p.name, count: e.tracks.length, added: e.p.added, favorite: e.p.favorite }));
    return sortBy(list, choice, PLAYLIST_KEYS, (p) => p.name).map((p) => {
      const entry = entries.find((e) => e.p.id === p.id)!;
      const cover = entry.p.imageFile ?? entry.tracks.map((t) => (t.albumId ? covers.get(t.albumId) : null)).find((f) => !!f);
      return {
        key: p.id,
        label: p.name,
        sortText: sortKeyText(PLAYLIST_SORT, choice, PLAYLIST_KEYS, p),
        subtitle: `${entry.tracks.length} ${entry.tracks.length === 1 ? 'song' : 'songs'} downloaded`,
        thumb: cover ? imageFileUri(cover) : null,
        open: () => offlinePlaylistPage(p.id, p.name),
        play: playlistPlayable(p.id),
      };
    });
  },
};

const offlinePlaylistPage = (playlistId: string, title: string): Page => ({
  kind: 'menu', id: `offline-playlist-${playlistId}`, title, empty: 'No downloaded songs', letters: true, sort: PLAYLIST_TRACK_SORT,
  load: loadOffline,
  items: (o: Offline, ctx) => {
    const p = o.playlists.find((x) => x.id === playlistId);
    const tracks = p ? playlistTracks(o, p) : [];
    return p ? trackItems(tracks, ctx, PLAYLIST_TRACK_SORT, 'Play Playlist')
      // Offline there is no entry id; the song's own id finds it when the change is sent.
      .map((row) => (row.track ? { ...row, entry: { playlistId, entryId: row.track.id, trackId: row.track.id, name: row.label, copies: copiesOf(tracks, row.track) } } : row)) : [];
  },
});

/** Search without the server: the downloaded artists, albums, songs and playlists. */
const offlineSearchResults = (term: string): Extract<Page, { kind: 'menu' }> => ({
  kind: 'menu', id: `search-${term}`, title: 'Search', empty: 'No results', rich: true,
  load: loadOffline,
  items: (o: Offline) => {
    const typed = plain(term.trim());
    if (!typed) return [];
    const allAlbums = albumsWithSongs(o);
    const withSongs = o.playlists.filter((p) => playlistTracks(o, p).length);
    // Names containing what was typed; when there are none, close spellings.
    const find = <T,>(list: T[], name: (item: T) => string) => {
      const exact = list.filter((i) => plain(name(i)).includes(typed));
      return exact.length ? exact : fuzzyFind(list, name, term, 20);
    };
    const albums = searchAlbums(allAlbums, o.tracks, typed, plain, () => fuzzyFind(allAlbums, (a) => a.name, term, 20));
    const tracks = find(o.tracks, (t) => t.name);
    const artistNames = find([...new Set(allAlbums.map((a) => a.artist).filter(Boolean))], (n) => n);
    const playlists = find(withSongs, (p) => p.name);
    const artists: Artist[] = artistNames.map((name) => ({ id: name, name }));
    // Offline covers are the downloaded albums' files; an artist shows the first of theirs.
    const covers = new Map(o.albums.map((a) => [a.id, a.imageFile]));
    const art = (file?: string | null) => (file ? imageFileUri(file) : null);
    const artistRows: MenuItem[] = artists.map((a) => ({
      key: `artist-${a.id}`, label: a.name, subtitle: 'Artist', kind: ARTIST_KIND,
      thumb: art(o.albums.find((x) => x.artist === a.name && x.imageFile)?.imageFile), open: () => offlineAlbumsPage({ artist: a.name }, a.name),
    }));
    const albumRows: MenuItem[] = albums.map((a) => ({
      key: `album-${a.id}`, label: a.name, subtitle: a.artist || 'Album', kind: ALBUM_KIND, thumb: art(a.imageFile), albumId: a.id, favId: a.id, ignoreId: a.id, favorite: a.favorite, open: () => offlineAlbumPage(a.id, a.name),
    }));
    const songRows: MenuItem[] = tracks.map((t, i) => ({
      key: `song-${t.id}`, label: t.name, subtitle: t.artist || 'Song', kind: SONG_KIND, thumb: art(t.albumId ? covers.get(t.albumId) : null), track: t, favId: t.id, ignoreId: t.id, favorite: t.favorite, action: () => playAndShow(tracks, i),
    }));
    const playlistRows: MenuItem[] = playlists.map((p) => ({
      favId: p.id, favorite: p.favorite, play: playlistPlayable(p.id),
      key: `playlist-${p.id}`, label: p.name, subtitle: 'Playlist', kind: PLAYLIST_KIND,
      thumb: art(p.imageFile ?? playlistTracks(o, p).map((t) => (t.albumId ? covers.get(t.albumId) : null)).find((f) => !!f)),
      open: () => offlinePlaylistPage(p.id, p.name),
    }));
    return searchOrder(term, artists, artistRows, albums, albumRows, songRows, playlistRows);
  },
});

// ---------- settings ----------

const settingsMenu: Page = {
  kind: 'menu', id: 'settings', title: 'Settings',
  // The skin's own settings, then the app's: those are a screen of their own, the same for every skin.
  items: () => [
    ...skinHooks().settingsRows(),
    { key: 'app-settings', label: 'Jellypod Settings', chevron: true, action: () => router.push('/settings') },
  ],
};

