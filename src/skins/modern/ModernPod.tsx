import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { navStore, resetNav } from '../../core/nav';
import { mainMenu } from '../../core/pages';
import { useShortcuts } from '../../shortcuts/useShortcuts';
import { ClickWheel } from '../ipod/ClickWheel';
import { bodySwipe, onWheelTouch, swipeBack, TitleBar, wheelActions } from '../ipod/IPod';
import { CoverLayout } from '../ipod/NowPlayingView';
import { QuickMenu } from '../ipod/QuickMenu';
import { ScreenStack } from '../ipod/ScreenStack';
import { loadIpodSettings } from '../ipod/settings';
import { darkPalette, PaletteOverride } from '../ipod/theme';
import { useTiltSensor } from '../ipod/tilt';

const WHEEL = {
  wheel: ['#34343a', '#28282c'] as [string, string], wheelBorder: '#4a4a50', label: '#d8d8dc',
  center: ['#3b3b40', '#313136'] as [string, string], centerBorder: '#151517', centerTextureOpacity: 0,
};
const BEZEL = 6;

/** A modern iPod: a large square display, where Now Playing is the cover itself, above the click wheel. */
export function ModernPod() {
  const insets = useSafeAreaInsets();
  const stack = navStore.use((s) => s.stack);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useTiltSensor();

  useEffect(() => {
    void loadIpodSettings();
    resetNav(mainMenu);
  }, []);

  // After the reset above, so what Siri starts stays on screen.
  useShortcuts();

  const page = stack[stack.length - 1];
  // Square, unless a short phone would leave the wheel too little room.
  const side = Math.min(size.w, size.h * 0.55);
  const wheel = Math.min(size.w * 0.88, (size.h - side) * 0.88);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 8 }]}>
      <LinearGradient colors={['#3a3a3f', '#1c1c1f']} style={StyleSheet.absoluteFill} />
      <StatusBar style="light" />
      <View style={styles.body} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {size.h > 0 && page ? (
          <PaletteOverride.Provider value={darkPalette}>
            <CoverLayout.Provider value>
              <View {...swipeBack.panHandlers} style={[styles.bezel, { width: side, height: side }]}>
                <View style={styles.screen}>
                  {/* The cover fills Now Playing; the device switch is drawn on it. */}
                  {page.kind === 'nowPlaying' ? null : <TitleBar title={page.title} device={false} />}
                  <ScreenStack />
                  <QuickMenu />
                </View>
              </View>
              <View style={styles.wheelArea} {...bodySwipe}>
                <View onTouchStart={onWheelTouch}>
                  <ClickWheel size={wheel} actions={wheelActions} colors={WHEEL} />
                </View>
              </View>
            </CoverLayout.Provider>
          </PaletteOverride.Provider>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 28 },
  body: { flex: 1 },
  bezel: { alignSelf: 'center', backgroundColor: '#050505', borderRadius: 22, padding: BEZEL },
  screen: { flex: 1, overflow: 'hidden', backgroundColor: '#000', borderRadius: 22 - BEZEL },
  wheelArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
