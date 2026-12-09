import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { ArtPane } from './ArtPane';
import { BrickView } from './BrickView';
import { SnakeView } from './SnakeView';
import { SolitaireView } from './SolitaireView';
import { SudokuView } from './SudokuView';
import type { ColorKey } from './colors';
import { ColorPickerView } from './ColorPickerView';
import { CoverFlowView } from './CoverFlowView';
import { BlurView } from 'expo-blur';
import { BAR_HEIGHT, Glass, GLASS_BAR } from './glass';
import { MenuView } from './MenuView';
import { navStore, type Page } from '../../core/nav';
import { NowPlayingView } from './NowPlayingView';
import { QuizView } from './QuizView';
import { SearchView } from './SearchView';
import { SkinGridView } from './SkinGridView';
import { ThemeKey, usePalette } from './theme';

/** How long a screen change takes. */
const DURATION_MS = 280;
/** Menus with `art` use the left half of the screen; the cover pane takes the right half. */
const hasPane = (page: Page) => page.kind === 'menu' && !!page.art;

interface Layer {
  page: Page;
  /** Unique per visit, so a page that is opened again is a new screen with its own state. */
  uid: number;
}

interface State {
  current: Layer | null;
  /** The screen that is leaving, kept on screen until the animation ends. */
  previous: Layer | null;
  dir: 'push' | 'pop';
  /** Stack depth when `current` became current: tells a push from a pop. */
  depth: number;
}

type Range = [number, number];

/** Another skin's own Now Playing, shown in place of the iPod's. */
export const NowPlayingScreen = createContext<((active: boolean) => ReactNode) | null>(null);

function PageView({ page, active }: { page: Page; active: boolean }) {
  const own = useContext(NowPlayingScreen);
  switch (page.kind) {
    case 'nowPlaying': return own ? own(active) : <ThemeKey.Provider value="nowPlayingTheme"><NowPlayingView active={active} /></ThemeKey.Provider>;
    case 'coverFlow': return <CoverFlowView page={page} active={active} />;
    case 'colorPicker': return <ColorPickerView active={active} colorKey={page.colorKey as ColorKey | undefined} />;
    case 'skinGrid': return <SkinGridView active={active} colorKey={page.colorKey as ColorKey | undefined} />;
    case 'brick': return <BrickView active={active} />;
    case 'snake': return <SnakeView active={active} />;
    case 'solitaire': return <SolitaireView active={active} />;
    case 'sudoku': return <SudokuView active={active} />;
    case 'search': return <SearchView page={page} active={active} />;
    case 'quiz': return <QuizView active={active} filter={page.filter} />;
    default: return <MenuView page={page} active={active} />;
  }
}

/**
 * Shows the current screen and animates changes between screens:
 *  - menu to menu (both with the cover pane): the list slides sideways within its half, the cover stays;
 *  - menu with the cover pane to a full-screen view (Cover Flow, Now Playing, a long list): the list
 *    slides off to the left and the cover to the right, like curtains opening onto the new screen;
 *    going back, they slide in again;
 *  - full-screen to full-screen: a normal slide.
 * The cover pane lives here, outside the pages, so it is never rebuilt: it keeps floating across menu changes.
 */
export function ScreenStack() {
  const stack = navStore.use((s) => s.stack);
  // Glass menus use the whole screen, over their own blurred cover.
  const glass = useContext(Glass);
  const isHalf = (page: Page) => !glass && hasPane(page);
  const { dark } = usePalette();
  const top = stack[stack.length - 1];
  const [width, setWidth] = useState(0);
  const [anim] = useState(() => new Animated.Value(1));
  const [state, setState] = useState<State>({ current: null, previous: null, dir: 'push', depth: 0 });

  // When the top page changes, keep the old one around for the animation
  // (adjusting state during render, so the new page is never drawn at rest for a frame first).
  if (top && top !== state.current?.page) {
    setState({
      current: { page: top, uid: (state.current?.uid ?? 0) + 1 },
      previous: state.current,
      dir: stack.length > state.depth ? 'push' : 'pop',
      depth: stack.length,
    });
    // Start the new animation from its first frame, not the last one of the old one.
    anim.setValue(0);
  }

  const uid = state.current?.uid;
  const hasPrevious = !!state.previous;
  useLayoutEffect(() => {
    if (!hasPrevious) return;
    anim.setValue(0);
    const running = Animated.timing(anim, { toValue: 1, duration: DURATION_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    running.start(({ finished }) => {
      if (finished) setState((s) => (s.current?.uid === uid ? { ...s, previous: null } : s));
    });
    return () => running.stop();
  }, [uid, hasPrevious, anim]);

  const { current, previous, dir } = state;
  const half = width / 2;
  const curHalf = !!current && isHalf(current.page);
  const prevHalf = !!previous && isHalf(previous.page);
  const push = dir === 'push';

  // On glass, Now Playing lies behind the menus: they fold up into the title bar to show it, and unfold again.
  const toPlayer = current?.page.kind === 'nowPlaying';
  // How far the menus are open (1) or folded away (0). It always runs to where the stack says, whatever came before, so
  // an interrupted change can't leave the blur or the menu text behind.
  const wantOpen = top?.kind !== 'nowPlaying' ? 1 : 0;
  const [open] = useState(() => new Animated.Value(wantOpen));
  useEffect(() => {
    Animated.timing(open, { toValue: wantOpen, duration: DURATION_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [open, wantOpen]);
  const fold = glass && !!previous && toPlayer !== (previous.page.kind === 'nowPlaying');

  // Where each part starts and ends (horizontal offsets). Everything ends at rest, with the current page at 0.
  let curX: Range = [0, 0];
  let prevX: Range = [0, 0];
  if (fold) {
    // Neither slides.
  } else if (previous && curHalf && prevHalf) {
    prevX = push ? [0, -half] : [0, half];
    curX = push ? [half, 0] : [-half, 0];
  } else if (previous && prevHalf) {
    // Curtains open: the list and cover slide away, the new screen is already underneath.
    prevX = [0, -half];
  } else if (previous && curHalf) {
    // Curtains close: the list and cover slide back in over the screen that is leaving.
    curX = [-half, 0];
  } else if (previous) {
    prevX = push ? [0, -width] : [0, width];
    curX = push ? [width, 0] : [-width, 0];
  }
  const artTo = curHalf ? 0 : half;
  const artFrom = previous ? (prevHalf ? 0 : half) : artTo;

  const move = (range: Range) => anim.interpolate({ inputRange: [0, 1], outputRange: range });
  const layers = [state.previous, state.current].filter((l): l is Layer => !!l);
  const render = (layer: Layer, isHalfLayer: boolean) => {
    const isCurrent = layer === current;
    const player = layer.page.kind === 'nowPlaying';
    const sheet = fold && !player;
    // On glass, Now Playing is not a page of the stack: it already lies underneath.
    if (glass && player) return null;
    return (
      <Animated.View
        key={layer.uid}
        style={[
          isHalfLayer ? StyleSheet.absoluteFill : styles.full,
          glass && { paddingTop: layer.page.kind === 'menu' ? GLASS_BAR : BAR_HEIGHT },
          { zIndex: sheet ? 3 : isCurrent ? 2 : 1, transformOrigin: 'top', transform: [{ translateX: move(isCurrent ? curX : prevX) }, { scaleY: glass && !player ? open : 1 }] },
        ]}
      >
        <PageView page={layer.page} active={isCurrent} />
      </Animated.View>
    );
  };

  const fulls = layers.filter((l) => !isHalf(l.page));
  const halves = layers.filter((l) => isHalf(l.page));

  return (
    <View style={styles.area} pointerEvents={glass ? 'box-none' : 'auto'} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {glass ? (
        // The menus' real blur over Now Playing; it folds up into the title bar with them.
        <Animated.View style={[styles.full, { transformOrigin: 'top', transform: [{ scaleY: open }] }]}>
          <BlurView intensity={60} tint={dark ? 'systemThinMaterialDark' : 'systemThinMaterialLight'} style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : null}
      {fulls.map((l) => render(l, false))}
      {halves.length ? (
        // Clips the list to the left half, so a new menu slides in from the middle of the screen.
        <View pointerEvents="box-none" style={[styles.halfClip, { width: half }]}>
          {halves.map((l) => render(l, true))}
        </View>
      ) : null}
      {glass ? null : (
        <Animated.View pointerEvents="none" style={[styles.art, { width: half, transform: [{ translateX: move([artFrom, artTo]) }] }]}>
          <ArtPane />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1, overflow: 'hidden' },
  full: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  halfClip: { position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden', zIndex: 5 },
  art: { position: 'absolute', right: 0, top: 0, bottom: 0, zIndex: 6 },
});
