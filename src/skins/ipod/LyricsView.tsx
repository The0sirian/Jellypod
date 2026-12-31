import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LyricLine } from '../../api/lyrics';
import { useThemedStyles, type Palette } from './theme';

/** Height of a lyric line that fits on one row; a longer one wraps and is taller. */
const LINE_H = 38;
/**
 * Synced lyrics, like the original: the line being sung is blue and in the middle, the lines around it are grey
 * and fade out towards the top and bottom. The lines glide up as the song goes on; tapping one jumps to it.
 */
export function LyricsView({ lines, position, lead, onSeek }: { lines: LyricLine[]; position: number; lead: number; onSeek: (seconds: number) => void }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const [height, setHeight] = useState(0);
  const [offset] = useState(() => new Animated.Value(0));
  /** Where the middle of each line is, measured: wrapped lines make them uneven. */
  const [middles, setMiddles] = useState<number[]>([]);

  // The line being sung: the last one that has started.
  let current = -1;
  for (let i = 0; i < lines.length; i++) {
    // lead (the Lyrics Timing setting) lights a line up that many seconds before its timestamp.
    if (lines[i].time <= position + lead) current = i;
    else break;
  }

  // Slides the list so the current line sits in the middle (before the first line starts, the first line is there).
  const at = Math.max(current, 0);
  const target = height / 2 - (middles[at] ?? (at + 0.5) * LINE_H);
  useEffect(() => {
    Animated.timing(offset, { toValue: target, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [target, offset]);

  return (
    <View style={styles.box} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <Animated.View style={{ transform: [{ translateY: offset }] }}>
        {lines.map((line, i) => (
          <Pressable
            key={i}
            style={styles.line}
            onPress={() => onSeek(line.time)}
            onLayout={(e) => {
              const { y, height: h } = e.nativeEvent.layout;
              setMiddles((all) => Object.assign(all.slice(), { [i]: y + h / 2 }));
            }}>
            {/* An empty line is a pause in the singing. */}
            <Text style={[styles.text, i === current && styles.current]}>{line.text || '♪'}</Text>
          </Pressable>
        ))}
      </Animated.View>
      <LinearGradient pointerEvents="none" colors={[palette.bg, `${palette.bg}00`]} style={styles.fadeTop} />
      <LinearGradient pointerEvents="none" colors={[`${palette.bg}00`, palette.bg]} style={styles.fadeBottom} />
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  box: { flex: 1, overflow: 'hidden' },
  // The padding is the space between lyric lines; the rows of one wrapped line sit closer together.
  line: { paddingVertical: (LINE_H - 21) / 2, paddingHorizontal: 12 },
  text: { fontSize: 17, lineHeight: 21, fontWeight: '700', textAlign: 'center', color: p.dim },
  current: { color: p.accent },
  fadeTop: { position: 'absolute', left: 0, right: 0, top: 0, height: 44 },
  fadeBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 44 },
});
