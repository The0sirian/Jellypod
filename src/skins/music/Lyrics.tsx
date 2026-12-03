import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LyricLine } from '../../api/lyrics';
import { settingsStore } from '../../core/settings';
import { playerStore, seek } from '../../player/player';

/** The lyrics, following the song; tapping a line jumps to it. */
export function Lyrics({ lines }: { lines: LyricLine[] }) {
  const position = playerStore.use((s) => s.position);
  const lead = settingsStore.use((s) => s.lyricsOffset);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [tops] = useState<number[]>(() => []);
  const [height, setHeight] = useState(0);

  let current = -1;
  for (let i = 0; i < lines.length && lines[i].time <= position + lead; i++) current = i;

  useEffect(() => {
    scroll.current?.scrollTo({ y: Math.max(0, (tops[current] ?? 0) - height / 3), animated: true });
  }, [current, height, tops]);

  return (
    <View style={styles.box} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false}>
        {lines.map((line, i) => (
          <Pressable key={i} onPress={() => void seek(line.time)} onLayout={(e) => { tops[i] = e.nativeEvent.layout.y; }}>
            <Text style={[styles.line, i === current && styles.current]}>{line.text || '♪'}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1 },
  line: { color: 'rgba(255,255,255,0.4)', fontSize: 26, fontWeight: '700', paddingVertical: 8 },
  current: { color: '#ffffff' },
});
