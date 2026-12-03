import { Ionicons } from '@expo/vector-icons';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { moveInQueue, playerStore, playQueueIndex, removeFromQueue, setRepeat, setShuffle, type RepeatMode } from '../../player/player';

const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { all: 'one', one: 'off', off: 'all' };

/** What comes after the playing song, with shuffle and repeat. */
export function Queue() {
  const queue = playerStore.use((s) => s.queue);
  const index = playerStore.use((s) => s.index);
  const shuffle = playerStore.use((s) => s.shuffle);
  const repeat = playerStore.use((s) => s.repeat);

  const button = (icon: keyof typeof Ionicons.glyphMap, label: string, press: () => unknown, disabled = false) => (
    <Pressable onPress={() => void press()} disabled={disabled} hitSlop={8} accessibilityLabel={label} style={{ opacity: disabled ? 0.25 : 1 }}>
      <Ionicons name={icon} size={20} color="#ffffff" />
    </Pressable>
  );
  const mode = (on: boolean, label: string, press: () => void) => (
    <Pressable onPress={press} style={[styles.mode, on && styles.modeOn]}>
      <Text style={[styles.modeText, on && styles.modeTextOn]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.box}>
      <View style={styles.modes}>
        {mode(shuffle, 'Shuffle', () => setShuffle(!shuffle))}
        {mode(repeat !== 'off', repeat === 'one' ? 'Repeat One' : 'Repeat', () => setRepeat(NEXT_REPEAT[repeat]))}
      </View>
      <Text style={styles.heading}>Up Next</Text>
      <FlatList
        data={queue.slice(index + 1)}
        keyExtractor={(t, i) => `${t.id}-${i}`}
        ListEmptyComponent={<Text style={styles.artist}>Nothing more queued</Text>}
        renderItem={({ item, index: i }) => {
          const at = index + 1 + i;
          return (
            <View style={styles.row}>
              <Pressable style={styles.words} onPress={() => void playQueueIndex(at)}>
                <Text numberOfLines={1} style={styles.title}>{item.name}</Text>
                <Text numberOfLines={1} style={styles.artist}>{item.artist}</Text>
              </Pressable>
              {button('chevron-up', 'Move up', () => moveInQueue(at, -1), i === 0)}
              {button('chevron-down', 'Move down', () => moveInQueue(at, 1), at === queue.length - 1)}
              {button('close', 'Remove', () => removeFromQueue(at))}
            </View>
          );
        }}
      />
    </View>
  );
}

const DIM = 'rgba(255,255,255,0.65)';

const styles = StyleSheet.create({
  box: { flex: 1, gap: 10 },
  modes: { flexDirection: 'row', gap: 12 },
  mode: { flex: 1, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.15)' },
  modeOn: { backgroundColor: '#ffffff' },
  modeText: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  modeTextOn: { color: '#000000' },
  heading: { color: '#ffffff', fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 52 },
  words: { flex: 1 },
  title: { color: '#ffffff', fontSize: 16 },
  artist: { color: DIM, fontSize: 14 },
});
