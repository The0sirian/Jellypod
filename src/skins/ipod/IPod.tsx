import { Ionicons } from '@expo/vector-icons';
import { useBatteryLevel } from 'expo-battery';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Image, Keyboard, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Battery, PauseIcon, PlayIcon, TitleBarBackground } from './drawn';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { next, playerStore, previous, seek, togglePlay } from '../../player/player';
import { BODY_TEXTURE, ClickWheel, type WheelActions } from './ClickWheel';
import { counterStore, input, navStore, closeQuickMenu, openDevices, openQuickMenu, pop, push, quickMenuStore, resetNav } from '../../core/nav';
import { BootScreen } from './BootScreen';
import { HoldScreen } from './HoldScreen';
import { HoldSwitch } from './HoldSwitch';
import { QuickMenu, canOpenQuickMenu } from './QuickMenu';
import { ScreenStack } from './ScreenStack';
import { mainMenu, nowPlayingPage, searchPage } from '../../core/pages';
import { deviceStore, speakerControls } from '../../core/devices';
import { maStore, speakersConfigured } from '../../core/musicAssistant';
import { speakerPosition } from '../../core/speakerState';
import { useShortcuts } from '../../shortcuts/useShortcuts';
import { makeBodyTheme } from './colors';
import { ipodSettingsStore, loadIpodSettings } from './settings';
import { usePalette } from './theme';
import { useTiltSensor } from './tilt';

/** Whether the wheel's playback buttons are for a speaker. */
const onSpeaker = () => !!deviceStore.get().speaker;

const toggleDevices = () => (quickMenuStore.get().devices ? closeQuickMenu() : openDevices());

/** Where the held arrow has got to: kept here because the player reports its position a little late. */
let scrubAt = 0;

function scrub(dir: 1 | -1, repeat: number) {
  const speaker = onSpeaker() ? deviceStore.get().state : null;
  if (onSpeaker() && !speaker) return;
  const { position, duration: localDuration, index } = playerStore.get();
  if (!speaker && index < 0) return;
  const duration = speaker ? speaker.duration : localDuration;
  if (repeat === 0) scrubAt = speaker ? speakerPosition(speaker, Date.now()) : position;
  // Five seconds a step, faster after three seconds of holding. Stops short of the end so it doesn't skip.
  const target = scrubAt + dir * (repeat < 15 ? 5 : 15);
  scrubAt = Math.max(0, duration ? Math.min(duration - 1, target) : target);
  if (speaker) speakerControls.seek(scrubAt);
  else void seek(scrubAt);
}

const wheelActions: WheelActions = {
  scrub,
  search: () => {
    const { stack } = navStore.get();
    // In the Music Quiz, holding MENU is a back request (the game pauses and asks to quit), not search.
    const kind = stack[stack.length - 1]?.kind;
    if (kind === 'quiz') return input.menu();
    // A slip of the thumb mustn't end a game.
    if (kind === 'brick' || kind === 'snake' || kind === 'solitaire' || kind === 'sudoku') return void input.pauseMenu();
    closeQuickMenu();
    push(searchPage);
  },
  scroll: input.scroll,
  select: input.select,
  menu: input.menu,
  // Only opens where the current screen has quick settings.
  longSelect: () => { if (!input.pauseMenu() && canOpenQuickMenu()) openQuickMenu(); },
  // Hold play/pause: straight to Now Playing from anywhere. Hold it there for the device list (without Music Assistant: back).
  nowPlaying: () => {
    const { stack } = navStore.get();
    const top = stack[stack.length - 1];
    // Not in the middle of a quiz.
    if (top?.kind === 'quiz' || top?.kind === 'brick' || top?.kind === 'snake' || top?.kind === 'solitaire' || top?.kind === 'sudoku') return;
    if (top?.kind === 'nowPlaying') {
      if (speakersConfigured()) toggleDevices();
      else pop();
    }
    else push(nowPlayingPage);
  },
  playPause: () => { if (!input.playPause()) void (onSpeaker() ? speakerControls.playPause() : togglePlay()); },
  // The left and right buttons change a highlighted setting when there is one (Settings rows, the quick menu);
  // otherwise they skip tracks.
  prev: () => { if (!input.adjust(-1)) void (onSpeaker() ? speakerControls.previous() : previous()); },
  next: () => { if (!input.adjust(1)) void (onSpeaker() ? speakerControls.next() : next()); },
};

/**
 * A swipe that starts near the left edge of the iPod's screen and moves right is the same as pressing MENU. Only the
 * screen listens, not the body or the wheel. EDGE_PX is measured from the phone's edge (the screen starts 25 in).
 */
const EDGE_PX = 70;
const swipeBack = PanResponder.create({
  // (x0 isn't set yet while deciding: where the finger started is its position now minus how far it moved.)
  onMoveShouldSetPanResponderCapture: (_e, g) => g.moveX - g.dx < EDGE_PX && g.dx > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
  onPanResponderRelease: (_e, g) => { if (g.dx > 60 || g.vx > 0.5) input.menu(); },
});

function TitleBar({ title, device, locked }: { title: string; device: boolean; locked: boolean }) {
  // On Now Playing with Music Assistant set up, the title is the device shown; tapping it opens the list.
  maStore.use((s) => s.token);
  const speaker = deviceStore.use((s) => s.speaker);
  const speakerState = deviceStore.use((s) => s.state);
  const name = speaker && `${speaker.name}${speakerState?.others ? ` +${speakerState.others}` : ''}`;
  const switcher = device && speakersConfigured();
  const localPlaying = playerStore.use((s) => s.playing);
  const localTrack = playerStore.use((s) => s.index >= 0);
  const playing = speaker ? !!speakerState?.playing : localPlaying;
  const hasTrack = speaker ? !!speakerState?.title : localTrack;
  const battery = useBatteryLevel();
  const level = battery >= 0 ? battery : 1;
  const counter = counterStore.use((s) => s.text);
  const palette = usePalette();

  return (
    <View style={[styles.titleBar, { borderBottomColor: palette.titleBorder }]}>
      <TitleBarBackground />
      {switcher ? (
        <Pressable style={styles.switcher} onPress={toggleDevices} hitSlop={8} accessibilityRole="button" accessibilityLabel="Devices">
          {/* The icon says this isn't the iPhone playing. */}
          {speaker ? <Ionicons name="volume-medium" size={14} color={palette.titleText} style={styles.speakerIcon} /> : null}
          <Text numberOfLines={1} style={[styles.title, { color: palette.titleText }]}>{name ?? 'iPhone'}</Text>
        </Pressable>
      ) : (
        <Text numberOfLines={1} style={[styles.title, { color: palette.titleText }]}>{name ? `${title} - ${name}` : title}</Text>
      )}
      {/* Which item of the list is highlighted, e.g. "12 / 340". */}
      {counter ? <Text numberOfLines={1} style={[styles.counter, { color: palette.titleText }]}>{counter}</Text> : null}
      <View style={styles.titleIcons}>
        {locked ? <Ionicons name="lock-closed" size={12} color={palette.titleText} accessibilityLabel="Hold is on" /> : null}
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
  const textureStrength = ipodSettingsStore.use((s) => s.textureStrength);
  const { width: winW, height: winH } = useWindowDimensions();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [held, setHeld] = useState(false);
  // Swallows every touch while Hold is on. The lock screen and headphone buttons still work.
  const blocker = held ? <View style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true} /> : null;

  useTiltSensor();

  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const subs = [Keyboard.addListener('keyboardDidShow', () => setTyping(true)), Keyboard.addListener('keyboardDidHide', () => setTyping(false))];
    return () => subs.forEach((s) => s.remove());
  }, []);

  useEffect(() => {
    void loadIpodSettings();
    resetNav(mainMenu);
  }, []);

  // After the reset above, so what Siri starts stays on screen.
  useShortcuts();

  const page = stack[stack.length - 1];
  // The display is 4:3 landscape (like a 320×240 screen) inside a thin bezel.
  const screenWidth = size.w;
  const screenHeight = (screenWidth - BEZEL * 2) * 0.75 + BEZEL * 2;
  const wheelSize = Math.min(size.w * 0.8, (size.h - screenHeight) * 0.85);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 8 }]}>
      {/* The body fills the whole phone, behind the status bar and home indicator too. */}
      <LinearGradient colors={theme.body} style={StyleSheet.absoluteFill} />
      {/* Fine grain over the body colour, tiled. Explicit pixel sizes: percentage/fill sizing
          is what made React Native's Image draw sprites at their native size before. */}
      <Image
        source={BODY_TEXTURE}
        resizeMode="repeat"
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, top: 0, width: winW, height: winH, opacity: theme.textureOpacity * textureStrength }}
      />
      <StatusBar style={theme.statusBar} />
      <View style={styles.body} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {size.h > 0 && page ? (
          <>
            <View {...(held ? {} : swipeBack.panHandlers)} style={[styles.screenBezel, { height: screenHeight }]}>
              <View style={[styles.screen, { backgroundColor: palette.bg }]}>
                <TitleBar title={page.title} device={page.kind === 'nowPlaying'} locked={held} />
                <ScreenStack />
                <QuickMenu />
                <BootScreen />
              </View>
              {blocker}
            </View>
            <View style={styles.wheelArea}>
              <ClickWheel size={wheelSize} actions={wheelActions} />
              {blocker}
              <HoldSwitch on={held} onChange={setHeld} color={theme.label} />
              {/* Typing in Search: a tap anywhere below the screen puts the keyboard away and leaves Search. */}
              {typing && page.kind === 'search' ? (
                <Pressable style={{ position: 'absolute', top: 0, left: -18, right: -18, bottom: -(insets.bottom + 8) }}
                  onPress={() => { Keyboard.dismiss(); pop(); }} accessibilityRole="button" accessibilityLabel="Close search" />
              ) : null}
            </View>
          </>
        ) : null}
      </View>
      {held ? <HoldScreen onRelease={() => setHeld(false)} bottom={insets.bottom + 8} /> : null}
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
  switcher: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  speakerIcon: { marginRight: 4 },
  counter: { fontSize: 12, fontWeight: '700', marginRight: 8 },
  titleIcons: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  wheelArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
