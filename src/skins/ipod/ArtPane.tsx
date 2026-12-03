import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Animated, AppState, Easing, StyleSheet, View } from 'react-native';
import { useArtwork } from '../../components/useArtwork';
import { settingsStore } from '../../core/settings';
import { usePalette } from './theme';

/** The cover is drawn this much larger than the pane, which leaves room for it to drift without showing edges. */
const OVERSCAN = 1.3;
/** One full drift in each direction takes this long (different per axis, so the path never quite repeats). */
const DRIFT_X_MS = 17000;
const DRIFT_Y_MS = 23000;

/** A slow back-and-forth drift, 0 to 1 and back. */
function useDrift(duration: number, restartKey: string) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const ease = Easing.inOut(Easing.sin);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, { toValue: 1, duration, easing: ease, useNativeDriver: true }),
        Animated.timing(value, { toValue: 0, duration, easing: ease, useNativeDriver: true }),
      ]),
    );
    loop.start();
    // iOS drops native animations while the app is in the background: start again on the way back.
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') { loop.reset(); loop.start(); } });
    return () => { subscription.remove(); loop.stop(); };
  }, [value, duration, restartKey]);
  return value;
}

/**
 * Right half of the main and Music menus: the last played album's cover, slowly floating across the pane
 * like on the original. Without a cover (nothing played yet) it shows a grey placeholder.
 */
export function ArtPane() {
  const last = settingsStore.use((s) => s.lastCover);
  const uri = useArtwork(last?.imageItemId, last?.albumId, 700);
  const palette = usePalette();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const driftX = useDrift(DRIFT_X_MS, uri ?? '');
  const driftY = useDrift(DRIFT_Y_MS, uri ?? '');

  // The overscan margin is how far it can move in each direction without showing an edge.
  const maxX = (size.w * (OVERSCAN - 1)) / 2;
  const maxY = (size.h * (OVERSCAN - 1)) / 2;
  const translateX = driftX.interpolate({ inputRange: [0, 1], outputRange: [-maxX, maxX] });
  const translateY = driftY.interpolate({ inputRange: [0, 1], outputRange: [maxY, -maxY] });

  return (
    <View style={[styles.pane, { backgroundColor: palette.placeholderBg }]} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {uri ? (
        <Animated.View style={[styles.fill, { transform: [{ translateX }, { translateY }, { scale: OVERSCAN }] }]}>
          <Image source={{ uri }} style={styles.fill} contentFit="cover" transition={300} />
        </Animated.View>
      ) : (
        <View style={styles.placeholder}><Ionicons name="musical-notes" size={44} color={palette.placeholderIcon} /></View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pane: { flex: 1, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
