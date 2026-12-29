import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { cycleDevice, deviceStore, setMemberVolume } from '../../core/devices';
import { speakersConfigured } from '../../core/musicAssistant';
import { openDevices, push, registerInput } from '../../core/nav';
import { searchPage } from '../../core/pages';
import { settingsStore, updateSettings } from '../../core/settings';
import { formatTime } from '../../lib/store';
import { lyricsStore } from '../../lyrics/lyrics';
import { playerStore, refreshVolume, sleepText } from '../../player/player';
import { IdleNowPlaying } from '../ipod/IdleNowPlaying';
import { LyricsView } from '../ipod/LyricsView';
import { useShownDevice } from '../ipod/NowPlayingView';
import { Cassette, CASSETTE } from './Cassette';

const ORANGE = '#ff9a1f';
const NEXT_REPEAT = { off: 'all', all: 'one', one: 'off' } as const;

/**
 * Now Playing as a cassette. Wheel: volume (all of a speaker group together); SELECT switches the wheel to seeking and
 * back. Swipe left or right for another player, down for the list, up for search. Double tap for lyrics.
 */
export function TapeNowPlaying({ active }: { active: boolean }) {
  const d = useShownDevice(active);
  const localPlaying = playerStore.use((s) => s.playing);
  const speakerPlaying = deviceStore.use((s) => !!s.state?.playing);
  const others = deviceStore.use((s) => s.state?.others ?? 0);
  const playing = d.speaker ? speakerPlaying : localPlaying;
  const sleeping = playerStore.use((s) => (s.sleep && !d.speaker ? sleepText(s.sleep) : ''));
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [seeking, setSeeking] = useState(false);
  const showLyrics = settingsStore.use((s) => s.showLyrics);
  const lyricsOffset = settingsStore.use((s) => s.lyricsOffset);
  const lyricsTrack = lyricsStore.use((s) => s.trackId);
  const lyrics = lyricsStore.use((s) => s.lines);
  const lyricsAvailable = !d.speaker && !!d.track && lyricsTrack === d.track.id && !!lyrics?.length;

  const latest = useRef({ ...d, others, seeking });
  useLayoutEffect(() => { latest.current = { ...d, others, seeking }; });

  const idle = !d.track && !d.speaker;
  useEffect(() => {
    if (!active || idle) return;
    registerInput({
      scroll: (step) => {
        const s = latest.current;
        if (s.seeking) {
          s.position = Math.max(0, Math.min(s.duration, s.position + step * 5));
          return s.doSeek(s.position);
        }
        // The first notch starts from where the phone's volume really is.
        if (!s.speaker) { refreshVolume(); s.volume = playerStore.get().volume; }
        const change = Math.sign(step) * Math.min(Math.abs(step), 4) * (s.speaker ? 0.01 : 0.05);
        s.volume = Math.max(0, Math.min(1, s.volume + change));
        if (s.speaker && s.others > 0) setMemberVolume(s.speaker.player_id, s.volume, false);
        else s.doVolume(s.volume);
      },
      select: () => setSeeking((on) => !on),
    });
    return () => registerInput(null);
  }, [active, idle]);

  const start = useRef({ x: 0, y: 0 });
  const lastTap = useRef(0);
  const touches = {
    onTouchStart: (e: GestureResponderEvent) => { start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; },
    onTouchEnd: (e: GestureResponderEvent) => {
      const dx = e.nativeEvent.pageX - start.current.x;
      const dy = e.nativeEvent.pageY - start.current.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        // From the left edge it is "back".
        if (start.current.x >= 70 && speakersConfigured()) cycleDevice(dx < 0 ? 1 : -1);
      } else if (Math.abs(dy) > 50) {
        if (showLyrics && lyricsAvailable) return;
        if (dy < 0) push(searchPage);
        else if (speakersConfigured()) openDevices();
      } else if (Math.hypot(dx, dy) < 12) {
        const now = Date.now();
        const double = now - lastTap.current < 320 && lyricsAvailable;
        lastTap.current = double ? 0 : now;
        if (double) updateSettings({ showLyrics: !showLyrics });
      }
    },
  };

  const fraction = d.duration ? Math.min(1, d.position / d.duration) : 0;
  // As wide as the screen, unless that leaves no room for the readouts below.
  const width = Math.min(box.w, ((box.h - READOUT) * CASSETTE.w) / CASSETTE.h);
  const barWidth = box.w - 20;

  return (
    <View style={styles.screen} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} {...touches}>
      <View style={styles.top}>
        {showLyrics && lyricsAvailable && lyrics ? <LyricsView lines={lyrics} position={d.position} lead={lyricsOffset} onSeek={d.doSeek} />
          : box.w > 0 ? (
            <Cassette width={width} art={d.art} title={d.track?.name ?? d.error ?? 'Nothing playing'}
              line={[d.track?.artist, d.track?.albumName].filter(Boolean).join(', ')} playing={playing && active} progress={fraction} />
          ) : null}
      </View>
      <View style={styles.bar} accessibilityLabel="Position"
        onStartShouldSetResponder={() => d.duration > 0}
        onResponderRelease={(e) => d.doSeek(Math.max(0, Math.min(1, e.nativeEvent.locationX / barWidth)) * d.duration)}>
        <View pointerEvents="none" style={styles.track}>
          <View style={[styles.played, { width: `${fraction * 100}%` }]} />
          <View style={[styles.head, { left: `${fraction * 100}%` }]} />
        </View>
      </View>
      <View style={styles.readout}>
        <View style={styles.time}>
          <Text style={styles.state}>{seeking ? 'SEEK' : sleeping ? `SLEEP ${sleeping.toUpperCase()}` : playing ? 'PLAYING' : 'PAUSED'}</Text>
          <Text style={styles.value}>{formatTime(d.position)}<Text style={styles.small}> {formatTime(d.duration)}</Text></Text>
        </View>
        <Pressable style={styles.column} onPress={() => d.doShuffle(!d.shuffle)} accessibilityRole="button" accessibilityLabel="Shuffle">
          <Text style={styles.name}>SHUFFLE</Text>
          <Text style={[styles.value, d.shuffle && styles.on]}>{d.shuffle ? 'ON' : 'OFF'}</Text>
        </Pressable>
        <Pressable style={styles.column} onPress={() => d.doRepeat(NEXT_REPEAT[d.repeat])} accessibilityRole="button" accessibilityLabel="Repeat">
          <Text style={styles.name}>REPEAT</Text>
          <Text style={[styles.value, d.repeat !== 'off' && styles.on]}>{d.repeat.toUpperCase()}</Text>
        </Pressable>
        <Pressable style={styles.speaker} onPress={() => { if (speakersConfigured()) openDevices(); }} accessibilityRole="button" accessibilityLabel="Devices">
          <Text style={styles.name}>SPEAKER</Text>
          <Text numberOfLines={1} style={styles.value}>{d.speaker ? `${d.speaker.name}${others ? ` +${others}` : ''}`.toUpperCase() : 'IPHONE'}</Text>
        </Pressable>
        <View style={styles.volume}>
          <Text style={styles.name}>VOL</Text>
          <Text style={styles.value}>{Math.round(d.volume * 100)}</Text>
        </View>
      </View>
      {idle ? <IdleNowPlaying active={active} /> : null}
    </View>
  );
}

const READOUT = 58;
const mono = { fontFamily: 'Menlo' } as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  top: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 18, marginHorizontal: 10, justifyContent: 'center' },
  track: { height: 2, backgroundColor: '#444' },
  played: { height: 2, backgroundColor: '#fff' },
  head: { position: 'absolute', top: -4, width: 3, height: 10, marginLeft: -1, backgroundColor: ORANGE },
  readout: { height: READOUT - 18, flexDirection: 'row', paddingHorizontal: 10, gap: 8 },
  time: { width: 96 },
  column: { width: 50 },
  speaker: { flex: 1 },
  volume: { width: 26, alignItems: 'flex-end' },
  state: { ...mono, fontSize: 9, color: ORANGE },
  name: { ...mono, fontSize: 9, color: '#8d8d8d' },
  value: { ...mono, fontSize: 13, color: '#fff', marginTop: 2 },
  small: { fontSize: 9, color: '#8d8d8d' },
  on: { color: ORANGE },
});
