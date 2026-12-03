import { useBatteryLevel } from 'expo-battery';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Image, PanResponder, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Battery, PauseIcon, PlayIcon, TitleBarBackground } from './drawn';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { next, playerStore, previous, togglePlay } from '../../player/player';
import { ClickWheel, type WheelActions } from './ClickWheel';
import { counterStore, input, navStore, openQuickMenu, pop, push, resetNav } from '../../core/nav';
import { QuickMenu, canOpenQuickMenu } from './QuickMenu';
import { ScreenStack } from './ScreenStack';
import { mainMenu, nowPlayingPage } from '../../core/pages';
import { loadSettings, settingsStore } from '../../core/settings';
import { paramsOfLink, runShortcut, shortcutStore } from '../../shortcuts/shortcuts';
import { onSiriLink } from '../../player/nativeGapless';
import { makeBodyTheme } from './colors';
import { ipodSettingsStore, loadIpodSettings } from './settings';
import { usePalette } from './theme';

/** Neutral grain tile (scripts/make-texture.ps1); @2x only, so a grain is 1.5 device pixels on 3x phones. */
const TEXTURE = require('../../../assets/ipod/body-texture.png');

const wheelActions: WheelActions = {
  scroll: input.scroll,
  select: input.select,
  menu: input.menu,
  // Only opens where the current screen has quick settings.
  longSelect: () => { if (canOpenQuickMenu()) openQuickMenu(); },
  // Hold MENU: straight to Now Playing from anywhere; hold it again there to go back to where you were.
  nowPlaying: () => {
    const { stack } = navStore.get();
    const top = stack[stack.length - 1];
    // In the Music Quiz, holding MENU is a back request (the game pauses and asks to quit), not Now Playing.
    if (top?.kind === 'quiz') input.menu();
    else if (top?.kind === 'nowPlaying') pop();
    else push(nowPlayingPage);
  },
  playPause: togglePlay,
  // The left and right buttons change a highlighted setting when there is one (Settings rows, the quick menu);
  // otherwise they skip tracks.
  prev: () => { if (!input.adjust(-1)) void previous(); },
  next: () => { if (!input.adjust(1)) void next(); },
};

/** A swipe that starts this close to the left edge of the phone and moves right is the same as pressing MENU. */
const EDGE_PX = 45;
const swipeBack = PanResponder.create({
  // (x0 isn't set yet while deciding: where the finger started is its position now minus how far it moved.)
  onMoveShouldSetPanResponderCapture: (_e, g) => g.moveX - g.dx < EDGE_PX && g.dx > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
  onPanResponderRelease: (_e, g) => { if (g.dx > 60 || g.vx > 0.5) input.menu(); },
});

function TitleBar({ title }: { title: string }) {
  const playing = playerStore.use((s) => s.playing);
  const hasTrack = playerStore.use((s) => s.index >= 0);
  const battery = useBatteryLevel();
  const level = battery >= 0 ? battery : 1;
  const counter = counterStore.use((s) => s.text);
  const palette = usePalette();

  return (
    <View style={[styles.titleBar, { borderBottomColor: palette.titleBorder }]}>
      <TitleBarBackground />
      <Text numberOfLines={1} style={[styles.title, { color: palette.titleText }]}>{title}</Text>
      {/* Which item of the list is highlighted, e.g. "12 / 340". */}
      {counter ? <Text numberOfLines={1} style={[styles.counter, { color: palette.titleText }]}>{counter}</Text> : null}
      <View style={styles.titleIcons}>
        {hasTrack ? (playing ? <PlayIcon size={12} /> : <PauseIcon size={12} />) : null}
        <Battery level={level} height={12} />
      </View>
    </View>
  );
}

export function IPod() {
  const insets = useSafeAreaInsets();
  const stack = navStore.use((s) => s.stack);
  const theme = makeBodyTheme(ipodSettingsStore.use((s) => s.bodyColor));
  const palette = usePalette();
  const { width: winW, height: winH } = useWindowDimensions();
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    // Saved settings first; the player then starts with the saved repeat mode.
    void loadIpodSettings();
    void loadSettings().then(() => playerStore.set({ repeat: settingsStore.get().repeat }));
    resetNav(mainMenu);
  }, []);

  // Siri actions of the standalone build arrive through the native module.
  useEffect(() => onSiriLink((url) => shortcutStore.set({ request: paramsOfLink(url) })), []);

  // A Siri Shortcut link (jellypod://play?...) is played once this screen is up (after the reset above).
  const shortcut = shortcutStore.use((s) => s.request);
  useEffect(() => {
    if (!shortcut) return;
    shortcutStore.set({ request: null });
    runShortcut(shortcut).catch((e) => console.warn('[shortcut] failed:', e instanceof Error ? e.message : e));
  }, [shortcut]);

  const page = stack[stack.length - 1];
  // The display is 4:3 landscape (like a 320×240 screen) inside a thin bezel.
  const screenWidth = size.w;
  const screenHeight = (screenWidth - BEZEL * 2) * 0.75 + BEZEL * 2;
  const wheelSize = Math.min(size.w * 0.8, (size.h - screenHeight) * 0.85);

  return (
    <View {...swipeBack.panHandlers} style={[styles.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 8 }]}>
      {/* The body fills the whole phone, behind the status bar and home indicator too. */}
      <LinearGradient colors={theme.body} style={StyleSheet.absoluteFill} />
      {/* Fine grain over the body colour, tiled. Explicit pixel sizes: percentage/fill sizing
          is what made React Native's Image draw sprites at their native size before. */}
      <Image
        source={TEXTURE}
        resizeMode="repeat"
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, top: 0, width: winW, height: winH, opacity: theme.textureOpacity }}
      />
      <StatusBar style={theme.statusBar} />
      <View style={styles.body} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {size.h > 0 && page ? (
          <>
            <View style={[styles.screenBezel, { height: screenHeight }]}>
              <View style={[styles.screen, { backgroundColor: palette.bg }]}>
                <TitleBar title={page.title} />
                <ScreenStack />
                <QuickMenu />
              </View>
            </View>
            <View style={styles.wheelArea}>
              <ClickWheel size={wheelSize} actions={wheelActions} />
            </View>
          </>
        ) : null}
      </View>
    </View>
  );
}

/** Thickness of the black frame. With the frame's rounded corners, a thicker frame keeps the square display's corners clear of the curve. */
const BEZEL = 7;

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 18 },
  body: { flex: 1 },
  // Rounded black frame around a square display, like the original.
  screenBezel: { backgroundColor: '#111', borderRadius: 10, padding: BEZEL },
  screen: { flex: 1, overflow: 'hidden' },
  titleBar: { height: 22, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 7, borderBottomWidth: StyleSheet.hairlineWidth },
  // Left-aligned grey title, like the original.
  title: { flex: 1, fontWeight: '600', fontSize: 14 },
  counter: { fontSize: 12, fontWeight: '700', marginRight: 8 },
  titleIcons: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  wheelArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
