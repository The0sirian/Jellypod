import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Track } from '../../api/types';
import { playAndShow } from '../../core/pages';
import { ACCENT, useMusicColors } from './theme';

/** Starts these songs. */
export function play(tracks: Track[], index = 0, shuffled = false) {
  if (tracks.length) playAndShow(tracks, index, shuffled).catch((e) => console.warn('[play]', e instanceof Error ? e.message : e));
}

export const playShuffled = (tracks: Track[]) => play(tracks, Math.floor(Math.random() * tracks.length), true);

export function PlayButtons({ onPlay, onShuffle }: { onPlay: () => void; onShuffle: () => void }) {
  const c = useMusicColors();
  const button = (icon: 'play' | 'shuffle', label: string, press: () => void) => (
    <Pressable onPress={press} style={({ pressed }) => [styles.button, { backgroundColor: c.fill, opacity: pressed ? 0.6 : 1 }]}>
      <Ionicons name={icon} size={18} color={ACCENT} />
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
  return <View style={styles.row}>{button('play', 'Play', onPlay)}{button('shuffle', 'Shuffle', onShuffle)}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 14, paddingHorizontal: 20, paddingVertical: 10 },
  button: { flex: 1, height: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  label: { color: ACCENT, fontSize: 17, fontWeight: '600' },
});
