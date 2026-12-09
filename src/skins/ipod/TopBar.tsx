import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { GlassPane } from './glass';

/** Where the bar is: a black dot, a black bar, or the menus' glass bar. */
export type BarMode = 'dot' | 'black' | 'glass';

const DOT = 12;
const BAR = 24;
/** The same gap on the top and both sides. */
export const BAR_MARGIN = 5;

/** The one top bar of the Modern iPod's glass. Its `children` (the title bar) sit on it once it is open. */
export function TopBar({ mode, onDot, children }: { mode: BarMode; onDot: () => void; children: ReactNode }) {
  const [width, setWidth] = useState(0);
  const [grow] = useState(() => new Animated.Value(mode === 'dot' ? 0 : 1));
  const [black] = useState(() => new Animated.Value(mode === 'glass' ? 0 : 1));
  useEffect(() => {
    // Sizes can't use the native driver.
    Animated.spring(grow, { toValue: mode === 'dot' ? 0 : 1, useNativeDriver: false, bounciness: 6 }).start();
    Animated.timing(black, { toValue: mode === 'glass' ? 0 : 1, duration: 300, useNativeDriver: true }).start();
  }, [grow, black, mode]);
  const size = (from: number, to: number) => grow.interpolate({ inputRange: [0, 1], outputRange: [from, to], extrapolate: 'clamp' });

  return (
    <View style={styles.row} pointerEvents="box-none" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Animated.View style={[styles.bar, { width: size(DOT, width), height: size(DOT, BAR) }]}>
        {/* Siblings, not parents, of the glass: it can't be drawn under a see-through parent. */}
        <GlassPane />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.black, { opacity: black }]} />
        <Animated.View pointerEvents={mode === 'dot' ? 'none' : 'auto'} style={[styles.content, { width, opacity: grow }]}>{children}</Animated.View>
        {mode === 'dot' ? <Pressable style={StyleSheet.absoluteFill} onPress={onDot} hitSlop={14} accessibilityRole="button" accessibilityLabel="Show the title bar" /> : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginHorizontal: BAR_MARGIN, marginTop: BAR_MARGIN, alignItems: 'center' },
  bar: { borderRadius: BAR / 2, overflow: 'hidden', alignItems: 'center' },
  black: { backgroundColor: '#000' },
  content: { height: BAR, flexDirection: 'row' },
});
