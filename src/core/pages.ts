import Constants from 'expo-constants';
import {
  getAlbum, getAlbums, getAlbumTracks, getArtists, getGenres, getLibraries, getPlaylists, getPlaylistTracks, getRandomAlbum,
  getSongs, searchLibrary, type SearchResults,
} from '../api/library';
import type { Album, Artist, Genre, Library, Playlist, Track } from '../api/types';
import { getCurrent, sessionActions } from '../auth/SessionContext';
import {
  getCachedAlbums, getCachedPlaylists, getCachedTracks, getHistory, getKv, type CachedPlaylist, type DownloadRow,
} from '../db/database';
import {
  downloadBlock, downloadStore, downloadTracks, imageFileUri, localTrackUri, pauseDownload, removeAllDownloads, removeDownload, resumeDownload,
} from '../downloads/manager';
import { imageUrl } from '../api/urls';
import { downloadAllStore, loadAlbumGroups, startDownloadAll, stopDownloadAll, type AlbumGroup } from '../downloads/downloadAll';
import { lastSyncStore, syncOfflineData } from '../sync/offlineData';
import { networkStore } from '../sync/sync';
import { formatBytes, formatTime } from '../lib/store';
import { appIconNames, nativeGaplessAvailable, setAppIcon } from '../player/nativeGapless';
import { playerStore, playQueue, playQueueIndex, setRepeat, setShuffle } from '../player/player';
import { busyStore, clearPageData, click, closeQuickMenu, pop, push, withBusy, type MenuContext, type MenuItem, type Page } from './nav';
import { settingsStore, updateSettings } from './settings';
import { presets } from '../skins/ipod/colors';
import { filterKey, filterTitle, type QuizFilter } from './quizFilter';
import {
  ALBUM_SORT, ALBUM_TRACK_SORT, ARTIST_SORT, GENRE_SORT, PLAYLIST_SORT, PLAYLIST_TRACK_SORT, RECENT_SORT, SONG_SORT,
  sortBy, sortKeyText, sortableName, type SortChoice, type SortConfig,
} from './sorting';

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
const TRACK_KEYS: Keys<Track> = {
  title: (t) => t.name, artist: (t) => t.artist, album: (t) => t.albumName ?? '', length: (t) => t.duration,
  added: (t) => -(t.added ?? 0),
};

export const nowPlayingPage: Page = { kind: 'nowPlaying', id: 'now-playing', title: 'Now Playing' };

/** Plays from index and opens Now Playing. shuffled: started shuffled (Play Shuffled, Random Shuffled), so shuffle turns on. */
export async function playAndShow(tracks: Track[], index: number, shuffled = false) {
  await playQueue(tracks, index, shuffled);
  push(nowPlayingPage);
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

/** Starts a random album from the first track. Offline it picks from the downloaded albums. */
async function playRandomAlbum() {
  if (networkStore.get().online) {
    const { api, session } = authed();
    const album = await getRandomAlbum(api, session.userId);
    if (!album) throw new Error('No albums');
    const tracks = await getAlbumTracks(api, session.userId, album.id);
    if (!tracks.length) throw new Error('Empty album');
    await playAndShow(tracks, 0);
    return;
  }
  const tracks = await downloadedTracks();
  const albumIds = [...new Set(tracks.map((t) => t.albumId).filter((id): id is string => !!id))];
  if (!albumIds.length) throw new Error('Nothing downloaded');
  const albumId = albumIds[Math.floor(Math.random() * albumIds.length)];
  await playAndShow(tracks.filter((t) => t.albumId === albumId).sort(sortTracks), 0);
}

/** Starts a random song and shuffles through the rest of the library. */
async function playRandomShuffled() {
  if (networkStore.get().online) {
    const { api, session } = authed();
    // The server picks a random selection in random order, so the first song is random and the rest follow.
    const songs = await getSongs(api, session.userId, { random: true });
    if (!songs.length) throw new Error('No songs');
    await playAndShow(songs, 0, true);
    return;
  }
  const tracks = await downloadedTracks();
  if (!tracks.length) throw new Error('Nothing downloaded');
  await playAndShow(tracks, randomIndex(tracks), true);
}

export const mainMenu: Page = {
  kind: 'menu', id: 'main', title: 'Jellypod',
  // The last played album's cover floats across the right half of the screen.
  art: true,
  items: (_d, ctx) => {
    // Offline there is only something to play when songs are downloaded.
    const nothingToPlay = !ctx.online && !Object.values(rowsOf(ctx.rows)).some((r) => r.status === 'done');
    return [
      // Dimmed while nothing is playing, but still opens (it says "Nothing playing").
      { key: 'np', label: 'Now Playing', open: () => nowPlayingPage, dim: !ctx.currentTrackId },
      { key: 'music', label: 'Music', open: () => musicMenu },
      { key: 'playlists', label: 'Playlists', open: () => (ctx.online ? playlistsPage : offlinePlaylistsPage) },
      {
        key: 'random-album', label: busyLabel('random-album') ?? 'Random Album', chevron: false, dim: nothingToPlay,
        action: () => withBusy('random-album', playRandomAlbum),
      },
      {
        key: 'random-shuffled', label: busyLabel('random-shuffled') ?? 'Random Shuffled', chevron: false, dim: nothingToPlay,
        action: () => withBusy('random-shuffled', playRandomShuffled),
      },
      // Works offline too, with downloaded songs.
      { key: 'quiz', label: 'Music Quiz', open: () => quizMenu },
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
    const coverFlow: MenuItem = { key: 'coverflow', label: 'Cover Flow', open: coverFlowPage };
    // Search is always the last row and needs the server.
    const search: MenuItem = { key: 'search', label: 'Search', open: () => searchPage };
    // What you played lately: kept on the phone, so it is there offline too.
    const recent: MenuItem = { key: 'recent', label: 'Recently Played', open: () => recentlyPlayedPage };
    // Offline: browse what is downloaded (Playlists are on the main menu).
    if (!ctx.online) {
      return [
        coverFlow,
        { key: 'albums', label: 'Albums', open: () => offlineAlbumsPage() },
        { key: 'artists', label: 'Artists', open: () => offlineArtistsPage() },
        { key: 'songs', label: 'Songs', open: () => offlineSongsPage() },
        { key: 'genres', label: 'Genres', open: () => offlineGenresPage },
        { key: 'favorites', label: 'Favorites', open: () => offlineFavoritesMenu },
        recent,
        search,
      ];
    }
    if (!libs.length) return [coverFlow, { key: 'none', label: 'No music libraries found', chevron: false, dim: true }, recent, search];
    // With a single music library its sections are listed here directly.
    if (libs.length === 1) return [coverFlow, ...libraryItems(libs[0]), recent, search];
    return [coverFlow, ...libs.map((l) => ({ key: l.id, label: l.name, open: () => libraryMenu(l) })), recent, search];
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
  kind: 'menu', id: UP_NEXT_ID, title: 'Up Next', empty: 'Nothing queued', counter: true,
  items: () => {
    const { queue, index } = playerStore.get();
    return queue.map((t, i) => ({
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
  items: (tracks: Track[], ctx) =>
    trackItems(tracks, ctx, RECENT_SORT, 'Play All').map((item) =>
      !ctx.online && item.favId && !localTrackUri(item.favId) ? { ...item, dim: true } : item,
    ),
};

/** A quiz game on one theme. */
const quizPage = (filter: QuizFilter): Page => ({ kind: 'quiz', id: `quiz-${filterKey(filter)}`, title: filterTitle(filter), filter });

/** Offline, the quiz themes are picked from what is downloaded. */
const offlineQuizPage = (kind: 'artist' | 'genre' | 'playlist', title: string): Page => ({
  kind: 'menu', id: `quiz-offline-${kind}`, title, empty: 'Nothing downloaded', letters: true,
  load: loadOffline,
  items: (o: Offline) => {
    const choices: { id: string; name: string }[] = kind === 'playlist'
      ? o.playlists.filter((p) => playlistTracks(o, p).length)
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
    return [
      all,
      { key: 'favorites', label: 'Favorites', open: () => quizPage({ kind: 'favorites' }) },
      { key: 'artist', label: 'By Artist', open: () => (ctx.online ? quizArtistsPage : offlineQuizPage('artist', 'Artist')) },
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
const searchPage: Page = {
  kind: 'search', id: 'search', title: 'Search',
  results: (term) => !networkStore.get().online ? offlineSearchResults(term) : ({
    kind: 'menu', id: `search-${term}`, title: 'Search', empty: 'No results',
    load: async () => { const { api, session } = authed(); return searchLibrary(api, session.userId, term); },
    items: (r: SearchResults) => {
      const artists: MenuItem[] = r.artists.map((a) => ({
        key: `artist-${a.id}`, label: a.name, detail: 'Artist', favId: a.id, favorite: a.favorite,
        open: () => albumsPage({ artistId: a.id }, a.name),
      }));
      const albums: MenuItem[] = r.albums.map((a) => ({
        key: `album-${a.id}`, label: a.name, detail: 'Album', favId: a.id, favorite: a.favorite,
        open: () => albumPage(a.id, a.name),
      }));
      // Songs play from the one you pick, onwards through the other matches.
      const songs: MenuItem[] = r.tracks.map((t, i) => ({
        key: `song-${t.id}`, label: t.name, detail: 'Song', favId: t.id, favorite: t.favorite, track: t,
        action: () => playAndShow(r.tracks, i),
      }));
      // Albums, then songs, then artists; unless an artist's name is what was typed.
      return artistTyped(term, r.artists) ? [...artists, ...albums, ...songs] : [...albums, ...songs, ...artists];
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
    return sortBy(artists, choice, ARTIST_KEYS, (a) => a.name).map((a) => ({
      key: a.id, label: a.name, sortText: sortKeyText(ARTIST_SORT, choice, ARTIST_KEYS, a), favId: a.id, favorite: a.favorite,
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
    return sortBy(albums, choice, ALBUM_KEYS, (a) => a.name).map((a) => ({
      key: a.id,
      label: a.name,
      sortText: sortKeyText(ALBUM_SORT, choice, ALBUM_KEYS, a),
      favId: a.id,
      favorite: a.favorite,
      // On an artist's own page the artist is the same on every row, so show the year instead.
      subtitle: q.artistId && a.year ? String(a.year) : a.artist,
      thumb: a.imageItemId ? imageUrl(session, a.imageItemId, 160) : null,
      open: () => albumPage(a.id, a.name),
    }));
  },
});

/**
 * "Play Album" / "Play Playlist" / "Play All" and "Play Shuffled": set apart from the tracks below them
 * (tinted, with icons). `playLabel` says what is being played.
 */
function playRows(tracks: Track[], opts: { playLabel: string; fav?: { id: string; favorite?: boolean } }): MenuItem[] {
  const fav = opts.fav ? { favId: opts.fav.id, favorite: opts.fav.favorite } : {};
  return [
    { key: 'play', label: opts.playLabel, icon: 'play', header: true, chevron: false, action: () => playAndShow(tracks, 0), ...fav },
    {
      key: 'play-shuffled', label: 'Play Shuffled', icon: 'shuffle', header: true, groupEnd: true, chevron: false,
      action: () => playAndShow(tracks, randomIndex(tracks), true), ...fav,
    },
  ];
}

/** Rows for a plain list of songs (Songs, Favorites, a playlist): Play and Play Shuffled first, then each song. */
function trackItems(tracks: Track[], ctx: MenuContext, config: SortConfig, playLabel: string): MenuItem[] {
  if (!tracks.length) return [];
  const rows = rowsOf(ctx.rows);
  const choice = choiceOf(ctx, config);
  // Play follows the sorted order: what you see is what plays.
  const list = sortBy(tracks, choice, TRACK_KEYS, (t) => t.name);
  return [
    ...playRows(list, { playLabel }),
    ...list.map((t, i) => ({
      // Playlists can contain the same song twice, so the position is part of the key.
      key: `${t.id}:${i}`,
      label: t.name,
      sortText: sortKeyText(config, choice, TRACK_KEYS, t),
      favId: t.id,
      favorite: t.favorite,
      track: t,
      detail: rows[t.id]?.status === 'done' ? '✓' : undefined,
      playing: ctx.currentTrackId === t.id,
      action: () => playAndShow(list, i),
    })),
  ];
}

const songsPage = (libId: string, favorite = false): Page => ({
  kind: 'menu', id: `songs-${libId}${favorite ? '-fav' : ''}`, title: 'Songs',
  empty: favorite ? 'No favorite songs' : 'No songs',
  letters: true, counter: true,
  sort: SONG_SORT,
  load: async () => { const { api, session } = authed(); return getSongs(api, session.userId, { parentId: libId, favorite }); },
  items: (tracks: Track[], ctx) => trackItems(tracks, ctx, SONG_SORT, 'Play All'),
});

const genresPage = (libId: string): Page => ({
  kind: 'menu', id: `genres-${libId}`, title: 'Genres', empty: 'No genres', letters: true,
  sort: GENRE_SORT,
  load: async () => { const { api, session } = authed(); return getGenres(api, session.userId, libId); },
  items: (genres: Genre[], ctx) => {
    const choice = choiceOf(ctx, GENRE_SORT);
    return sortBy(genres, choice, GENRE_KEYS, (g) => g.name).map((g) => ({
      key: g.id, label: g.name, sortText: sortKeyText(GENRE_SORT, choice, GENRE_KEYS, g),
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
    }));
  },
};

const playlistPage = (p: Playlist): Page => ({
  kind: 'menu', id: `playlist-${p.id}`, title: p.name, empty: 'This playlist is empty', letters: true,
  sort: PLAYLIST_TRACK_SORT,
  load: async () => { const { api, session } = authed(); return getPlaylistTracks(api, session.userId, p.id); },
  items: (tracks: Track[], ctx) => trackItems(tracks, ctx, PLAYLIST_TRACK_SORT, 'Play Playlist'),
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
      ...playRows(list, { playLabel: 'Play Album', fav: { id: album.id, favorite: album.favorite } }),
      ...list.map((t, i) => ({
        key: t.id,
        label: t.name,
        sortText: sortKeyText(ALBUM_TRACK_SORT, choice, TRACK_KEYS, t),
        favId: t.id,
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

const downloadsMenu: Page = {
  kind: 'menu', id: 'downloads', title: 'Downloads', empty: 'No downloads yet',
  load: loadCached,
  items: (c: Cached, ctx) => {
    const rows = rowsOf(ctx.rows);
    const done = Object.values(rows).filter((r) => r.status === 'done');
    // Shown only while something is still downloading (it used to be on the main menu).
    const pending = Object.values(rows).length - done.length;
    // Download All: opens the list of letters (see downloads/downloadAll.ts); shows the running job's progress.
    const job = downloadAllStore.get();
    const downloadAll: MenuItem = {
      key: 'download-all', label: 'Download All', icon: 'cloud-download-outline', header: true, dim: !ctx.online,
      detail: job.running ? (job.albumsTotal ? `${job.letter} · ${job.albumsDone}/${job.albumsTotal}` : 'Preparing…') : undefined,
      open: ctx.online ? () => downloadAllPage : undefined,
    };
    // The tinted group at the top; its last row gets the heavier divider (Shuffle Songs is last when there are downloads).
    const head: MenuItem[] = [
      ...(pending
        ? [{ key: 'queue', label: 'Download Queue', detail: blockLabel() ?? String(pending), icon: 'list-outline', header: true, open: () => queuePage } as MenuItem]
        : []),
      downloadAll,
      // Downloads wait while on mobile data and carry on by themselves on Wi-Fi.
      {
        key: 'wifi-only', label: 'Wi-Fi Only', icon: 'wifi-outline', header: true, chevron: false,
        detail: settingsStore.get().wifiOnlyDownloads ? 'On' : 'Off',
        action: () => updateSettings({ wifiOnlyDownloads: !settingsStore.get().wifiOnlyDownloads }),
        adjust: () => updateSettings({ wifiOnlyDownloads: !settingsStore.get().wifiOnlyDownloads }),
      },
    ];
    if (!done.length) return head.map((item, i) => (i === head.length - 1 ? { ...item, groupEnd: true } : item));
    const allTracks = done.map((r) => c.tracks[r.item_id]).filter(Boolean).sort(sortTracks);
    const size = done.reduce((n, r) => n + r.bytes_written, 0);
    const albums = c.albums
      .filter((a) => done.some((r) => r.album_id === a.id))
      .sort((a, b) => a.artist.localeCompare(b.artist) || a.name.localeCompare(b.name));
    return [
      ...head,
      {
        key: 'shuffle', label: 'Shuffle Songs', icon: 'shuffle', header: true, groupEnd: true, chevron: false,
        action: () => playAndShow(allTracks, randomIndex(allTracks), true),
      },
      ...albums.map((a) => ({ key: a.id, label: a.name, open: () => offlineAlbumPage(a.id, a.name) })),
      {
        key: 'delete-all', label: 'Delete All', detail: formatBytes(size),
        open: () => confirmPage('all', 'Delete All?', 'Delete All Downloads', removeAllDownloads),
      },
    ];
  },
};

const startLetters = (letters: string[]) =>
  void startDownloadAll(letters).catch((e) => console.warn('[download all] failed:', e instanceof Error ? e.message : e));

/**
 * Download All, split into small jobs: "All Music", or one letter at a time (All A, All B, ...). Choosing a
 * letter queues it; choosing more while one is running adds them to the line.
 */
const downloadAllPage: Page = {
  kind: 'menu', id: 'download-all', title: 'Download All', empty: 'No albums found',
  load: loadAlbumGroups,
  items: (groups: AlbumGroup[], ctx) => {
    if (!groups.length) return [];
    const job = downloadAllStore.get();
    const rows = rowsOf(ctx.rows);
    // Albums that already have something downloaded or queued.
    const started = new Set(Object.values(rows).map((r) => r.album_id));
    const totalAlbums = groups.reduce((n, g) => n + g.albums.length, 0);

    const head: MenuItem[] = [];
    if (job.running) {
      head.push({
        key: 'stop', label: 'Stop', icon: 'stop-circle-outline', header: true, chevron: false,
        detail: job.letter ? `${job.letter} · ${job.albumsDone}/${job.albumsTotal}` : 'Preparing…',
        action: stopDownloadAll,
      });
    }
    head.push({
      key: 'everything', label: 'All Music', icon: 'cloud-download-outline', header: true, groupEnd: true,
      detail: `${totalAlbums} albums`,
      open: () => confirmPage('download-everything', 'Download Everything?', 'Download All Music', () => startLetters(groups.map((g) => g.letter))),
    });

    return [
      ...head,
      ...groups.map((g) => ({
        key: g.letter,
        label: `All ${g.letter}`,
        chevron: false,
        // The running letter shows its progress, waiting letters say so, the rest show how many albums are already started.
        detail: job.letter === g.letter
          ? `${job.albumsDone}/${job.albumsTotal}`
          : job.queue.includes(g.letter)
            ? 'Queued'
            : `${g.albums.filter((a) => started.has(a.id)).length}/${g.albums.length}`,
        action: () => startLetters([g.letter]),
      })),
    ];
  },
};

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
      ...playRows(tracks, { playLabel: 'Play Album' }),
      ...tracks.map((t, i) => ({
        key: t.id, label: t.name, detail: formatTime(t.duration), track: t,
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
    return sortBy(albums, choice, ALBUM_KEYS, (a) => a.name).map((a) => ({
      key: a.id,
      label: a.name,
      sortText: sortKeyText(ALBUM_SORT, choice, ALBUM_KEYS, a),
      subtitle: filter.artist && a.year ? String(a.year) : a.artist,
      thumb: a.imageFile ? imageFileUri(a.imageFile) : null,
      open: () => offlineAlbumPage(a.id, a.name),
    }));
  },
});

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
    return sortBy([...byName.values()], choice, ARTIST_KEYS, (a) => a.name).map((a) => ({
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
      const cover = entry.tracks.map((t) => (t.albumId ? covers.get(t.albumId) : null)).find((f) => !!f);
      return {
        key: p.id,
        label: p.name,
        sortText: sortKeyText(PLAYLIST_SORT, choice, PLAYLIST_KEYS, p),
        subtitle: `${entry.tracks.length} ${entry.tracks.length === 1 ? 'song' : 'songs'} downloaded`,
        thumb: cover ? imageFileUri(cover) : null,
        open: () => offlinePlaylistPage(p.id, p.name),
      };
    });
  },
};

const offlinePlaylistPage = (playlistId: string, title: string): Page => ({
  kind: 'menu', id: `offline-playlist-${playlistId}`, title, empty: 'No downloaded songs', letters: true, sort: PLAYLIST_TRACK_SORT,
  load: loadOffline,
  items: (o: Offline, ctx) => {
    const p = o.playlists.find((x) => x.id === playlistId);
    return p ? trackItems(playlistTracks(o, p), ctx, PLAYLIST_TRACK_SORT, 'Play Playlist') : [];
  },
});

/** Search without a connection: the downloaded artists, albums and songs whose names contain what was typed. */
const offlineSearchResults = (term: string): Extract<Page, { kind: 'menu' }> => ({
  kind: 'menu', id: `search-offline-${term}`, title: 'Search', empty: 'No results',
  load: loadOffline,
  items: (o: Offline) => {
    const typed = plain(term.trim());
    if (!typed) return [];
    const matches = (s: string) => plain(s).includes(typed);
    const albums = albumsWithSongs(o).filter((a) => matches(a.name));
    const tracks = o.tracks.filter((t) => matches(t.name));
    const artistNames = [...new Set(albumsWithSongs(o).map((a) => a.artist).filter((n) => n && matches(n)))];
    const artists: Artist[] = artistNames.map((name) => ({ id: name, name }));
    const artistRows: MenuItem[] = artists.map((a) => ({
      key: `artist-${a.id}`, label: a.name, detail: 'Artist', open: () => offlineAlbumsPage({ artist: a.name }, a.name),
    }));
    const albumRows: MenuItem[] = albums.map((a) => ({
      key: `album-${a.id}`, label: a.name, detail: 'Album', open: () => offlineAlbumPage(a.id, a.name),
    }));
    const songRows: MenuItem[] = tracks.map((t, i) => ({
      key: `song-${t.id}`, label: t.name, detail: 'Song', track: t, action: () => playAndShow(tracks, i),
    }));
    return artistTyped(term, artists) ? [...artistRows, ...albumRows, ...songRows] : [...albumRows, ...songRows, ...artistRows];
  },
});

const queuePage: Page = {
  kind: 'menu', id: 'queue', title: 'Queue', empty: 'Queue is empty',
  load: loadCached,
  items: (c: Cached, ctx) => {
    const pending = Object.values(rowsOf(ctx.rows)).filter((r) => r.status !== 'done').sort((a, b) => a.created_at - b.created_at);
    if (!pending.length) return [];
    return [
      ...pending.map((r) => ({
        key: r.item_id,
        label: c.tracks[r.item_id]?.name ?? r.item_id,
        detail: downloadDetail(r),
        chevron: false,
        // Centre button: pause a running download, resume or retry a stopped one.
        action: () => (r.status === 'downloading' || r.status === 'queued' ? pauseDownload(r.item_id) : resumeDownload(r.item_id)),
      })),
      {
        key: 'cancel-all', label: 'Cancel All',
        open: () => confirmPage('queue', 'Cancel?', 'Cancel All', () =>
          Promise.all(pending.map((r) => removeDownload(r.item_id))).then(() => {})),
      },
    ];
  },
};

// ---------- settings ----------

const appIconMenu: Page = {
  kind: 'menu', id: 'app-icon', title: 'App Icon',
  items: () => {
    const chosen = settingsStore.get().appIcon ?? null;
    return [null, ...appIconNames()].map((name) => ({
      key: name ?? 'default', label: name ?? 'Default', detail: chosen === name ? '\u2713' : undefined, chevron: false,
      // iOS shows its own short message when the icon changes.
      action: () => {
        setAppIcon(name).then(() => updateSettings({ appIcon: name }))
          .catch((e) => console.warn('[icon]', e instanceof Error ? e.message : e));
      },
    }));
  },
};

const settingsMenu: Page = {
  kind: 'menu', id: 'settings', title: 'Settings',
  items: () => {
    const s = settingsStore.get();
    const { session } = getCurrent();
    const { shuffle, repeat } = playerStore.get();
    const repeatOrder = ['all', 'one', 'off'] as const;
    const cycleRepeat = (dir: 1 | -1) => setRepeat(repeatOrder[(repeatOrder.indexOf(repeat) + dir + 3) % 3]);
    return [
      { key: 'downloads', label: 'Downloads', open: () => downloadsMenu },
      // Offline Mode: no data at all, only downloaded music. (Wi-Fi Only Downloads is in Downloads.)
      { key: 'offline', label: 'Offline Mode', detail: s.offlineMode ? 'On' : 'Off', chevron: false,
        action: () => updateSettings({ offlineMode: !s.offlineMode }), adjust: () => updateSettings({ offlineMode: !s.offlineMode }) },
      { key: 'shuffle', label: 'Shuffle', detail: shuffle ? 'Songs' : 'Off', chevron: false,
        action: () => setShuffle(!shuffle), adjust: () => setShuffle(!shuffle) },
      // Only shown when the build has alternate icons (assets/icons/).
      ...(appIconNames().length ? [{ key: 'app-icon', label: 'App Icon', detail: s.appIcon ?? 'Default', open: () => appIconMenu }] : []),
      // Downloaded music plays with the native engine when this is on (applies from the next song you start).
      { key: 'gapless', label: 'Gapless Engine', detail: !nativeGaplessAvailable ? 'Unavailable' : s.gaplessEngine ? 'On' : 'Off',
        chevron: false, dim: !nativeGaplessAvailable,
        action: () => { if (nativeGaplessAvailable) updateSettings({ gaplessEngine: !s.gaplessEngine }); },
        adjust: () => { if (nativeGaplessAvailable) updateSettings({ gaplessEngine: !s.gaplessEngine }); } },
      { key: 'repeat', label: 'Repeat', detail: repeat === 'off' ? 'Off' : repeat === 'one' ? 'One' : 'All', chevron: false,
        action: () => cycleRepeat(1), adjust: cycleRepeat },
      // Fetches what offline Genres, Favorites and Playlists need. Only by hand, so it never uses data unasked.
      {
        key: 'sync-offline',
        label: busyStore.get().key === 'sync-offline' ? 'Syncing…' : busyStore.get().key === 'sync-offline:failed' ? 'Sync failed' : 'Sync Offline Data',
        detail: lastSyncStore.get().at ? ago(lastSyncStore.get().at) : 'Never',
        chevron: false, dim: !networkStore.get().online,
        action: () => { if (networkStore.get().online) void withBusy('sync-offline', syncOfflineData); },
      },
      // iPod colour, UI theme and Cover Flow theme.
      { key: 'theme', label: 'Theme', open: () => themeMenu },
      { key: 'clicker', label: 'Clicker', detail: CLICKER_LABEL[s.clicker], chevron: false,
        action: () => cycleClicker(1), adjust: cycleClicker },
      { key: 'about', label: 'About', open: () => aboutPage },
      { key: 'signout', label: 'Sign Out', detail: session?.userName,
        open: () => confirmPage('signout', 'Sign Out?', 'Sign Out', async () => {
          playerStore.set({ queue: [], index: -1 });
          clearPageData();
          await sessionActions.signOut();
        }) },
    ];
  },
};

/** "Just now", "5 min ago", "3 h ago", "2 days ago". */
function ago(at: number): string {
  const minutes = Math.floor((Date.now() - at) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

const CLICKER_ORDER =['vibration', 'both', 'sound', 'off'] as const;
const CLICKER_LABEL = { vibration: 'Vibration', both: 'Vibration & Sound', sound: 'Sound', off: 'Off' } as const;

/** Steps the clicker through Vibration, Vibration & Sound, Sound and Off. */
function cycleClicker(dir: 1 | -1) {
  const index = CLICKER_ORDER.indexOf(settingsStore.get().clicker);
  const clicker = CLICKER_ORDER[(index + dir + CLICKER_ORDER.length) % CLICKER_ORDER.length];
  updateSettings({ clicker });
  // Let the user hear or feel the new setting straight away.
  if (clicker !== 'off') click();
}

/** Left and right wheel buttons step through the iPod colours. */
function cycleColour(dir: 1 | -1) {
  const index = presets.findIndex((p) => p.color === settingsStore.get().bodyColor);
  const next = index < 0 ? (dir > 0 ? 0 : presets.length - 1) : (index + dir + presets.length) % presets.length;
  updateSettings({ bodyColor: presets[next].color });
}

/** Theme: the iPod's colour, the screen's theme (System follows the phone) and Cover Flow's own theme, independent of the screen. */
const themeMenu: Page = {
  kind: 'menu', id: 'theme', title: 'Theme',
  items: () => {
    const s = settingsStore.get();
    return [
      { key: 'ipod-colour', label: 'iPod Colour', detail: presetName(s.bodyColor), open: () => colourMenu, adjust: cycleColour },
      { key: 'ui-theme', label: 'UI Theme', detail: THEME_LABEL[s.uiTheme], chevron: false, action: () => cycleTheme('uiTheme', 1), adjust: (dir: 1 | -1) => cycleTheme('uiTheme', dir) },
      { key: 'coverflow-theme', label: 'Cover Flow', detail: THEME_LABEL[s.coverFlowTheme], chevron: false, action: () => cycleTheme('coverFlowTheme', 1), adjust: (dir: 1 | -1) => cycleTheme('coverFlowTheme', dir) },
    ];
  },
};

const THEME_ORDER = ['system', 'light', 'dark'] as const;
const THEME_LABEL = { system: 'System', light: 'Light', dark: 'Dark' } as const;

/** Steps a theme setting to the next (or previous) of System, Light, Dark. */
function cycleTheme(key: 'uiTheme' | 'coverFlowTheme', dir: 1 | -1) {
  const index = THEME_ORDER.indexOf(settingsStore.get()[key]);
  updateSettings({ [key]: THEME_ORDER[(index + dir + THEME_ORDER.length) % THEME_ORDER.length] });
}

const presetName = (color: string) => presets.find((p) => p.color === color)?.name ?? 'Custom';

/** Body colour: presets (✓ on the current one) and a custom colour picker. */
const colourMenu: Page = {
  kind: 'menu', id: 'colour', title: 'Colour',
  items: () => {
    const current = settingsStore.get().bodyColor;
    const isPreset = presets.some((p) => p.color === current);
    return [
      ...presets.map((p) => ({
        key: p.name, label: p.name, chevron: false,
        detail: p.color === current ? '✓' : undefined,
        action: () => updateSettings({ bodyColor: p.color }),
      })),
      { key: 'custom', label: 'Custom…', detail: isPreset ? undefined : '✓', open: () => colourPickerPage },
    ];
  },
};

export const colourPickerPage: Page = { kind: 'colorPicker', id: 'colour-picker', title: 'Custom Colour' };

const aboutPage: Page = {
  kind: 'menu', id: 'about', title: 'About',
  items: (_d, ctx) => {
    const { session } = getCurrent();
    const done = Object.values(rowsOf(ctx.rows)).filter((r) => r.status === 'done');
    const info: [string, string][] = [
      ['Server', session?.serverUrl.replace(/^https?:\/\//, '') ?? '-'],
      ['User', session?.userName ?? '-'],
      ['Songs', String(done.length)],
      ['Used', formatBytes(done.reduce((n, r) => n + r.bytes_written, 0))],
      ['Network', ctx.online ? 'Online' : 'Offline'],
      ['Version', Constants.expoConfig?.version ?? '1.0.0'],
    ];
    return info.map(([label, detail]) => ({ key: label, label, detail, chevron: false }));
  },
};
