import { Ionicons } from '@expo/vector-icons';
import { useContext, useEffect, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { PauseIcon, PlayIcon, RepeatIcon, ShuffleIcon, TitleBarBackground } from './drawn';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { next, playerStore, playQueue, previous, seek, setRepeat, setShuffle, togglePlay } from '../../player/player';
import { getHistory } from '../../db/database';
import { BodyShell } from './BodyShell';
import { barStore, Glass, wake, wakeStore } from './glass';
import { TopBar } from './TopBar';
import { ClickWheel, type WheelActions } from './ClickWheel';
import { counterStore, input, navStore, closeQuickMenu, openDevices, openQuickMenu, pop, push, quickMenuStore, resetNav, type Page } from '../../core/nav';
import { BootScreen } from './BootScreen';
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
import { CoverLayout, NEXT_REPEAT, NowPlayingView, Reveal } from './NowPlayingView';

/** Whether the wheel's playback buttons are for a speaker. */
const onSpeaker = () => !!deviceStore.get().speaker;

/** The Modern iPod's Now Playing with nothing queued shows the last cover, and play starts the last song. */
const glassOn = () => ipodSettingsStore.get().model === 'modern' && ipodSettingsStore.get().glass;
const idleModern = () => ipodSettingsStore.get().model === 'modern' && !deviceStore.get().speaker && playerStore.get().index < 0;
const playLast = () => void getHistory(1).then(([last]) => (last ? playQueue([last], 0) : undefined)).catch(() => {});

const onGlassIdle = () => idleModern();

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

export const wheelActions: WheelActions = {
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
  // On the main menu there is nowhere to go back to, so MENU goes to Now Playing.
  menu: () => {
    const { stack } = navStore.get();
    if (stack.length === 1 && !quickMenuStore.get().open) push(nowPlayingPage);
    else input.menu();
  },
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
  playPause: () => {
    if (input.playPause()) return;
    if (idleModern()) playLast();
    else void (onSpeaker() ? speakerControls.playPause() : togglePlay());
  },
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
export const swipeBack = PanResponder.create({
  // (x0 isn't set yet while deciding: where the finger started is its position now minus how far it moved.)
  onMoveShouldSetPanResponderCapture: (_e, g) => g.moveX - g.dx < EDGE_PX && g.dx > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
  onPanResponderRelease: (_e, g) => { if (g.dx > 60 || g.vx > 0.5) input.menu(); },
});

let swipeFrom: { x: number; y: number } | null = null;
let onWheel = false;
export const onWheelTouch = () => { onWheel = true; };
/** Swipe up on the body, below the screen, opens Search from any screen. */
export const bodySwipe = {
  // The wheel's own handler runs first (touches bubble up).
  onTouchStart: (e: GestureResponderEvent) => {
    swipeFrom = onWheel ? null : { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
    onWheel = false;
  },
  onTouchEnd: (e: GestureResponderEvent) => {
    if (!swipeFrom) return;
    const dx = e.nativeEvent.pageX - swipeFrom.x;
    const dy = e.nativeEvent.pageY - swipeFrom.y;
    swipeFrom = null;
    const { stack } = navStore.get();
    const kind = stack[stack.length - 1]?.kind ?? '';
    if (dy < -50 && -dy > Math.abs(dx) * 1.5 && !['search', 'quiz', 'brick', 'snake', 'solitaire', 'sudoku', 'nowPlaying'].includes(kind)) {
      // On the glass iPod the menus lie over Now Playing: a swipe up closes them (searching is for holding MENU).
      if (glassOn()) { closeQuickMenu(); push(nowPlayingPage); } else wheelActions.search();
    }
  },
};

/** `light`: white on the black bar (Now Playing on glass); on glass the shuffle and repeat icons are here too. */
export function TitleBar({ title, device, centered, light, modes: modes_ }: { title: string; device: boolean; centered?: boolean; light?: boolean; modes?: boolean }) {
  const glass = useContext(Glass);
  // On Now Playing with Music Assistant set up, the title is the device shown; tapping it opens the list.
  maStore.use((s) => s.token);
  const speaker = deviceStore.use((s) => s.speaker);
  const speakerState = deviceStore.use((s) => s.state);
  const name = speaker && `${speaker.name}${speakerState?.others ? ` +${speakerState.others}` : ''}`;
  const switcher = device && speakersConfigured();
  const localPlaying = playerStore.use((s) => s.playing);
  const localTrack = playerStore.use((s) => s.index >= 0);
  const localShuffle = playerStore.use((s) => s.shuffle);
  const localRepeat = playerStore.use((s) => s.repeat);
  const playing = speaker ? !!speakerState?.playing : localPlaying;
  // On glass, with nothing queued the last song is shown paused.
  const hasTrack = speaker ? !!speakerState?.title : localTrack || (glass && onGlassIdle());
  const shuffle = speaker ? !!speakerState?.shuffle : localShuffle;
  const repeat = speaker ? speakerState?.repeat ?? 'off' : localRepeat;
  const counter = counterStore.use((s) => s.text);
  const palette = usePalette();
  const fg = light ? '#fff' : palette.titleText;

  const playIcon = hasTrack ? (playing ? <PlayIcon size={12} /> : <PauseIcon size={12} />) : null;
  const count = counter ? <Text numberOfLines={1} style={[styles.counter, { color: fg }]}>{counter}</Text> : null;
  // Dimmed when off, like on the cover.
  const modes = modes_ && hasTrack ? (
    <>
      <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Shuffle" style={{ opacity: shuffle ? 1 : 0.4 }}
        onPress={() => (speaker ? speakerControls.setShuffle(!shuffle) : setShuffle(!shuffle))}>
        <ShuffleIcon height={10} color={fg} />
      </Pressable>
      <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Repeat" style={{ opacity: repeat === 'off' ? 0.4 : 1 }}
        onPress={() => (speaker ? speakerControls.setRepeat(NEXT_REPEAT[repeat]) : setRepeat(NEXT_REPEAT[repeat]))}>
        <RepeatIcon height={10} one={repeat === 'one'} color={fg} />
      </Pressable>
    </>
  ) : null;

  // On glass the bar around this (TopBar) draws the background.
  const background = glass ? null : <TitleBarBackground />;
  const barStyle = [styles.titleBar, glass ? styles.glassBar : { borderBottomColor: palette.titleBorder }];

  // Equal sides keep the title in the middle, and the extra inset keeps them off rounded corners.
  if (centered) {
    return (
      <View style={[barStyle, !glass && styles.insetBar]}>
        {background}
        <View style={styles.side}>{playIcon}{count}</View>
        <Text numberOfLines={1} style={[styles.title, styles.centerTitle, { color: fg }, palette.font]}>{name ? `${title} - ${name}` : title}</Text>
        {/* As wide as the left side, so the title stays in the middle. */}
        <View style={[styles.side, styles.sideEnd]}>{modes}</View>
      </View>
    );
  }

  return (
    <View style={barStyle}>
      {background}
      {switcher ? (
        <Pressable style={styles.switcher} onPress={toggleDevices} hitSlop={8} accessibilityRole="button" accessibilityLabel="Devices">
          {/* The icon says this isn't the iPhone playing. */}
          {speaker ? <Ionicons name="volume-medium" size={14} color={fg} style={styles.speakerIcon} /> : null}
          <Text numberOfLines={1} style={[styles.title, { color: fg }]}>{name ?? 'iPhone'}</Text>
        </Pressable>
      ) : (
        <Text numberOfLines={1} style={[styles.title, { color: fg }, palette.font]}>{name ? `${title} - ${name}` : title}</Text>
      )}
      {/* Which item of the list is highlighted, e.g. "12 / 340". */}
      {count}
      <View style={styles.titleIcons}>
        {playIcon}
        {modes}
      </View>
    </View>
  );
}

/** How long Now Playing's top bar stays open. */
const BAR_MS = 5000;
/** How long without a touch before Now Playing's song info fades. */
const CALM_MS = 4000;

/** What is on the display: the title bar and the screens. */
function Display({ page, modern, centered }: { page: Page; modern: boolean; centered: boolean }) {
  const glass = useContext(Glass);
  const player = page.kind === 'nowPlaying';
  // On the Modern iPod the cover fills Now Playing, with the device switch drawn on it.
  const barOpen = barStore.use((s) => s.open);
  // On glass, Now Playing's bar is a dot until swiped down; it closes by itself, or when the menu comes back.
  useEffect(() => {
    if (!barOpen) return;
    if (!player) { barStore.set({ open: false }); return; }
    const timer = setTimeout(() => barStore.set({ open: false }), BAR_MS);
    return () => clearTimeout(timer);
  }, [barOpen, player]);
  // Song, artist and progress fade in as the menu folds away, and out as it comes back.
  const [reveal] = useState(() => new Animated.Value(player ? 1 : 0));
  useEffect(() => {
    // Test: the info stays when the menu opens (it used to fade: toValue player ? 1 : 0).
    Animated.timing(reveal, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [reveal, player]);
  // With nothing touched for a few seconds the info fades, leaving the cover; any touch brings it back.
  const touchedAt = wakeStore.use((s) => s.at);
  const [awake] = useState(() => new Animated.Value(1));
  useEffect(() => {
    Animated.timing(awake, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    if (!player) return;
    const timer = setTimeout(() => Animated.timing(awake, { toValue: 0, duration: 600, useNativeDriver: true }).start(), CALM_MS);
    return () => clearTimeout(timer);
  }, [awake, touchedAt, player]);
  const [shown] = useState(() => Animated.multiply(reveal, awake));
  const bar = <TitleBar title={glass && player ? mainMenu.title : page.title} device={glass || modern ? player : false} modes={glass || modern} centered={centered} light={glass} />;

  if (!glass) {
    return (
      <>
        {bar}
        <ScreenStack />
        <QuickMenu />
      </>
    );
  }
  return (
    <>
      {/* Now Playing is always there; the menus lie over it. */}
      <View style={StyleSheet.absoluteFill}>
        <Reveal.Provider value={shown}>
          <NowPlayingView active={player} />
        </Reveal.Provider>
      </View>
      <ScreenStack />
      <View pointerEvents="box-none" style={styles.floatingBar}>
        <TopBar mode="black" onDot={() => barStore.set({ open: true })}>{bar}</TopBar>
      </View>
      <QuickMenu />
    </>
  );
}

export function IPod() {
  const insets = useSafeAreaInsets();
  const stack = navStore.use((s) => s.stack);
  const theme = makeBodyTheme(ipodSettingsStore.use((s) => s.bodyColor));
  const palette = usePalette();
  const modern = ipodSettingsStore.use((s) => s.model) === 'modern';
  // The Classic never had Liquid Glass.
  const glass = ipodSettingsStore.use((s) => s.glass) && modern;
  const round = ipodSettingsStore.use((s) => s.modernCorners) === 'round';
  const centered = ipodSettingsStore.use((s) => (s.model === 'modern' ? s.modernTitle : s.classicTitle)) === 'center';
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    void loadIpodSettings();
    resetNav(mainMenu);
  }, []);

  // After the reset above, so what Siri starts stays on screen.
  useShortcuts();

  const page = stack[stack.length - 1];
  // Classic: a 4:3 display (like 320×240) inside a thin bezel. Modern: square, unless a short phone
  // would leave the wheel too little room.
  const side = Math.min(size.w, size.h * 0.55);
  // The classic UI's title bar sits above the cover, so the screen is that much taller and the cover stays square.
  const screenBox = modern ? { height: side + 22 } : { height: (size.w - BEZEL * 2) * 0.75 + BEZEL * 2 };
  const wheelSize = modern ? Math.min(size.w * 0.84, (size.h - screenBox.height) * 0.88) : Math.min(size.w * 0.8, (size.h - screenBox.height) * 0.85);

  return (
    <View onTouchStart={wake} style={[styles.root, { paddingTop: insets.top + (modern ? 16 : 12), paddingBottom: insets.bottom + 8 }]}>
      <BodyShell />
      <StatusBar style={theme.statusBar} />
      <View style={styles.body} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {size.h > 0 && page ? (
          <CoverLayout.Provider value={modern}>
            <Glass.Provider value={glass}>
              <View {...swipeBack.panHandlers} style={[styles.screenBezel, modern && styles.modernBezel, modern && round && styles.roundBezel, screenBox]}>
                <View style={[styles.screen, modern && round && styles.roundScreen, { backgroundColor: palette.bg }]}>
                  <Display page={page} modern={modern} centered={centered} />
                  {modern ? null : <BootScreen />}
                </View>
              </View>
              <View style={styles.wheelArea} {...bodySwipe}>
                {/* A touch that starts on the wheel is the wheel's, never a swipe to Search. */}
                <View onTouchStart={onWheelTouch}>
                  <ClickWheel size={wheelSize} actions={wheelActions} />
                </View>
              </View>
            </Glass.Provider>
          </CoverLayout.Provider>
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
  modernBezel: { backgroundColor: '#050505', padding: 6 },
  roundBezel: { borderRadius: 22 },
  roundScreen: { borderRadius: 16 },
  floatingBar: { position: 'absolute', left: 0, right: 0, top: 0, zIndex: 10 },
  titleBar: { height: 22, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 7, borderBottomWidth: StyleSheet.hairlineWidth },
  // Left-aligned grey title, like the original.
  title: { flex: 1, fontWeight: '600', fontSize: 14 },
  switcher: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  speakerIcon: { marginRight: 4 },
  counter: { fontSize: 12, fontWeight: '700', marginRight: 8 },
  titleIcons: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  // Keeps the icons off rounded corners without making the bar taller.
  insetBar: { paddingHorizontal: 14 },
  glassBar: { flex: 1, height: 22, borderBottomWidth: 0, paddingHorizontal: 10 },
  centerTitle: { textAlign: 'center' },
  sideEnd: { justifyContent: 'flex-end' },
  side: { width: 76, flexDirection: 'row', alignItems: 'center', gap: 5 },
  wheelArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
