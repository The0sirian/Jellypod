import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { next, playerStore, togglePlay } from '../../player/player';
import { Cover } from './Cover';
import { useMusicColors } from './theme';
import { useTrackArt } from './useTrackArt';

/** Above the tab bar. iOS shows two copies (full and compact), so all its state comes from the player. */
export function MiniPlayer() {
  const c = useMusicColors();
  const compact = NativeTabs.BottomAccessory.usePlacement() === 'inline';
  const track = playerStore.use((s) => s.queue[s.index]);
  const playing = playerStore.use((s) => s.playing);
  const art = useTrackArt(track, 120);
  if (!track) return null;
  return (
    <Pressable onPress={() => router.navigate('/now-playing')} style={styles.bar}>
      <Cover uri={art} size={32} />
      <View style={styles.words}>
        <Text numberOfLines={1} style={[styles.title, { color: c.text }]}>{track.name}</Text>
        {compact ? null : <Text numberOfLines={1} style={[styles.artist, { color: c.muted }]}>{track.artist}</Text>}
      </View>
      <Pressable onPress={togglePlay} hitSlop={10} accessibilityLabel={playing ? 'Pause' : 'Play'}>
        <Ionicons name={playing ? 'pause' : 'play'} size={24} color={c.text} />
      </Pressable>
      {compact ? null : (
        <Pressable onPress={() => void next()} hitSlop={10} accessibilityLabel="Next">
          <Ionicons name="play-forward" size={24} color={c.text} />
        </Pressable>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 },
  words: { flex: 1 },
  title: { fontSize: 14, fontWeight: '600' },
  artist: { fontSize: 12 },
});
