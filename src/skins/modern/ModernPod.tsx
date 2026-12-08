import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { navStore, resetNav } from '../../core/nav';
import { mainMenu } from '../../core/pages';
import { useShortcuts } from '../../shortcuts/useShortcuts';
import { BodyShell } from '../ipod/BodyShell';
import { ClickWheel } from '../ipod/ClickWheel';
import { makeBodyTheme } from '../ipod/colors';
import { bodySwipe, onWheelTouch, swipeBack, TitleBar, wheelActions } from '../ipod/IPod';
import { CoverLayout } from '../ipod/NowPlayingView';
import { QuickMenu } from '../ipod/QuickMenu';
import { Glass } from '../ipod/glass';
import { ScreenStack } from '../ipod/ScreenStack';
import { ipodSettingsStore, loadIpodSettings } from '../ipod/settings';
import { usePalette } from '../ipod/theme';
import { useTiltSensor } from '../ipod/tilt';
import { Backdrop } from './Backdrop';

const BEZEL = 6;

/** A modern iPod: a large square display, where Now Playing is the cover itself, above the click wheel. */
export function ModernPod() {
  const insets = useSafeAreaInsets();
  const stack = navStore.use((s) => s.stack);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const theme = makeBodyTheme(ipodSettingsStore.use((s) => s.bodyColor));
  const round = ipodSettingsStore.use((s) => s.modernCorners) === 'round';
  const centered = ipodSettingsStore.use((s) => s.modernTitle) === 'center';
  const palette = usePalette();
  const glass = ipodSettingsStore.use((s) => s.modernGlass);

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
      <BodyShell />
      <StatusBar style={theme.statusBar} />
      <View style={styles.body} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {size.h > 0 && page ? (
          <CoverLayout.Provider value>
          <Glass.Provider value={glass}>
            <View {...swipeBack.panHandlers} style={[styles.bezel, !round && styles.classicBezel, { width: side, height: side }]}>
              <View style={[styles.screen, !round && styles.classicScreen, { backgroundColor: palette.bg }]}>
                {glass ? <Backdrop /> : null}
                {/* The cover fills Now Playing; the device switch is drawn on it. */}
                {page.kind === 'nowPlaying' ? null : <TitleBar title={page.title} device={false} centered={centered} />}
                <ScreenStack />
                <QuickMenu />
              </View>
            </View>
            <View style={styles.wheelArea} {...bodySwipe}>
              <View onTouchStart={onWheelTouch}>
                <ClickWheel size={wheel} actions={wheelActions} />
              </View>
            </View>
          </Glass.Provider>
          </CoverLayout.Provider>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 28 },
  body: { flex: 1 },
  bezel: { alignSelf: 'center', backgroundColor: '#050505', borderRadius: 22, padding: BEZEL },
  screen: { flex: 1, overflow: 'hidden', borderRadius: 22 - BEZEL },
  classicBezel: { borderRadius: 10 },
  classicScreen: { borderRadius: 0 },
  wheelArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
