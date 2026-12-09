import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import { ProgressBar, RepeatIcon, ShuffleIcon } from './drawn';
import { barStore, Glass } from './glass';
import { MarqueeText } from './MarqueeText';
import { LyricsView } from './LyricsView';
import { lyricsStore } from '../../lyrics/lyrics';
import { settingsStore, updateSettings } from '../../core/settings';
import type { Track } from '../../api/types';
import { getHistory } from '../../db/database';
import { IdleNowPlaying } from './IdleNowPlaying';
import { effectiveFavorite, favoriteStore } from '../../core/favorites';
import { effectiveIgnored, ignoredStore } from '../../core/ignored';
import { useArtwork } from '../../components/useArtwork';
import { formatTime } from '../../lib/store';
import { playerStore, refreshVolume, seek, setRepeat, setShuffle, setVolume } from '../../player/player';
import { openDevices, pop, push, registerInput } from '../../core/nav';
import { searchPage } from '../../core/pages';
import { speakersConfigured, type Speaker } from '../../core/musicAssistant';
import { groupVolumes, type MemberVolume } from '../../core/speakerGroup';
import { GroupVolume } from './GroupVolume';
import { cycleDevice, deviceStore, preloadNeighbours, refreshSpeakers, seenState, setMemberVolume, speakerControls, watchSpeaker } from '../../core/devices';
import { speakerPosition } from '../../core/speakerState';
import { PaletteOverride, useDarkPalette, usePalette, useThemedStyles, type Palette } from './theme';

type Mode = 'progress' | 'group' | 'volume' | 'scrub' | 'shuffle' | 'repeat';
const SHUFFLE_CHOICES = [{ value: false, label: 'Off' }, { value: true, label: 'On' }];
const REPEAT_CHOICES = [{ value: 'off', label: 'Off' }, { value: 'one', label: 'One' }, { value: 'all', label: 'All' }] as const;

const SCRUB_STEP_S = 5;
const VOLUME_STEP = 0.05;
/** Speakers take whole percents, and a room is easily too loud: one per notch. */
const SPEAKER_VOLUME_STEP = 0.01;
const OVERLAY_MS = 2500;

/**
 * Laid out like the original: tilted cover with reflection on the left, song info on the right,
 * shuffle/repeat status in the corner, and a single time–bar–time row at the bottom.
 * Wheel: turn = volume. Centre button: scrubbing, where turning seeks.
 */
/** The width the cards were last laid out at, so a new card draws its cover from the first frame. */
let lastBox = { w: 0, h: 0 };

/** A skin that draws Now Playing as the full cover, with everything else on top of it. */
export const CoverLayout = createContext(false);

/** Set where Now Playing lies under the menus: 0 while they cover it, 1 once it is on show. */
export const Reveal = createContext<Animated.AnimatedNode | null>(null);

export function NowPlayingView({ active }: { active: boolean }) {
  const full = useContext(CoverLayout);
  const dark = useDarkPalette();
  const cards = <PlayerCards active={active} />;
  return full ? <PaletteOverride.Provider value={dark}>{cards}</PaletteOverride.Provider> : cards;
}

/** While swiping to another player both cards are drawn, side by side, and move together. */
function PlayerCards({ active }: { active: boolean }) {
  const { width } = useWindowDimensions();
  const [w, setW] = useState(width);
  const palette = usePalette();
  const speaker = deviceStore.use((s) => s.speaker);
  const [leaving, setLeaving] = useState<{ speaker: Speaker | null; dir: 1 | -1 } | null>(null);
  const [progress] = useState(() => new Animated.Value(1));
  const swipe = (dir: 1 | -1) => {
    progress.setValue(0);
    setLeaving({ speaker, dir });
    cycleDevice(dir);
  };
  useEffect(() => {
    if (!leaving) return;
    Animated.timing(progress, { toValue: 1, duration: 260, useNativeDriver: true }).start(({ finished }) => { if (finished) setLeaving(null); });
  }, [leaving, progress]);

  const key = speaker?.player_id ?? 'iphone';
  const old = leaving && (leaving.speaker?.player_id ?? 'iphone') !== key ? leaving : null;
  const cards = [
    // Keyed by player, so the card that leaves is the very one that was on screen.
    ...(old ? [{ key: old.speaker?.player_id ?? 'iphone', pinned: old.speaker, range: [0, -old.dir * w] }] : []),
    { key, pinned: undefined, range: [old ? old.dir * w : 0, 0] },
  ];
  return (
    <View style={{ flex: 1, overflow: 'hidden', backgroundColor: palette.bg }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {cards.map((c) => (
        <Animated.View key={c.key} style={[StyleSheet.absoluteFill, { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: c.range }) }] }]}>
          <PlayerCard active={active && c.pinned === undefined} pinned={c.pinned} onSwipe={swipe} />
        </Animated.View>
      ))}
    </View>
  );
}

/** `pinned`: the player this card keeps showing while it slides out (otherwise the active one). */
function PlayerCard({ active, pinned, onSwipe }: { active: boolean; pinned?: Speaker | null; onSwipe: (dir: 1 | -1) => void }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const full = useContext(CoverLayout);
  const reveal = useContext(Reveal);
  // On the Modern iPod's glass the top bar is a dot here; swipes work it (see below).
  const glass = useContext(Glass);
  const lastCover = settingsStore.use((s) => s.lastCover);
  const lastArt = useArtwork(lastCover?.imageItemId, lastCover?.albumId, 700);
  // The last song, shown on the Modern iPod's cover while nothing is queued.
  const [lastTrack, setLastTrack] = useState<Track>();
  useEffect(() => { if (full) void getHistory(1).then(([t]) => setLastTrack(t)).catch(() => {}); }, [full, active]);
  const { track, position, duration, volume, shuffle, repeat, counter, error, art, speaker, doSeek, doVolume, doShuffle, doRepeat } = useShownDevice(active, pinned);
  // Synced lyrics replace the cover and song info while on (Quick Settings > Lyrics), for songs that have them.
  const showLyrics = settingsStore.use((s) => s.showLyrics);
  const lyricsTrack = lyricsStore.use((s) => s.trackId);
  const lyrics = lyricsStore.use((s) => s.lines);
  const lyricsAvailable = !speaker && !!track && lyricsTrack === track.id && !!lyrics && lyrics.length > 0;
  const haveLyrics = showLyrics && lyricsAvailable;
  const lyricsOffset = settingsStore.use((s) => s.lyricsOffset);
  /** Set while the touch is on a control of its own (progress bar, shuffle, repeat): no swipe or double tap then. */
  const onControl = useRef(false);
  const claim = () => { onControl.current = true; };
  // Double tap anywhere on the screen opens (or closes) the lyrics, for songs that have them.
  const tap = useRef({ time: 0, x: 0, y: 0 });
  const onTouchStart = (e: GestureResponderEvent) => { tap.current.x = e.nativeEvent.pageX; tap.current.y = e.nativeEvent.pageY; };
  const onTouchEnd = (e: GestureResponderEvent) => {
    if (onControl.current) { onControl.current = false; return; }
    const dx = e.nativeEvent.pageX - tap.current.x;
    const dy = e.nativeEvent.pageY - tap.current.y;
    // Swipes: left and right change the player, down lists the players, up searches. Up and down scroll lyrics instead.
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) {
      // From the left edge it is "back" (see IPod).
      if (tap.current.x >= EDGE_PX && speakersConfigured()) onSwipe(dx < 0 ? 1 : -1);
      return;
    }
    if (Math.abs(dy) > SWIPE_PX && Math.abs(dy) > Math.abs(dx) * 1.5) {
      if (haveLyrics) return;
      if (glass) {
        const open = barStore.get().open;
        // Down opens the bar, down again brings the menu back; up closes the bar before it searches.
        if (dy > 0) { if (open) { barStore.set({ open: false }); pop(); } else barStore.set({ open: true }); return; }
        if (open) return barStore.set({ open: false });
      }
      if (dy < 0) push(searchPage);
      else if (speakersConfigured()) openDevices();
      return;
    }
    // A drag or a long press isn't a tap.
    if (Math.hypot(dx, dy) > 12) return;
    const now = Date.now();
    if (now - tap.current.time < DOUBLE_TAP_MS && lyricsAvailable) {
      tap.current.time = 0;
      updateSettings({ showLyrics: !showLyrics });
    } else {
      tap.current.time = now;
    }
  };

  favoriteStore.use((s) => s.overrides);
  const loved = !speaker && !!track && effectiveFavorite(track.id, track.favorite);

  ignoredStore.use((s) => s.ids);
  const ignored = !speaker && !!track && effectiveIgnored(track.id, track.ignored);

  const [mode, setMode] = useState<Mode>('progress');
  const [scrubPos, setScrubPos] = useState<number | null>(null);
  const [box, setBox] = useState(lastBox);
  // The bars of a speaker group (volume), and which one the wheel turns.
  const [members, setMembers] = useState<MemberVolume[]>([]);
  const [row, setRow] = useState(0);
  const others = deviceStore.use((s) => s.state?.others ?? 0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Latest values for the wheel handler, updated after each render (not during it).
  const state = useRef({ members, row, others, mode, scrubPos, position, duration, volume, speaker, doSeek, doVolume, shuffle, repeat, doShuffle, doRepeat });
  useLayoutEffect(() => { state.current = { members, row, others, mode, scrubPos, position, duration, volume, speaker, doSeek, doVolume, shuffle, repeat, doShuffle, doRepeat }; });

  const backToProgressLater = (after = OVERLAY_MS) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { setMode('progress'); setScrubPos(null); }, after);
  };

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // With nothing playing, IdleNowPlaying takes the wheel instead.
  const idle = !track && !speaker;
  useEffect(() => {
    if (!active || idle) return;
    /** Moves the Shuffle or Repeat selector. False when neither is shown. */
    const choose = (d: number) => {
      const s = state.current;
      if (s.mode === 'shuffle') {
        s.doShuffle(d > 0);
      } else if (s.mode === 'repeat') {
        const at = REPEAT_CHOICES.findIndex((c) => c.value === s.repeat);
        s.doRepeat(REPEAT_CHOICES[Math.max(0, Math.min(2, at + Math.sign(d)))].value);
      } else {
        return false;
      }
      backToProgressLater();
      return true;
    };
    registerInput({
      back: () => {
        if (state.current.mode !== 'group') return false;
        setMode('progress');
        return true;
      },
      // The left and right buttons set Shuffle and Repeat too; only otherwise do they skip tracks.
      adjust: choose,
      scroll: (d) => {
        const s = state.current;
        if (choose(d)) return;
        if (s.speaker && s.others > 0 && s.mode !== 'scrub') {
          if (s.mode !== 'group') {
            // The first notch only opens the bars.
            s.mode = 'group';
            setMode('group');
            setRow(0);
            setMembers([]);
            void groupVolumes(s.speaker.player_id).then(setMembers, () => setMode('progress'));
          } else if (s.members.length) {
            const change = Math.sign(d) * Math.min(Math.abs(d), 4) * SPEAKER_VOLUME_STEP;
            const turn = (m: MemberVolume) => ({ ...m, volume: Math.max(0, Math.min(1, m.volume + change)) });
            // Row 0 moves all of them; the others one speaker each.
            s.members = s.members.map((m, i) => (s.row === 0 || s.row === i + 1 ? turn(m) : m));
            setMembers(s.members);
            if (s.row === 0) setMemberVolume(s.speaker.player_id, s.members.reduce((sum, m) => sum + m.volume, 0) / s.members.length, false);
            else setMemberVolume(s.members[s.row - 1].id, s.members[s.row - 1].volume, true);
          }
          return backToProgressLater(GROUP_MS);
        }
        if (s.mode === 'scrub') {
          const next = Math.max(0, Math.min(s.duration, (s.scrubPos ?? s.position) + d * SCRUB_STEP_S));
          setScrubPos(next);
          s.doSeek(next);
        } else {
          // The first notch starts from where the phone's volume really is.
          if (s.mode !== 'volume' && !s.speaker) { refreshVolume(); s.volume = playerStore.get().volume; }
          setMode('volume');
          // Spinning fast changes the volume faster too, but never by more than a fifth per notch.
          s.doVolume(s.volume + Math.sign(d) * Math.min(Math.abs(d), 4) * (s.speaker ? SPEAKER_VOLUME_STEP : VOLUME_STEP));
        }
        backToProgressLater();
      },
      select: () => {
        const now = state.current.mode;
        // In the group's bars, centre goes to the next one.
        if (now === 'group') {
          setRow((r) => (r + 1) % (state.current.members.length + 1));
          return backToProgressLater(GROUP_MS);
        }
        setScrubPos(null);
        setMode(now === 'scrub' ? 'shuffle' : now === 'shuffle' ? 'repeat' : now === 'repeat' ? 'progress' : 'scrub');
        backToProgressLater();
      },
    });
    return () => registerInput(null);
  }, [active, idle]);

  // The bar under the finger: shows the time while dragging, jumps there on release.
  const barWidth = useRef(0);
  const dragTime = (e: GestureResponderEvent) => Math.max(0, Math.min(1, e.nativeEvent.locationX / (barWidth.current || 1))) * duration;
  const drag = (e: GestureResponderEvent) => {
    if (timer.current) clearTimeout(timer.current);
    setMode('progress');
    setScrubPos(dragTime(e));
  };
  const drop = (e: GestureResponderEvent) => {
    doSeek(dragTime(e));
    // Kept a moment: the player reports its new position a little late.
    setScrubPos(dragTime(e));
    backToProgressLater();
  };
  const swipes = { onTouchStart, onTouchEnd };

  // Under the menus with nothing to play: the last cover, not the "Nothing playing" screen.
  // On the Modern iPod it is also what Now Playing shows with nothing queued; play starts the last song (see IPod).
  if ((reveal && !active && !track) || (full && idle)) {
    return (
      <View style={styles.fill} {...swipes}>
        {lastArt ? <ExpoImage source={{ uri: lastArt }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <View style={styles.noArt} />}
        {lastTrack ? (
          <Animated.View style={[StyleSheet.absoluteFill, reveal && { opacity: reveal }]} pointerEvents="none">
            <LinearGradient colors={['transparent', 'rgba(0,0,0,0.88)']} style={styles.bottomShade}>
              <View style={styles.overInfo}>
                <Text numberOfLines={1} style={[styles.title, styles.shadow]}>{lastTrack.name}</Text>
                <Text numberOfLines={1} style={[styles.line, styles.shadow]}>{[lastTrack.artist, lastTrack.albumName].filter(Boolean).join(' · ')}</Text>
              </View>
              <View style={styles.barRow}>
                <Text style={[styles.time, styles.timeLeft]}>0:00</Text>
                <View style={styles.barTouch}><ProgressBar fraction={0} knob={false} /></View>
                <Text style={[styles.time, styles.timeRight]}>{lastTrack.duration ? `-${formatTime(Math.floor(lastTrack.duration))}` : ''}</Text>
              </View>
            </LinearGradient>
          </Animated.View>
        ) : null}
      </View>
    );
  }

  if (idle) return <View style={styles.fill} {...swipes}><IdleNowPlaying active={active} /></View>;

  if (!track) {
    return <View style={styles.empty} {...swipes}><Text style={styles.muted}>{speaker && !error ? 'Loading…' : error ?? 'Nothing playing'}</Text></View>;
  }

  const shown = scrubPos ?? position;
  const fraction = mode === 'volume' ? volume : duration ? Math.min(1, shown / duration) : 0;
  // Cover takes about half the width, but never more than the space above the bar row.
  const cover = Math.min(box.w * 0.5, (box.h - BAR_ROW - BOTTOM_GAP - 4) / (1 + REFLECTION + TILT_ROOM * 2));
  // The tilted cover's near edge grows a little in perspective; this margin keeps it from being clipped.
  const room = cover * TILT_ROOM;

  const icons = (
    <>
        {/* Always shown, dimmed when off. */}
        <Pressable onTouchStart={claim} onPress={() => doShuffle(!shuffle)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Shuffle">
          <ShuffleIcon height={STATUS_ICON} color={shuffle ? palette.iconOn : palette.iconOff} />
        </Pressable>
        <Pressable onTouchStart={claim} onPress={() => doRepeat(NEXT_REPEAT[repeat])} hitSlop={8} accessibilityRole="button" accessibilityLabel="Repeat">
          <RepeatIcon height={STATUS_ICON} one={repeat === 'one'} color={repeat === 'off' ? palette.iconOff : palette.iconOn} />
        </Pressable>
    </>
  );
  const barRow = (
    <View style={styles.barRow}>
      {mode === 'shuffle' ? (
        <Choices icon={<ShuffleIcon height={STATUS_ICON} />} choices={SHUFFLE_CHOICES} value={shuffle} onPick={doShuffle} />
      ) : mode === 'repeat' ? (
        <Choices icon={<RepeatIcon height={STATUS_ICON} />} choices={REPEAT_CHOICES} value={repeat} onPick={doRepeat} />
      ) : (
      <>
      {mode === 'volume' ? (
        <Ionicons name="volume-low" size={14} color={palette.muted} style={styles.timeLeft} />
      ) : (
        <Text style={[styles.time, styles.timeLeft]}>{formatTime(shown)}</Text>
      )}
      <View style={styles.barTouch} onLayout={(e) => { barWidth.current = e.nativeEvent.layout.width; }} onTouchStart={claim}
        onStartShouldSetResponder={() => duration > 0} onResponderTerminationRequest={() => false}
        onResponderGrant={drag} onResponderMove={drag} onResponderRelease={drop}>
        {/* Not touchable itself, so the finger's position is measured from the box's left edge. */}
        <View pointerEvents="none"><ProgressBar fraction={fraction} knob={mode === 'scrub'} /></View>
      </View>
      {mode === 'volume' ? (
        <Text style={[styles.time, styles.timeRight]}>{Math.round(volume * 100)}%</Text>
      ) : (
        <Text style={[styles.time, styles.timeRight]}>-{formatTime(Math.floor(duration) - Math.floor(shown))}</Text>
      )}
      </>
      )}
    </View>
  );
  const group = mode === 'group' ? <GroupVolume members={members} selected={row} onSelect={(r) => { setRow(r); backToProgressLater(GROUP_MS); }} /> : null;

  if (full) {
    return (
      <View style={styles.fill} {...swipes}>
        {art ? <ExpoImage source={{ uri: art }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
          : <View style={styles.noArt}><Ionicons name="musical-notes" size={90} color={palette.placeholderIcon} /></View>}
        <Animated.View style={[StyleSheet.absoluteFill, reveal && { opacity: reveal }]} pointerEvents="box-none">
        {haveLyrics && lyrics ? (
          <View style={styles.lyricsShade}><LyricsView lines={lyrics} position={shown} lead={lyricsOffset} onSeek={doSeek} /></View>
        ) : glass ? null : (
          <>
            <LinearGradient colors={['rgba(0,0,0,0.6)', 'transparent']} style={styles.topShade} pointerEvents="none" />
            <View style={styles.topRow}>
              <Text style={styles.overText}>{counter}</Text>
              {speakersConfigured() ? (
                <Pressable onTouchStart={claim} onPress={openDevices} hitSlop={8} accessibilityRole="button" accessibilityLabel="Devices">
                  <Text numberOfLines={1} style={styles.overText}>{speaker?.name ?? 'iPhone'}</Text>
                </Pressable>
              ) : null}
              <View style={styles.topIcons}>{icons}</View>
            </View>
          </>
        )}
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.88)']} style={[styles.bottomShade, haveLyrics && { paddingTop: 0 }]}>
          {haveLyrics ? null : (
            <View style={styles.overInfo}>
              <View style={styles.titleRow}>
                <View style={styles.titleText}><MarqueeText style={[styles.title, styles.shadow]}>{track.name}</MarqueeText></View>
                {ignored ? <Ionicons name="ban" size={16} color="#fff" accessibilityLabel="Ignored" /> : null}
                {loved ? <Ionicons name="heart" size={16} color={palette.accent} accessibilityLabel="Favorite" /> : null}
              </View>
              <MarqueeText style={[styles.line, styles.shadow]}>{[track.artist, track.albumName].filter(Boolean).join(' · ')}</MarqueeText>
              {error ? <Text numberOfLines={2} style={styles.error}>{error}</Text> : null}
            </View>
          )}
          {barRow}
          {group}
        </LinearGradient>
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={styles.container} onLayout={(e) => { lastBox = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; setBox(lastBox); }} {...swipes}>
      <View style={[styles.status, haveLyrics && { opacity: 0 }]}>
        {icons}
      </View>

      {haveLyrics && lyrics ? (
        <LyricsView lines={lyrics} position={shown} lead={lyricsOffset} onSeek={doSeek} />
      ) : (
      <View style={styles.main}>
        {box.w > 0 ? (
          // The turned cover lives inside its own clipped box, so any iOS 3D layering stays within the cover area.
          <View style={{ width: cover + room * 2, height: cover * (1 + REFLECTION) + room * 2, padding: room, marginLeft: -room, overflow: 'hidden' }}>
          <View style={{ width: cover, height: cover * (1 + REFLECTION), transform: [{ perspective: 600 }, { rotateY: `${TILT_DEG}deg` }, { scale: 0.97 }] }}>
            <Art uri={art} size={cover} />
            {/* Reflection fading into the screen. */}
            <View style={{ height: cover * REFLECTION, overflow: 'hidden' }}>
              <View style={{ transform: [{ scaleY: -1 }] }}>
                <Art uri={art} size={cover} />
              </View>
              <LinearGradient colors={palette.fade} locations={[0, 0.9]} style={StyleSheet.absoluteFill} />
            </View>
          </View>
          </View>
        ) : null}

        {/* Centred next to the cover (not its reflection). */}
        <View style={[styles.info, { marginTop: room, height: cover }]}>
          <View style={styles.titleRow}>
            <View style={styles.titleText}><MarqueeText style={styles.title}>{track.name}</MarqueeText></View>
            {ignored ? <Ionicons name="ban" size={14} color={palette.muted} accessibilityLabel="Ignored" /> : null}
            {loved ? <Ionicons name="heart" size={14} color={palette.accent} accessibilityLabel="Favorite" /> : null}
          </View>
          <MarqueeText style={styles.line}>{track.artist}</MarqueeText>
          <MarqueeText style={styles.line}>{track.albumName}</MarqueeText>
          {counter ? <Text style={styles.counter}>{counter}</Text> : null}
          {error ? <Text numberOfLines={2} style={styles.error}>{error}</Text> : null}
        </View>
      </View>
      )}

      {barRow}
      {group}
    </View>
  );
}

/** What Now Playing draws: the iPhone's player, or the selected speaker's. */
export function useShownDevice(active: boolean, pinned?: Speaker | null) {
  const local = playerStore.use((s) => s.queue[s.index]);
  const localPosition = playerStore.use((s) => s.position);
  const localDuration = playerStore.use((s) => s.duration);
  const localVolume = playerStore.use((s) => s.volume);
  const shuffle = playerStore.use((s) => s.shuffle);
  const repeat = playerStore.use((s) => s.repeat);
  const localCounter = playerStore.use((s) => (s.numbered && s.queue.length ? `${s.index + 1} of ${s.queue.length}` : ''));
  const localError = playerStore.use((s) => s.error);
  const localArt = useArtwork(local?.imageItemId, local?.albumId, 500);
  const current = deviceStore.use((s) => s.speaker);
  const currentState = deviceStore.use((s) => s.state);
  const speaker = pinned === undefined ? current : pinned;
  const state = pinned === undefined ? currentState : pinned && seenState(pinned.player_id);
  const [now, setNow] = useState(() => Date.now());
  const id = speaker?.player_id;

  // The list for tapping the title, and the speaker's state while it is on screen.
  useEffect(() => { if (active) void refreshSpeakers(); }, [active]);
  useEffect(() => (active && id ? watchSpeaker(id) : undefined), [active, id]);
  const speakers = deviceStore.use((s) => s.speakers);
  useEffect(() => {
    if (!active || !speakers.length) return;
    const load = () => preloadNeighbours((url) => void ExpoImage.prefetch(url));
    load();
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [active, id, speakers]);
  // The bar moves on between two readings.
  useEffect(() => {
    if (!active || !id) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [active, id]);

  if (!speaker) {
    return {
      speaker, track: local && { favorite: local.favorite, ignored: local.ignored, id: local.id, name: local.name, artist: local.artist, albumName: local.albumName },
      position: localPosition, duration: localDuration, volume: localVolume, shuffle, repeat, counter: localCounter,
      error: localError, art: localArt, doSeek: (s: number) => void seek(s), doVolume: setVolume, doShuffle: setShuffle, doRepeat: setRepeat,
    };
  }
  return {
    speaker, track: state?.title ? { favorite: false, ignored: false, id: '', name: state.title, artist: state.artist, albumName: state.album } : undefined,
    position: state ? speakerPosition(state, now) : 0, duration: state?.duration ?? 0, volume: state?.volume ?? 0,
    shuffle: !!state?.shuffle, repeat: state?.repeat ?? 'off', counter: '', error: state && !state.title ? 'Nothing playing' : null,
    art: state?.image ?? undefined, doSeek: speakerControls.seek, doVolume: speakerControls.setVolume,
    doShuffle: speakerControls.setShuffle, doRepeat: speakerControls.setRepeat,
  };
}

/** The shuffle or repeat selector that takes the bar's place, like the original's. */
function Choices<T>({ icon, choices, value, onPick }: {
  icon: React.ReactNode; choices: readonly { value: T; label: string }[]; value: T; onPick: (v: T) => void;
}) {
  const { styles } = useThemedStyles(makeStyles);
  return (
    <View style={styles.choices}>
      {icon}
      <View style={styles.segments}>
        {choices.map((c) => (
          <Pressable key={c.label} style={[styles.segment, c.value === value && styles.segmentOn]} onPress={() => onPick(c.value)}
            accessibilityRole="button" accessibilityState={{ selected: c.value === value }}>
            <Text style={[styles.segmentText, c.value === value && styles.segmentTextOn]}>{c.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Art({ uri, size }: { uri?: string; size: number }) {
  const palette = usePalette();
  return (
    <View style={{ width: size, height: size, backgroundColor: palette.placeholderBg, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? (
        <ExpoImage source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      ) : (
        <Ionicons name="musical-notes" size={size * 0.4} color={palette.placeholderIcon} />
      )}
    </View>
  );
}

const BAR_ROW = 26;
/** The group's volume bars stay longer: there is more to do. */
const GROUP_MS = 5000;
const SWIPE_PX = 50;
const EDGE_PX = 70;
export const NEXT_REPEAT = { off: 'all', all: 'one', one: 'off' } as const;
/** Two taps within this many milliseconds are a double tap. */
const DOUBLE_TAP_MS = 320;
/** Cover turned slightly away on its right edge, like the original. */
const TILT_DEG = 18;
const REFLECTION = 0.22;
/** Margin around the tilted cover, as a fraction of its size. */
const TILT_ROOM = 0.05;
const STATUS_ICON = 14;
/** Space between the bar row and the bottom of the screen. */
const BOTTOM_GAP = 12;

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg, paddingHorizontal: 10, paddingTop: 8, paddingBottom: BOTTOM_GAP },
  empty: { flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center' },
  muted: { color: p.muted },
  status: { position: 'absolute', top: 4, right: 8, flexDirection: 'row', gap: 4 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  info: { flex: 1, justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  titleText: { flexShrink: 1, flexGrow: 1 },
  title: { fontSize: 18, fontWeight: '700', color: p.strong },
  line: { fontSize: 13, fontWeight: '600', color: p.muted, marginTop: 3 },
  counter: { fontSize: 13, fontWeight: '600', color: p.faint, marginTop: 14 },
  error: { fontSize: 11, color: p.error, marginTop: 4 },
  // Extra inset so the times don't sit against the screen edge.
  barRow: { height: BAR_ROW, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  time: { fontSize: 13, fontWeight: '700', color: p.strong },
  timeLeft: { width: 44 },
  timeRight: { width: 50, textAlign: 'right' },
  barTouch: { flex: 1, marginHorizontal: 6, paddingVertical: 8, justifyContent: 'center' },
  fill: { flex: 1 },
  noArt: { ...StyleSheet.absoluteFill, backgroundColor: p.placeholderBg, alignItems: 'center', justifyContent: 'center' },
  lyricsShade: { flex: 1, paddingBottom: 40, backgroundColor: 'rgba(0,0,0,0.75)' },
  topShade: { position: 'absolute', top: 0, left: 0, right: 0, height: 64 },
  topRow: { position: 'absolute', top: 12, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topIcons: { flexDirection: 'row', gap: 10 },
  overText: { fontSize: 13, fontWeight: '700', color: '#fff', minWidth: 48, textAlign: 'center' },
  bottomShade: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 48, paddingHorizontal: 8, paddingBottom: 10 },
  overInfo: { paddingHorizontal: 8 },
  shadow: { textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 6, color: '#fff' },
  choices: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  segments: { flexDirection: 'row', borderWidth: 1, borderColor: p.separator, borderRadius: 4, overflow: 'hidden' },
  segment: { paddingHorizontal: 14, paddingVertical: 3 },
  segmentOn: { backgroundColor: p.actionBg },
  segmentText: { fontSize: 13, fontWeight: '700', color: p.muted },
  segmentTextOn: { color: p.accent },
});
