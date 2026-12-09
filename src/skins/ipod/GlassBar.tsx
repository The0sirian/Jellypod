import { useEffect, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { GlassPane } from './glass';

/** Same height and rounding as the menus' glass title bar, so the two look like one bar. */
const BAR_HEIGHT = 24;

/** Now Playing's glass bar: it opens out of nothing at the top of the display when `open`, and closes back into nothing. */
export function GlassBar({ open, inset, children }: { open: boolean; inset: number; children: ReactNode }) {
  const [width, setWidth] = useState(0);
  const [grow] = useState(() => new Animated.Value(0));
  useEffect(() => {
    // Sizes can't be animated by the native driver.
    Animated.spring(grow, { toValue: open ? 1 : 0, useNativeDriver: false, bounciness: 6 }).start();
  }, [grow, open]);
  const size = (to: number) => grow.interpolate({ inputRange: [0, 1], outputRange: [0, to], extrapolate: 'clamp' });

  return (
    <View style={styles.row} pointerEvents="box-none" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Animated.View style={[styles.bar, { width: size(width), height: size(BAR_HEIGHT) }]} pointerEvents={open ? 'auto' : 'none'}>
        {/* A sibling, not a parent, of the glass: it can't be drawn under a see-through parent. */}
        <GlassPane style={styles.shape} />
        <Animated.View style={[styles.content, { width, paddingHorizontal: inset, opacity: grow }]}>{children}</Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { position: 'absolute', left: 8, right: 8, top: 6, alignItems: 'center' },
  bar: { borderRadius: BAR_HEIGHT / 2, overflow: 'hidden' },
  shape: { borderRadius: BAR_HEIGHT / 2 },
  content: { height: BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
