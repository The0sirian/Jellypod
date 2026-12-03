import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { ProgressBar, RepeatIcon, ShuffleIcon } from './drawn';
import { MarqueeText } from './MarqueeText';
import { LyricsView } from './LyricsView';
import { lyricsStore } from '../../lyrics/lyrics';
import { settingsStore, updateSettings } from '../../core/settings';
import { useArtwork } from '../../components/useArtwork';
import { formatTime } from '../../lib/store';
import { playerStore, refreshVolume, seek, setVolume } from '../../player/player';
import { registerInput } from '../../core/nav';
import { deviceStore, refreshSpeakers, speakerControls, watchSpeaker } from '../../core/devices';
import { speakerPosition } from '../../core/speakerState';
import { usePalette, useThemedStyles, type Palette } from './theme';

type Mode = 'progress' | 'volume' | 'scrub';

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
export function NowPlayingView({ active }: { active: boolean }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const { track, position, duration, volume, shuffle, repeat, counter, error, art, speaker, doSeek, doVolume } = useShownDevice(active);
  // Synced lyrics replace the cover and song info while on (Quick Settings > Lyrics), for songs that have them.
  const showLyrics = settingsStore.use((s) => s.showLyrics);
  const lyricsTrack = lyricsStore.use((s) => s.trackId);
  const lyrics = lyricsStore.use((s) => s.lines);
  const lyricsAvailable = !speaker && !!track && lyricsTrack === track.id && !!lyrics && lyrics.length > 0;
  const haveLyrics = showLyrics && lyricsAvailable;
  const lyricsOffset = settingsStore.use((s) => s.lyricsOffset);
  // Double tap anywhere on the screen opens (or closes) the lyrics, for songs that have them.
  const tap = useRef({ time: 0, x: 0, y: 0 });
  const onTouchStart = (e: GestureResponderEvent) => { tap.current.x = e.nativeEvent.pageX; tap.current.y = e.nativeEvent.pageY; };
  const onTouchEnd = (e: GestureResponderEvent) => {
    // A drag or a long press isn't a tap.
    if (Math.hypot(e.nativeEvent.pageX - tap.current.x, e.nativeEvent.pageY - tap.current.y) > 12) return;
    const now = Date.now();
    if (now - tap.current.time < DOUBLE_TAP_MS && lyricsAvailable) {
      tap.current.time = 0;
      updateSettings({ showLyrics: !showLyrics });
    } else {
      tap.current.time = now;
    }
  };

  const [mode, setMode] = useState<Mode>('progress');
  const [scrubPos, setScrubPos] = useState<number | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Latest values for the wheel handler, updated after each render (not during it).
  const state = useRef({ mode, scrubPos, position, duration, volume, speaker, doSeek, doVolume });
  useLayoutEffect(() => { state.current = { mode, scrubPos, position, duration, volume, speaker, doSeek, doVolume }; });

  const backToProgressLater = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { setMode('progress'); setScrubPos(null); }, OVERLAY_MS);
  };

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  useEffect(() => {
    if (!active) return;
    registerInput({
      scroll: (d) => {
        const s = state.current;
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
        if (state.current.mode === 'scrub') { setMode('progress'); setScrubPos(null); return; }
        setMode('scrub');
        backToProgressLater();
      },
    });
    return () => registerInput(null);
  }, [active]);

  if (!track) {
    return <View style={styles.empty}><Text style={styles.muted}>{speaker && !error ? 'Loading…' : error ?? 'Nothing playing'}</Text></View>;
  }

  const shown = scrubPos ?? position;
  const fraction = mode === 'volume' ? volume : duration ? Math.min(1, shown / duration) : 0;
  // Cover takes about half the width, but never more than the space above the bar row.
  const cover = Math.min(box.w * 0.5, (box.h - BAR_ROW - BOTTOM_GAP - 4) / (1 + REFLECTION + TILT_ROOM * 2));
  // The tilted cover's near edge grows a little in perspective; this margin keeps it from being clipped.
  const room = cover * TILT_ROOM;

  return (
    <View style={styles.container} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <View style={[styles.status, haveLyrics && { opacity: 0 }]}>
        {/* Always shown, dimmed when off. */}
        <ShuffleIcon height={STATUS_ICON} color={shuffle ? palette.iconOn : palette.iconOff} />
        <RepeatIcon height={STATUS_ICON} one={repeat === 'one'} color={repeat === 'off' ? palette.iconOff : palette.iconOn} />
      </View>

      {haveLyrics && lyrics ? (
        <LyricsView lines={lyrics} position={shown} lead={lyricsOffset} onSeek={doSeek} />
      ) : (
      <View style={styles.main}>
        {box.w > 0 ? (
          // The tilt lives inside its own clipped box, so any iOS 3D layering stays within the cover area.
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

        {/* Level with the upper part of the cover rather than centred, like the original. */}
        <View style={[styles.info, { marginTop: room + cover * INFO_TOP }]}>
          <MarqueeText style={styles.title}>{track.name}</MarqueeText>
          <MarqueeText style={styles.line}>{track.artist}</MarqueeText>
          <MarqueeText style={styles.line}>{track.albumName}</MarqueeText>
          <Text style={styles.counter}>{counter}</Text>
          {error ? <Text numberOfLines={2} style={styles.error}>{error}</Text> : null}
        </View>
      </View>
      )}

      <View style={styles.barRow}>
        {mode === 'volume' ? (
          <Ionicons name="volume-low" size={14} color={palette.muted} style={styles.timeLeft} />
        ) : (
          <Text style={[styles.time, styles.timeLeft]}>{formatTime(shown)}</Text>
        )}
        <ProgressBar fraction={fraction} knob={mode === 'scrub'} style={styles.bar} />
        {mode === 'volume' ? (
          <Ionicons name="volume-high" size={14} color={palette.muted} style={styles.timeRight} />
        ) : (
          <Text style={[styles.time, styles.timeRight]}>-{formatTime(Math.floor(duration) - Math.floor(shown))}</Text>
        )}
      </View>
    </View>
  );
}

/** What Now Playing draws: the iPhone's player, or the selected speaker's. */
function useShownDevice(active: boolean) {
  const local = playerStore.use((s) => s.queue[s.index]);
  const localPosition = playerStore.use((s) => s.position);
  const localDuration = playerStore.use((s) => s.duration);
  const localVolume = playerStore.use((s) => s.volume);
  const shuffle = playerStore.use((s) => s.shuffle);
  const repeat = playerStore.use((s) => s.repeat);
  const localCounter = playerStore.use((s) => (s.queue.length ? `${s.index + 1} of ${s.queue.length}` : ''));
  const localError = playerStore.use((s) => s.error);
  const localArt = useArtwork(local?.imageItemId, local?.albumId, 500);
  const speaker = deviceStore.use((s) => s.speaker);
  const state = deviceStore.use((s) => s.state);
  const [now, setNow] = useState(() => Date.now());
  const id = speaker?.player_id;

  // The list for tapping the title, and the speaker's state while it is on screen.
  useEffect(() => { if (active) void refreshSpeakers(); }, [active]);
  useEffect(() => (active && id ? watchSpeaker(id) : undefined), [active, id]);
  // The bar moves on between two readings.
  useEffect(() => {
    if (!active || !id) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [active, id]);

  if (!speaker) {
    return {
      speaker, track: local && { id: local.id, name: local.name, artist: local.artist, albumName: local.albumName },
      position: localPosition, duration: localDuration, volume: localVolume, shuffle, repeat, counter: localCounter,
      error: localError, art: localArt, doSeek: (s: number) => void seek(s), doVolume: setVolume,
    };
  }
  return {
    speaker, track: state?.title ? { id: '', name: state.title, artist: state.artist, albumName: state.album } : undefined,
    position: state ? speakerPosition(state, now) : 0, duration: state?.duration ?? 0, volume: state?.volume ?? 0,
    shuffle: !!state?.shuffle, repeat: state?.repeat ?? 'off', counter: '', error: state && !state.title ? 'Nothing playing' : null,
    art: state?.image ?? undefined, doSeek: speakerControls.seek, doVolume: speakerControls.setVolume,
  };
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
/** Two taps within this many milliseconds are a double tap. */
const DOUBLE_TAP_MS = 320;
/** Cover turned slightly away on its right edge, like the original. */
const TILT_DEG = 18;
const REFLECTION = 0.22;
/** Margin around the tilted cover, as a fraction of its size. */
const TILT_ROOM = 0.05;
const STATUS_ICON = 14;
/** Where the song info starts, as a fraction of the cover height from its top. */
const INFO_TOP = 0.14;
/** Space between the bar row and the bottom of the screen. */
const BOTTOM_GAP = 12;

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg, paddingHorizontal: 10, paddingTop: 8, paddingBottom: BOTTOM_GAP },
  empty: { flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center' },
  muted: { color: p.muted },
  status: { position: 'absolute', top: 4, right: 8, flexDirection: 'row', gap: 4 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  info: { flex: 1 },
  title: { fontSize: 18, fontWeight: '700', color: p.strong },
  line: { fontSize: 13, fontWeight: '600', color: p.muted, marginTop: 3 },
  counter: { fontSize: 13, fontWeight: '600', color: p.faint, marginTop: 14 },
  error: { fontSize: 11, color: p.error, marginTop: 4 },
  // Extra inset so the times don't sit against the screen edge.
  barRow: { height: BAR_ROW, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  time: { fontSize: 13, fontWeight: '700', color: p.strong },
  timeLeft: { width: 44 },
  timeRight: { width: 50, textAlign: 'right' },
  bar: { flex: 1, marginHorizontal: 6 },
});
