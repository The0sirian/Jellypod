import { useAudioPlayer, useAudioSampleListener } from 'expo-audio';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { authHeaders, streamUrl } from '../../api/urls';
import { getCurrent } from '../../auth/SessionContext';
import { registerInput } from '../../core/nav';
import { localTrackUri } from '../../downloads/manager';
import { pauseMain, playerStore } from '../../player/player';
import { useThemedStyles, type Palette } from './theme';

const BARS = 24;

/**
 * Experiment: can the app see the sound it plays? The app's own player is paused and the current song plays on a
 * second one that hands out samples. The bars are loudness over consecutive slices of each sample, not frequencies.
 */
export function VisualiserView({ active }: { active: boolean }) {
  const { styles } = useThemedStyles(makeStyles);
  const [{ track, position }] = useState(() => {
    const { queue, index, position: at } = playerStore.get();
    return { track: queue[index], position: at };
  });
  const [source] = useState(() => {
    if (!track) return null;
    const local = localTrackUri(track.id);
    const { session } = getCurrent();
    return local ? { uri: local } : session ? { uri: streamUrl(session, track.id), headers: authHeaders(session) } : null;
  });
  const player = useAudioPlayer(source);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0));
  const [samples, setSamples] = useState(0);

  useAudioSampleListener(player, (sample) => {
    const frames = sample.channels[0]?.frames ?? [];
    const size = Math.floor(frames.length / BARS);
    if (!size) return;
    setSamples((n) => n + 1);
    setLevels((old) => old.map((was, i) => {
      let sum = 0;
      for (let k = i * size; k < (i + 1) * size; k++) sum += frames[k] * frames[k];
      const now = Math.min(1, Math.sqrt(sum / size) * 2.5);
      // Rises at once, falls gently.
      return Math.max(now, was * 0.85);
    }));
  });

  useEffect(() => {
    pauseMain();
    void player.seekTo(position).catch(() => {});
    player.play();
  }, [player, position]);

  useEffect(() => {
    if (!active) return;
    registerInput({ scroll: () => {}, select: () => (player.playing ? player.pause() : player.play()) });
    return () => registerInput(null);
  }, [active, player]);

  return (
    <View style={styles.container}>
      <View style={styles.bars}>
        {levels.map((v, i) => <View key={i} style={[styles.bar, { height: `${Math.max(2, v * 100)}%` }]} />)}
      </View>
      <Text style={styles.note}>
        {!track ? 'Play a song first' : !player.isAudioSamplingSupported ? 'Sampling is not supported' : `${track.name} · ${samples} samples`}
      </Text>
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg, padding: 8 },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  bar: { flex: 1, backgroundColor: p.accent },
  note: { textAlign: 'center', fontSize: 12, fontWeight: '700', color: p.muted, marginTop: 6 },
});
