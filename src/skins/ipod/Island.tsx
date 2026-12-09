import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { GlassPane } from './glass';

const CLOSED = { width: 64, height: 18 };
const OPEN_HEIGHT = 30;

/**
 * Now Playing's title bar tucked into a black island at the top of the display. `open` grows it into a glass bar with
 * `children` on it; tapping the closed island opens it too.
 */
export function Island({ open, onOpen, children }: { open: boolean; onOpen: () => void; children: ReactNode }) {
  const [width, setWidth] = useState(0);
  const [grow] = useState(() => new Animated.Value(0));
  useEffect(() => {
    // Sizes can't be animated by the native driver.
    Animated.spring(grow, { toValue: open ? 1 : 0, useNativeDriver: false, bounciness: 6 }).start();
  }, [grow, open]);
  const size = (from: number, to: number) => grow.interpolate({ inputRange: [0, 1], outputRange: [from, to] });

  return (
    <View style={styles.row} pointerEvents="box-none" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Animated.View style={[styles.island, { width: size(CLOSED.width, Math.max(CLOSED.width, width)), height: size(CLOSED.height, OPEN_HEIGHT) }]}>
        {/* Siblings, not parents, of the glass: it can't be drawn under a see-through parent. */}
        <GlassPane />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.black, { opacity: size(1, 0) }]} />
        {open ? <Animated.View style={[styles.content, { opacity: grow }]}>{children}</Animated.View>
          : <Pressable style={StyleSheet.absoluteFill} onPress={onOpen} hitSlop={12} accessibilityRole="button" accessibilityLabel="Show the title bar" />}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { position: 'absolute', left: 8, right: 8, top: 6, alignItems: 'center' },
  island: { borderRadius: OPEN_HEIGHT / 2, overflow: 'hidden' },
  black: { backgroundColor: '#000' },
  content: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
});
