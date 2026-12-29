import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { effectiveFavorite, favoriteStore, toggleFavorite } from '../../core/favorites';
import { deviceStore, speakerControls } from '../../core/devices';
import { formatTime } from '../../lib/store';
import { useShownDevice } from '../ipod/NowPlayingView';
import { SpeakerButton } from './SpeakerButton';
import { lyricsStore } from '../../lyrics/lyrics';
import { next, playerStore, previous, refreshVolume, togglePlay, sleepText } from '../../player/player';
import { AirPlayButton } from './AirPlayButton';
import { Cover } from './Cover';
import { showItemMenu } from './itemMenu';
import { Lyrics } from './Lyrics';
import { Queue } from './Queue';
import { Slider } from './Slider';
import { useTrackArt } from './useTrackArt';

/** Full screen player: the cover over a blurred copy of itself, progress, controls and the phone's volume. */
export function NowPlaying() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // The iPhone's player, or the chosen speaker's.
  const d = useShownDevice(true);
  const speaker = d.speaker;
  const track = d.track;
  const local = playerStore.use((s) => s.queue[s.index]);
  const localPlaying = playerStore.use((s) => s.playing);
  const sleeping = playerStore.use((s) => (s.sleep && !d.speaker ? sleepText(s.sleep) : ''));
  const speakerPlaying = deviceStore.use((s) => !!s.state?.playing);
  const playing = speaker ? speakerPlaying : localPlaying;
  const { position, duration, volume, error } = d;
  const favorite = favoriteStore.use(() => (local ? effectiveFavorite(local.id, local.favorite) : false));
  const localArt = useTrackArt(local, 800);
  const art = speaker ? d.art ?? null : localArt;
  const swipe = useRef(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const [panel, setPanel] = useState<'cover' | 'lyrics' | 'queue'>('cover');
  const lyricsTrack = lyricsStore.use((s) => s.trackId);
  const lines = lyricsStore.use((s) => s.lines);
  const lyrics = local && !speaker && lyricsTrack === local.id && lines?.length ? lines : null;
  // A song without lyrics shows its cover again.
  const shown = panel === 'lyrics' && !lyrics ? 'cover' : panel;

  // The side buttons change the phone's volume too, so it is read again while this is open.
  useEffect(() => {
    refreshVolume();
    const timer = setInterval(refreshVolume, 1000);
    return () => clearInterval(timer);
  }, []);

  // The queue was emptied (signing out): there is nothing to show.
  useEffect(() => { if (!track && router.canGoBack()) router.back(); }, [track]);

  if (!track) return <View style={styles.page} />;

  const at = scrub !== null ? scrub * duration : position;
  const toggleSpeaker = () => void (speaker ? speakerControls.playPause() : togglePlay());
  const coverSize = Math.min(width - 52, height * 0.45);
  const control = (icon: 'play-back' | 'play' | 'pause' | 'play-forward', label: string, size: number, press: () => unknown) => (
    <Pressable onPress={() => void press()} hitSlop={16} accessibilityLabel={label} style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
      <Ionicons name={icon} size={size} color="#ffffff" />
    </Pressable>
  );

  const toggle = (name: 'lyrics' | 'queue', icon: 'chatbox-ellipses-outline' | 'list', label: string, disabled = false) => (
    <Pressable
      onPress={() => setPanel(shown === name ? 'cover' : name)} disabled={disabled} accessibilityLabel={label}
      style={[styles.toggle, shown === name && styles.toggleOn, disabled && { opacity: 0.3 }]}
    >
      <Ionicons name={icon} size={24} color={DIM} />
    </Pressable>
  );

  const titleRow = (
    <View style={styles.titleRow}>
      <View style={styles.words}>
        <Text numberOfLines={1} style={styles.title}>{track.name}</Text>
        <Text numberOfLines={1} style={styles.artist}>{track.artist}</Text>
        {sleeping ? <Text style={styles.time}>Sleep {sleeping}</Text> : null}
      </View>
      {local && !speaker ? (
        <>
          <Pressable onPress={() => void toggleFavorite(local.id, local.favorite)} hitSlop={12} accessibilityLabel="Favourite">
            <Ionicons name={favorite ? 'star' : 'star-outline'} size={28} color="#ffffff" />
          </Pressable>
          <Pressable onPress={() => showItemMenu({ track: local })} hitSlop={12} accessibilityLabel="More">
            <Ionicons name="ellipsis-horizontal" size={26} color="#ffffff" />
          </Pressable>
        </>
      ) : null}
    </View>
  );

  return (
    <View style={styles.page} onTouchStart={(e) => { swipe.current = e.nativeEvent.pageY; }}
      onTouchEnd={(e) => {
        // A full screen has no handle to pull: a swipe down from the top closes it.
        if (swipe.current < insets.top + 160 && e.nativeEvent.pageY - swipe.current > 90) router.back();
      }}>
      <StatusBar style="light" />
      {art ? <Image source={{ uri: art }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={80} /> : null}
      <View style={[StyleSheet.absoluteFill, styles.shade]} />
      <View style={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
        {shown === 'queue' ? <View style={styles.queueHead}><Cover uri={art} size={88} radius={10} />{titleRow}</View> : null}
        <View style={[styles.main, shown === 'cover' && styles.coverArea]}>
          {shown === 'lyrics' && lyrics ? <Lyrics key={track.id} lines={lyrics} />
            : shown === 'queue' ? <Queue />
            : <Cover uri={art} size={coverSize} radius={12} />}
        </View>

        {shown === 'queue' ? null : titleRow}
        {error ? <Text numberOfLines={2} style={styles.time}>{error}</Text> : null}

        <View>
          <Slider
            label="Position" value={duration ? position / duration : 0}
            onChange={setScrub}
            onDone={(v) => { d.doSeek(v * duration); setScrub(null); }}
          />
          <View style={styles.times}>
            <Text style={styles.time}>{formatTime(at)}</Text>
            <Text style={styles.time}>−{formatTime(Math.floor(duration) - Math.floor(at))}</Text>
          </View>
        </View>

        <View style={styles.controls}>
          {control('play-back', 'Previous', 44, speaker ? speakerControls.previous : previous)}
          {control(playing ? 'pause' : 'play', playing ? 'Pause' : 'Play', 60, toggleSpeaker)}
          {control('play-forward', 'Next', 44, speaker ? speakerControls.next : next)}
        </View>

        <View style={styles.volume}>
          <Ionicons name="volume-low" size={18} color={DIM} />
          <View style={styles.words}>
            <Slider label="Volume" value={volume} onChange={d.doVolume} />
          </View>
          <Ionicons name="volume-high" size={18} color={DIM} />
        </View>

        <View style={styles.bottom}>
          {toggle('lyrics', 'chatbox-ellipses-outline', 'Lyrics', !lyrics || !!speaker)}
          <SpeakerButton color={DIM} />
          <View style={styles.airplay}><AirPlayButton /></View>
          {toggle('queue', 'list', 'Queue', !!speaker)}
        </View>
      </View>
    </View>
  );
}

const DIM = 'rgba(255,255,255,0.65)';

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#1c1c1e' },
  shade: { backgroundColor: 'rgba(0,0,0,0.4)' },
  content: { flex: 1, paddingHorizontal: 26, gap: 18 },
  queueHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  main: { flex: 1 },
  coverArea: { alignItems: 'center', justifyContent: 'center' },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  airplay: { width: 44, height: 44 },
  toggle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  toggleOn: { backgroundColor: 'rgba(255,255,255,0.2)' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  words: { flex: 1 },
  title: { color: '#ffffff', fontSize: 21, fontWeight: '700' },
  artist: { color: DIM, fontSize: 20 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: DIM, fontSize: 13, fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 20, paddingVertical: 14 },
  volume: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 4 },
});
