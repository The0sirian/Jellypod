import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { next, playerStore, previous, togglePlay } from '../../player/player';
import { Cover } from './Cover';
import { useMusicColors } from './theme';
import { useTrackArt } from './useTrackArt';

/** A first, plain version: the full screen comes in the next stage. */
export function NowPlaying() {
  const c = useMusicColors();
  const track = playerStore.use((s) => s.queue[s.index]);
  const playing = playerStore.use((s) => s.playing);
  const art = useTrackArt(track, 800);
  const button = (name: 'play-back' | 'play' | 'pause' | 'play-forward', label: string, press: () => unknown) => (
    <Pressable onPress={() => void press()} hitSlop={12} accessibilityLabel={label}>
      <Ionicons name={name} size={44} color={c.text} />
    </Pressable>
  );
  return (
    <View style={[styles.page, { backgroundColor: c.bg }]}>
      <Cover uri={art} size="85%" radius={12} />
      <Text numberOfLines={1} style={[styles.title, { color: c.text }]}>{track?.name ?? 'Nothing playing'}</Text>
      <Text numberOfLines={1} style={[styles.artist, { color: c.muted }]}>{track?.artist ?? ''}</Text>
      <View style={styles.buttons}>
        {button('play-back', 'Previous', previous)}
        {button(playing ? 'pause' : 'play', playing ? 'Pause' : 'Play', togglePlay)}
        {button('play-forward', 'Next', next)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  title: { fontSize: 22, fontWeight: '700', marginTop: 24 },
  artist: { fontSize: 18 },
  buttons: { flexDirection: 'row', gap: 56, marginTop: 40 },
});
