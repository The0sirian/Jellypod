import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Speaker } from '../../core/musicAssistant';
import type { Track } from '../../api/types';
import {
  clearUpNext, moveInQueue, playerStore, removeFromQueue, setRepeat, setShuffle,
  next, setSleep, sleepText } from '../../player/player';
import { stepSleep } from '../../player/sleep';
import { nativeGaplessAvailable } from '../../player/nativeGapless';
import { stepSlowed } from '../../core/tuning';
import { TitleBarBackground } from './drawn';
import { Glass, GlassPane } from './glass';
import { downloadStore } from '../../downloads/manager';
import { ignoredStore, loadIgnored, toggleIgnored } from '../../core/ignored';
import { effectiveFavorite, favoriteStore, toggleFavorite } from '../../core/favorites';
import {
  busyStore, closeQuickMenu, getPageData, openAddToPlaylist, highlightStore, navStore, push, quickMenuStore, registerOverlayInput, setScroll, setSelection,
  type FavTarget, type Page, type PlaylistEntry, type Playable, type QuickSetting,
} from '../../core/nav';
import { addTrackToPlaylist, albumPlayable, goToAlbum, goToArtist, groupPage, instantMix, letterPage, newPlaylist, moveToSpeakerPage, onSpeakerPage, removeEntryPage, playlistChoices, queueSong, UP_NEXT_ID, upNextPage } from '../../core/pages';
import { deviceStore, refreshSpeakers, selectDevice, speakerControls } from '../../core/devices';
import { maStore, speakersConfigured } from '../../core/musicAssistant';
import { lyricsStore } from '../../lyrics/lyrics';
import { networkStore } from '../../sync/sync';
import { settingsStore, updateSettings, updateSort } from '../../core/settings';
import { ALBUM_SORT, currentSort, sortOption, type SortConfig } from '../../core/sorting';
import { screen, useThemedStyles, type Palette } from './theme';

/** The popup's contents depend on the screen it was opened on. */
interface QuickContext {
  /** Identifies the context: the popup starts again from the first row when this changes. */
  id: string;
  title: string;
  settings: QuickSetting[];
  /** The row highlighted when it opens (default the first). */
  start?: number;
}

/** Height of a popup row with a cover. */
const THUMB_ROW = 34;
const REPEAT_LABEL = { off: 'Off', one: 'One', all: 'All' } as const;
/** All is the normal setting, so it comes first when stepping through. */
const REPEAT_ORDER = ['all', 'one', 'off'] as const;

const playbackSettings: QuickSetting[] = [
  {
    key: 'shuffle',
    label: 'Shuffle',
    value: () => (playerStore.get().shuffle ? 'On' : 'Off'),
    next: () => setShuffle(!playerStore.get().shuffle),
    change: () => setShuffle(!playerStore.get().shuffle),
  },
  {
    key: 'repeat',
    label: 'Repeat',
    value: () => REPEAT_LABEL[playerStore.get().repeat],
    next: () => cycleRepeat(1),
    change: cycleRepeat,
  },
];

const cycleSleep = (dir: number) => setSleep(stepSleep(playerStore.get().sleep, dir, Date.now()));
const sleepSetting: QuickSetting = {
  key: 'sleep',
  label: 'Sleep Timer',
  value: () => sleepText(playerStore.get().sleep),
  next: () => cycleSleep(1),
  change: cycleSleep,
};

const changeSlowed = (dir: number) => updateSettings({ slowedPercent: stepSlowed(settingsStore.get().slowedPercent, dir) });
const toggleReverb = () => updateSettings({ slowedReverb: !settingsStore.get().slowedReverb });
/** Slowed Mode, and Reverb once it is on. Without the native engine (Expo Go) they show but aren't heard. */
function slowedSettings(): QuickSetting[] {
  const { slowedPercent, gaplessEngine } = settingsStore.get();
  if (nativeGaplessAvailable && !gaplessEngine) return [];
  const slowed: QuickSetting = {
    key: 'slowed',
    label: 'Slowed Mode',
    value: () => { const p = settingsStore.get().slowedPercent; return p ? `${p}%` : 'Off'; },
    next: () => changeSlowed(1),
    change: changeSlowed,
  };
  const reverb: QuickSetting = {
    key: 'reverb',
    label: 'Reverb',
    value: () => (settingsStore.get().slowedReverb ? 'On' : 'Off'),
    next: toggleReverb,
    change: toggleReverb,
  };
  return slowedPercent ? [slowed, reverb] : [slowed];
}

const toggleLyrics = () => updateSettings({ showLyrics: !settingsStore.get().showLyrics });
/** Show the synced lyrics on Now Playing instead of the cover. */
const lyricsSettings: QuickSetting[] = [{
  key: 'lyrics',
  label: 'Lyrics',
  value: () => (settingsStore.get().showLyrics ? 'On' : 'Off'),
  next: toggleLyrics,
  change: toggleLyrics,
}, {
  // Positive lights the lines up earlier, negative later. The centre button steps up (and wraps), the left and right
  // wheel buttons step down and up.
  key: 'lyrics-timing',
  label: 'Lyrics Timing',
  value: () => {
    const offset = settingsStore.get().lyricsOffset;
    return `${offset >= 0 ? '+' : ''}${offset.toFixed(1)} s`;
  },
  next: () => changeLyricsTiming(settingsStore.get().lyricsOffset >= LYRICS_OFFSET_MAX ? -99 : 1),
  change: changeLyricsTiming,
}];

const LYRICS_OFFSET_MIN = -2;
const LYRICS_OFFSET_MAX = 3;
/** Steps the timing by a tenth of a second (a big negative "dir" jumps back to the lowest). */
function changeLyricsTiming(dir: number) {
  const now = settingsStore.get().lyricsOffset;
  const next = dir <= -50 ? LYRICS_OFFSET_MIN : Math.round((now + dir * 0.1) * 10) / 10;
  updateSettings({ lyricsOffset: Math.max(LYRICS_OFFSET_MIN, Math.min(LYRICS_OFFSET_MAX, next)) });
}

function cycleRepeat(dir: 1 | -1) {
  const index = REPEAT_ORDER.indexOf(playerStore.get().repeat);
  setRepeat(REPEAT_ORDER[(index + dir + REPEAT_ORDER.length) % REPEAT_ORDER.length]);
}

/** Sort by / Order for one kind of list. "Sort by" is left out when the list has only one way to sort. */
function sortSettings(config: SortConfig): QuickSetting[] {
  const choice = () => currentSort(config, settingsStore.get().sorts);
  const changeSort = (dir: 1 | -1) => {
    const now = choice();
    const index = config.options.findIndex((o) => o.key === now.key);
    const count = config.options.length;
    updateSort(config.id, { ...now, key: config.options[(index + dir + count) % count].key });
  };
  const flipOrder = () => updateSort(config.id, { ...choice(), desc: !choice().desc });
  const settings: QuickSetting[] = [];
  if (config.options.length > 1) {
    settings.push({
      key: 'sort',
      label: 'Sort by',
      value: () => sortOption(config, choice()).label,
      next: () => changeSort(1),
      change: changeSort,
    });
  }
  settings.push({
    key: 'order',
    label: 'Order',
    value: () => sortOption(config, choice()).orders[choice().desc ? 1 : 0],
    next: flipOrder,
    change: flipOrder,
  });
  return settings;
}

const sortContexts = new Map<string, QuickSetting[]>();
/** Sort by / Order for a list that has a sort (built once per kind of list). */
function listSortSettings(page: Extract<Page, { kind: 'menu' }>): QuickSetting[] {
  const config = page.sort;
  if (!config) return [];
  let settings = sortContexts.get(config.id);
  if (!settings) {
    settings = sortSettings(config);
    sortContexts.set(config.id, settings);
  }
  return settings;
}

/** Only on lists with letters that are sorted by a name right now. */
function jumpSettings(page: Extract<Page, { kind: 'menu' }>): QuickSetting[] {
  if (!page.letters || (page.sort && !sortOption(page.sort, currentSort(page.sort, settingsStore.get().sorts)).alpha)) return [];
  return [{ key: 'jump', label: 'Jump to Letter', value: () => '', next: () => { closeQuickMenu(); push(letterPage(page)); } }];
}

function entrySettings(entry: PlaylistEntry | null): QuickSetting[] {
  if (!entry) return [];
  return [{ key: 'unlist', label: 'Remove from Playlist', value: () => '', next: () => { closeQuickMenu(); push(removeEntryPage(entry)); } }];
}

/** Favorite: toggles the favourite mark of the highlighted album, song, artist or playlist (none when nothing favouritable is highlighted). */
function favoriteSettings(target: FavTarget | null): QuickSetting[] {
  if (!target) return [];
  const toggle = () => void toggleFavorite(target.id, target.base);
  return [{
    key: 'favorite',
    label: 'Favorite',
    value: () => (effectiveFavorite(target.id, target.base) ? 'On' : 'Off'),
    next: toggle,
    change: toggle,
  }];
}

/** Ignore: the server's "dislike" (only on rows that stand for something that can be). */
/** `playing`: this is the song on Now Playing, so ignoring it also skips it. */
function ignoreSettings(id: string | null | undefined, playing = false): QuickSetting[] {
  if (!id) return [];
  const toggle = () => {
    const skip = playing && settingsStore.get().skipIgnored && !ignoredStore.get().ids[id];
    void toggleIgnored(id);
    if (skip) void next();
  };
  return [{ key: 'ignore', label: 'Ignore', value: () => (ignoredStore.get().ids[id] ? 'On' : 'Off'), next: toggle, change: toggle }];
}

function mixSettings(id: string | null | undefined): QuickSetting[] {
  if (!id) return [];
  return [{
    key: 'mix', label: 'Instant Mix',
    value: () => (busyStore.get().key === `mix:${id}` ? 'Loading…' : busyStore.get().key === `mix:${id}:failed` ? 'Failed' : ''),
    next: () => void instantMix(id).then(() => { if (!busyStore.get().key) closeQuickMenu(); }),
  }];
}

const addToPlaylistSettings = (track: Track): QuickSetting[] =>
  [{ key: 'add-playlist', label: 'Add to Playlist', value: () => '', next: () => openAddToPlaylist(track) }];

/** Add to Playlist, Play Next and Add to Queue for the highlighted song. */
function songQueueSettings(track: Track): QuickSetting[] {
  const run = (option: 'next' | 'add') => () => { void queueSong(track, option); closeQuickMenu(); };
  return [
    ...addToPlaylistSettings(track),
    { key: 'play-next', label: 'Play Next', value: () => '', next: run('next') },
    { key: 'add-queue', label: 'Add to Queue', value: () => '', next: run('add') },
  ];
}

/** Shuffle and Repeat of the speaker that is shown. */
const speakerSettings: QuickSetting[] = (() => {
  const state = () => deviceStore.get().state;
  const flip = () => speakerControls.setShuffle(!state()?.shuffle);
  const cycle = (dir: 1 | -1) => {
    const index = REPEAT_ORDER.indexOf(state()?.repeat ?? 'off');
    speakerControls.setRepeat(REPEAT_ORDER[(index + dir + REPEAT_ORDER.length) % REPEAT_ORDER.length]);
  };
  return [
    { key: 'shuffle', label: 'Shuffle', value: () => (state()?.shuffle ? 'On' : 'Off'), next: flip, change: flip },
    { key: 'repeat', label: 'Repeat', value: () => REPEAT_LABEL[state()?.repeat ?? 'off'], next: () => cycle(1), change: cycle },
  ];
})();

/** Opens the device list of Play On (only offered once Music Assistant is set up). */
function playOnSettings(page: () => Page): QuickSetting[] {
  if (!speakersConfigured()) return [];
  return [{ key: 'play-on', label: 'Play On', value: () => '', next: () => { closeQuickMenu(); push(page()); } }];
}

function moveSettings(track: Track | undefined): QuickSetting[] {
  if (!track || !speakersConfigured() || !networkStore.get().online) return [];
  return [{ key: 'move', label: 'Move to Speaker', value: () => '', next: () => { closeQuickMenu(); push(moveToSpeakerPage()); } }];
}

/** Play Now (on the iPhone) and Play On for the highlighted album, playlist or random row. */
function playSettings(play: Playable): QuickSetting[] {
  return [
    { key: 'play-now', label: 'Play Now', value: () => '', next: () => { closeQuickMenu(); play.now(); } },
    ...playOnSettings(() => onSpeakerPage(play.songs)),
  ];
}

/** The Up Next screen: move or remove the highlighted song, or clear everything after the playing one. */
function upNextSettings(queueIndex: number | null): QuickSetting[] {
  const settings: QuickSetting[] = [];
  if (queueIndex !== null && queueIndex !== playerStore.get().index) {
    const move = (dir: 1 | -1) => setSelection(UP_NEXT_ID, moveInQueue(queueIndex, dir));
    settings.push(
      { key: 'move-up', label: 'Move Up', value: () => '', next: () => move(-1) },
      { key: 'move-down', label: 'Move Down', value: () => '', next: () => move(1) },
      { key: 'remove', label: 'Remove', value: () => '', next: () => { removeFromQueue(queueIndex); closeQuickMenu(); } },
    );
  }
  settings.push({ key: 'clear', label: 'Clear Queue', value: () => '', next: () => { clearUpNext(); closeQuickMenu(); } });
  return settings;
}

function goSettings(track: Track): QuickSetting[] {
  const run = (task: () => unknown) => () => { closeQuickMenu(); void task(); };
  return [
    ...(track.albumId ? [{ key: 'go-album', label: 'Go to Album', value: () => '', next: run(() => goToAlbum(track)) }] : []),
    { key: 'go-artist', label: 'Go to Artist', value: () => '', next: run(() => goToArtist(track)) },
  ];
}

/** Go to Album / Artist and Add to Playlist, for the song playing on the iPhone. */
const trackSettings = (track: Track | undefined): QuickSetting[] => (track ? [...goSettings(track), ...addToPlaylistSettings(track)] : []);

/** Opens the Up Next screen with the playing song highlighted. */
function openUpNext() {
  const at = Math.max(0, playerStore.get().index);
  setSelection(UP_NEXT_ID, at);
  setScroll(UP_NEXT_ID, Math.max(0, at - 2));
  closeQuickMenu();
  push(upNextPage);
}

/**
 * What the popup offers on each screen, or null when there is nothing to offer (then holding the centre
 * button does nothing). Shuffle and Repeat are only on Now Playing. To give another screen quick settings,
 * add a case here.
 */
function contextFor(page: Page | undefined): QuickContext | null {
  if (!page) return null;
  const { target: highlighted, track: highlightedTrack, queueIndex, albumId, ignoreId, play: rowPlay, entry } = highlightStore.get();
  const play = albumId ? albumPlayable(albumId) : rowPlay;

  if (page.kind === 'nowPlaying') {
    // A speaker has its own shuffle and repeat; the other entries act on the iPhone's queue.
    const speaker = deviceStore.get().speaker;
    if (speaker) {
      const group: QuickSetting = { key: 'group', label: 'Group Speakers', value: () => '', next: () => { closeQuickMenu(); push(groupPage(speaker)); } };
      return { id: 'speaker', title: 'Quick Settings', settings: [...speakerSettings, group] };
    }
    // Favorite applies to the song that is playing.
    const { queue, index } = playerStore.get();
    const track = queue[index];
    const target = track ? { id: track.id, base: track.favorite } : null;
    // Lyrics only when this song has synced lyrics.
    const lyrics = lyricsStore.get();
    const haveLyrics = !!track && lyrics.trackId === track.id && !!lyrics.lines && lyrics.lines.length > 0;
    return {
      id: `playback-${track?.id}${target ? '-fav' : ''}${haveLyrics ? '-lyrics' : ''}`,
      title: 'Quick Settings',
      settings: [
        ...trackSettings(track), ...moveSettings(track), ...mixSettings(track?.id), ...playbackSettings, ...slowedSettings(), sleepSetting, ...favoriteSettings(target), ...ignoreSettings(track?.id, true),
        // Timing only matters while the lyrics are on screen.
        ...(haveLyrics ? lyricsSettings.slice(0, settingsStore.get().showLyrics ? 2 : 1) : []),
        { key: 'up-next', label: 'Queue', value: () => `${Math.max(0, queue.length - 1 - index)}`, next: openUpNext },
      ],
    };
  }
  if (page.kind === 'coverFlow') {
    // Cover Flow sorts the albums, the same choice as the Albums lists; Favorite applies to the album in the middle.
    return { id: `coverflow${albumId ? '-album' : ''}${highlighted ? '-fav' : ''}`, title: 'Cover Flow', settings: [...(play ? playSettings(play) : []), ...sortSettings(ALBUM_SORT), ...favoriteSettings(highlighted)] };
  }
  // Search shows its results in a list of its own, so it offers the same as a list.
  if (page.kind !== 'menu' && page.kind !== 'search') return null;
  const list = page.kind === 'menu' ? page : null;
  // Page-specific entries (like Download on an album) are built from what the page loaded and come last,
  // so a quick press on the first rows can never trigger them by accident.
  const data = getPageData(page.id);
  const extra = list?.quick && data !== undefined ? list.quick(data) : [];
  const onUpNext = page.id === UP_NEXT_ID;
  const queueRows = onUpNext ? upNextSettings(queueIndex) : highlightedTrack ? songQueueSettings(highlightedTrack) : [];
  const settings = [
    ...(page.kind === 'search' && highlightedTrack ? goSettings(highlightedTrack) : []),
    ...(play ? playSettings(play) : []), ...(list ? [...listSortSettings(list), ...jumpSettings(list)] : []), ...favoriteSettings(highlighted), ...ignoreSettings(ignoreId), ...mixSettings(highlighted && highlighted.id === ignoreId ? ignoreId : null), ...queueRows, ...entrySettings(entry), ...extra,
  ];
  if (!settings.length) return null;
  const kind = `${ignoreId ?? ''}${play ? `-play-${play.id}` : ''}${highlighted ? '-fav' : ''}${onUpNext ? `-up${queueIndex !== null && queueIndex !== playerStore.get().index ? '-row' : ''}` : highlightedTrack ? '-song' : ''}${entry ? '-entry' : ''}`;
  return { id: `list-${page.id}${kind}`, title: 'Quick Settings', settings };
}

/** Which device Now Playing shows. Choosing only changes what is looked at: nothing starts or stops. */
function devicesContext(page: Page | undefined): QuickContext | null {
  if (page?.kind !== 'nowPlaying') return null;
  const { speakers, speaker } = deviceStore.get();
  const row = (s: Speaker | null): QuickSetting => ({
    key: s?.player_id ?? 'iphone',
    label: s?.name ?? 'iPhone',
    speaker: !!s,
    value: () => (s?.player_id === deviceStore.get().speaker?.player_id ? '✓' : s?.playback_state === 'playing' ? 'Playing' : ''),
    next: () => { selectDevice(s); closeQuickMenu(); },
  });
  return {
    id: `devices-${speakers.length}`, title: 'Devices', settings: [row(null), ...speakers.map(row)],
    start: speakers.findIndex((s) => s.player_id === speaker?.player_id) + 1,
  };
}

type Choices = Awaited<ReturnType<typeof playlistChoices>> | 'failed' | null;

/** The Add to Playlist popup. */
function playlistContext(track: Track, choices: Choices): QuickContext {
  const note = (label: string): QuickSetting[] => [{ key: 'note', label, value: () => '', next: () => {} }];
  const create: QuickSetting = { key: 'new', label: 'New Playlist…', thumb: null, value: () => '', next: () => newPlaylist(track.id, closeQuickMenu) };
  const settings = choices === null ? note('Loading…') : choices === 'failed' ? note('Can’t load playlists')
    : [create, ...choices.map((p) => ({
      key: p.id, label: p.name, thumb: p.thumb,
      value: () => {
        const busy = busyStore.get().key;
        return busy === `add:${p.id}` ? 'Adding…' : busy === `add:${p.id}:failed` ? 'Failed' : '';
      },
      next: () => void addTrackToPlaylist(p.id, p.name, track.id, closeQuickMenu),
    }))];
  // The highlight starts on the playlist used last, which is first under New Playlist.
  const start = Array.isArray(choices) && choices[0]?.id === settingsStore.get().lastPlaylistId ? 1 : 0;
  return { id: `add-${track.id}-${Array.isArray(choices) ? choices.length : choices}`, title: 'Add to Playlist', settings, start };
}

/** Whether holding the centre button opens the popup on the current screen. */
export function canOpenQuickMenu(): boolean {
  const { stack } = navStore.get();
  return contextFor(stack[stack.length - 1]) !== null;
}

/**
 * Popup opened by holding the centre button (not on a real iPod). Wheel moves the highlight, centre changes
 * the highlighted setting (so do the left and right wheel buttons), MENU (or tapping outside) closes it.
 */
export function QuickMenu() {
  const open = quickMenuStore.use((s) => s.open);
  const devices = quickMenuStore.use((s) => s.devices);
  deviceStore.use((s) => s.speakers);
  useEffect(() => { if (devices) void refreshSpeakers(); }, [devices]);
  const page = navStore.use((s) => s.stack[s.stack.length - 1]);
  // Rebuild the entries when the highlighted row (or the queue under the Now Playing / Up Next rows) changes.
  highlightStore.use((s) => `${s.queueIndex}-${s.track?.id}-${s.target?.id}-${s.albumId}-${s.ignoreId}-${s.play?.id}-${s.entry?.entryId}`);
  maStore.use((s) => s.token);
  deviceStore.use((s) => `${s.speaker?.player_id}-${s.state?.shuffle}-${s.state?.repeat}`);
  playerStore.use((s) => `${s.queue.length}-${s.index}`);
  const addTo = quickMenuStore.use((s) => s.addTo);
  const [choices, setChoices] = useState<{ for: Track; list: Choices } | null>(null);
  useEffect(() => {
    if (!addTo) return;
    playlistChoices()
      .then((list) => setChoices({ for: addTo, list }))
      .catch(() => setChoices({ for: addTo, list: 'failed' }));
  }, [addTo]);
  busyStore.use((s) => s.key);
  settingsStore.use((s) => `${s.showLyrics}-${s.slowedPercent > 0}`);
  ignoredStore.use((s) => s.ids);
  // Read from the server each time the popup opens, so it shows what is really saved.
  // The row Ignore applies to: the playing song on Now Playing, otherwise the highlighted one.
  const ignoreId = highlightStore.use((s) => s.ignoreId);
  const playingId = playerStore.use((s) => s.queue[s.index]?.id);
  const ignoreTarget = page?.kind === 'nowPlaying' ? playingId : ignoreId;
  useEffect(() => { if (open && ignoreTarget) void loadIgnored(ignoreTarget); }, [open, ignoreTarget]);
  const context = addTo ? playlistContext(addTo, choices?.for === addTo ? choices.list : null)
    : devices ? devicesContext(page) : contextFor(page);
  // If the screen changed while the popup was open and the new one has nothing to offer, close it.
  const hasContext = context !== null;
  useEffect(() => { if (open && !hasContext) closeQuickMenu(); }, [open, hasContext]);
  if (!open || !context) return null;
  return <QuickMenuPanel key={context.id} context={context} />;
}

function QuickMenuPanel({ context }: { context: QuickContext }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const glass = useContext(Glass);
  const [selected, setSelected] = useState(context.start ?? 0);
  // A list longer than the screen shows the rows around the highlighted one.
  const [height, setHeight] = useState(0);
  const rowHeight = context.settings.some((s) => s.thumb !== undefined) ? THUMB_ROW : screen.rowHeight;
  const fits = height ? Math.max(1, Math.floor((height - 40) / rowHeight)) : context.settings.length;
  const first = Math.max(0, Math.min(context.settings.length - fits, selected - Math.floor(fits / 2)));
  // Re-render when any value shown here changes.
  playerStore.use((s) => `${s.shuffle}-${s.repeat}-${s.queue.length}-${s.index}-${sleepText(s.sleep)}`);
  settingsStore.use((s) => s.sorts);
  settingsStore.use((s) => `${s.showLyrics}-${s.lyricsOffset}-${s.slowedPercent}-${s.slowedReverb}`);
  downloadStore.use((s) => s.rows); // download progress, for page entries like Download
  favoriteStore.use((s) => s.overrides);
  deviceStore.use((s) => `${s.state?.shuffle}-${s.state?.repeat}`);

  // Latest values for the wheel handler, updated after each render (not during it).
  const latest = useRef({ selected, settings: context.settings });
  useLayoutEffect(() => { latest.current = { selected, settings: context.settings }; });

  useEffect(() => {
    registerOverlayInput({
      // Only ever one row per notch here, however fast the wheel is spinning.
      // Past the last row comes the first again, and the other way round.
      scroll: (d) => setSelected((s) => (s + Math.sign(d) + latest.current.settings.length) % latest.current.settings.length),
      select: () => latest.current.settings[latest.current.selected]?.next(),
      // The left and right wheel buttons change the highlighted setting (nothing happens on rows that can't be adjusted).
      adjust: (dir) => { latest.current.settings[latest.current.selected]?.change?.(dir); return true; },
      close: closeQuickMenu,
    });
    return () => registerOverlayInput(null);
  }, []);

  return (
    <Pressable style={styles.backdrop} onPress={closeQuickMenu} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {/* Inner Pressable swallows taps so tapping the panel doesn't close it. */}
      <Pressable style={[styles.panel, glass && styles.glassPanel]} onPress={() => {}}>
        {glass ? <GlassPane style={styles.glassShape} /> : null}
        <View style={[styles.header, glass && styles.glassHeader]}>
          {glass ? null : <TitleBarBackground />}
          <Text numberOfLines={1} style={[styles.headerText, glass && styles.centred]}>{context.title}</Text>
        </View>
        {context.settings.slice(first, first + fits).map((item, at) => {
          const i = first + at;
          const hi = i === selected;
          return (
            <Pressable key={item.key} style={[styles.row, { height: rowHeight }, glass && styles.glassRow]} onPress={() => { setSelected(i); item.next(); }}>
              {!hi ? null : glass ? <GlassPane style={styles.glassRowShape} tint={palette.highlight[1]} />
                : <LinearGradient colors={palette.highlight} style={StyleSheet.absoluteFill} />}
              {item.thumb !== undefined ? (
                <View style={styles.thumb}>
                  {item.thumb ? <Image source={{ uri: item.thumb }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="disk" />
                    : <Ionicons name="musical-notes" size={14} color={palette.placeholderIcon} />}
                </View>
              ) : null}
              {item.speaker ? <Ionicons name="volume-medium" size={14} color={hi ? palette.highlightText : palette.text} style={styles.speakerIcon} /> : null}
              <Text numberOfLines={1} style={[styles.label, hi && styles.hiText]}>{item.label}</Text>
              <Text style={[styles.value, hi && styles.hiText]}>{item.value()}</Text>
            </Pressable>
          );
        })}
      </Pressable>
    </Pressable>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  backdrop: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  panel: {
    width: '80%', backgroundColor: p.bg, overflow: 'hidden',
    borderWidth: 1, borderColor: p.panelBorder,
  },
  glassPanel: { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 20, paddingBottom: 6 },
  glassShape: { borderRadius: 20 },
  glassHeader: { borderBottomWidth: 0, height: 28 },
  centred: { textAlign: 'center' },
  glassRow: { marginHorizontal: 6, borderRadius: 13, overflow: 'hidden' },
  glassRowShape: { borderRadius: 13 },
  header: { height: 22, justifyContent: 'center', paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: p.titleBorder },
  headerText: { fontSize: 13, fontWeight: '600', color: p.titleText },
  row: { height: screen.rowHeight, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  label: { flex: 1, fontSize: 16, fontWeight: '700', color: p.text },
  value: { fontSize: 14, fontWeight: '600', color: p.muted },
  speakerIcon: { marginRight: 5 },
  thumb: { width: THUMB_ROW - 6, height: THUMB_ROW - 6, marginRight: 8, backgroundColor: p.placeholderBg, alignItems: 'center', justifyContent: 'center' },
  hiText: { color: p.highlightText },
});