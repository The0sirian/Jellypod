import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Animated, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { input, navStore, pop, resetNav } from '../../core/nav';
import { mainMenu } from '../../core/pages';
import { useShortcuts } from '../../shortcuts/useShortcuts';
import { ClickWheel, type WheelActions } from '../ipod/ClickWheel';
import { swipeBack, TitleBar, wheelActions } from '../ipod/IPod';
import { QuickMenu } from '../ipod/QuickMenu';
import { NowPlayingScreen, ScreenStack } from '../ipod/ScreenStack';
import { loadIpodSettings } from '../ipod/settings';
import { PaletteOverride } from '../ipod/theme';
import { useTiltSensor } from '../ipod/tilt';
import { tapePalette } from './palette';
import { PianoKey } from './PianoKey';
import { TapeNowPlaying } from './TapeNowPlaying';

const tapeNowPlaying = (active: boolean) => <TapeNowPlaying active={active} />;

/** How far the knob has been turned, in notches. */
const turned = new Animated.Value(0);
let notches = 0;
const nothing = () => {};
/** The knob only turns and selects: the keys do the rest, so touching its rim does nothing. */
const knobActions: WheelActions = {
  ...wheelActions,
  scroll: (d) => { notches += Math.sign(d); turned.setValue(notches); wheelActions.scroll(d); },
  menu: nothing, prev: nothing, next: nothing, playPause: nothing, search: nothing, nowPlaying: nothing, scrub: nothing,
};
const KNOB = {
  wheel: ['#5a5a62', '#222226'] as [string, string], wheelBorder: '#0c0c0e', label: '#5a5a62',
  center: ['#e9eaee', '#8f9096'] as [string, string], centerBorder: '#2a2a2e', centerTextureOpacity: 0,
};

function Knob({ size }: { size: number }) {
  const rotate = turned.interpolate({ inputRange: [0, 24], outputRange: ['0deg', '360deg'] });
  return (
    <ClickWheel size={size} actions={knobActions} colors={KNOB} plain>
      {/* Grip ridges and the orange mark, turning with the finger. */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ rotate }] }]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Circle cx="50" cy="50" r="45" fill="none" stroke="#111114" strokeWidth="8" strokeDasharray="2 2.71" />
          <Circle cx="50" cy="50" r="38" fill="none" stroke="#74747c" strokeWidth="0.8" />
          <Circle cx="50" cy="23" r="3.2" fill="#ff9a1f" />
        </Svg>
      </Animated.View>
    </ClickWheel>
  );
}

/** A tape deck: the display on top (the iPod's screens, in black), then the speaker grille, a knob and piano keys. */
export function TapeDeck() {
  const insets = useSafeAreaInsets();
  const stack = navStore.use((s) => s.stack);
  const [size, setSize] = useState({ w: 0, h: 0 });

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
  const screenHeight = (size.w - BEZEL * 2) * 0.75 + BEZEL * 2;
  const knob = Math.min(size.w * 0.46, (size.h - screenHeight) * 0.4);
  const keys = Math.min(86, (size.h - screenHeight) * 0.18);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
      <LinearGradient colors={['#3a3a40', '#29292d', '#1d1d20']} style={StyleSheet.absoluteFill} />
      <StatusBar style="light" />
      <View style={styles.body} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {size.h > 0 && page ? (
          <PaletteOverride.Provider value={tapePalette}>
            <NowPlayingScreen.Provider value={tapeNowPlaying}>
              <View {...swipeBack.panHandlers} style={[styles.bezel, { height: screenHeight }]}>
                <View style={styles.screen}>
                  {/* The cassette fills the display; its own readouts name the speaker. */}
                  {page.kind === 'nowPlaying' ? null : <TitleBar title={page.title} device={false} />}
                  <ScreenStack />
                  <QuickMenu />
                </View>
              </View>
              <View style={styles.grille} accessibilityElementsHidden>
                {Array.from({ length: 5 }, (_, row) => (
                  <View key={row} style={styles.holes}>{Array.from({ length: 22 }, (_, i) => <View key={i} style={styles.hole} />)}</View>
                ))}
              </View>
              <Text style={styles.brand}>JELLYPOD TAPEDECK</Text>
              <View style={styles.knobWell}>
                {knob > 60 ? <View style={[styles.knobRing, { borderRadius: knob }]}><Knob size={knob} /></View> : null}
              </View>
              <View style={[styles.keys, { height: keys }]}>
                <PianoKey label="Menu, hold to search" text="MENU" press={input.menu} hold={wheelActions.search} />
                <PianoKey label="Previous, hold to rewind" icons={['play-back']} press={wheelActions.prev} repeat={(n) => wheelActions.scrub(-1, n)} />
                <PianoKey label="Play or pause, hold for Now Playing" icons={['play', 'pause']} press={wheelActions.playPause} hold={wheelActions.nowPlaying} />
                <PianoKey label="Next, hold to wind forward" icons={['play-forward']} press={wheelActions.next} repeat={(n) => wheelActions.scrub(1, n)} />
                <PianoKey label="Select, hold for quick settings" text="SELECT" press={input.select} hold={wheelActions.longSelect} />
              </View>
              {/* Typing in Search: a tap anywhere below the screen puts the keyboard away and leaves Search. */}
              {typing && page.kind === 'search' ? (
                <Pressable style={{ position: 'absolute', top: screenHeight, left: -14, right: -14, bottom: -(insets.bottom + 8) }}
                  onPress={() => { Keyboard.dismiss(); pop(); }} accessibilityRole="button" accessibilityLabel="Close search" />
              ) : null}
            </NowPlayingScreen.Provider>
          </PaletteOverride.Provider>
        ) : null}
      </View>
    </View>
  );
}

const BEZEL = 5;

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14 },
  body: { flex: 1, justifyContent: 'space-between' },
  bezel: { backgroundColor: '#050506', borderRadius: 10, padding: BEZEL, borderWidth: 1, borderColor: '#5a5a62' },
  screen: { flex: 1, overflow: 'hidden', backgroundColor: '#000' },
  grille: { flexShrink: 1, overflow: 'hidden', justifyContent: 'center', gap: 8, paddingHorizontal: 18, marginTop: 10 },
  holes: { flexDirection: 'row', justifyContent: 'space-between' },
  hole: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#0c0c0e', borderBottomWidth: 1, borderColor: '#55555d' },
  brand: { textAlign: 'center', fontSize: 11, fontWeight: '700', letterSpacing: 5, color: '#b9b9c0', marginVertical: 6 },
  knobWell: { alignItems: 'center' },
  knobRing: { borderWidth: 6, borderColor: '#0c0c0e' },
  keys: { flexDirection: 'row', gap: 4, padding: 6, paddingBottom: 9, backgroundColor: '#0c0c0e', borderRadius: 8 },
});
