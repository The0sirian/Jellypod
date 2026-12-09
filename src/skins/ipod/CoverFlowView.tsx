import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { LetterBadge, indexChar, useFastScroll } from './LetterBadge';
import { counterStore, getPageData, highlightStore, navStore, push, registerInput, setCenter, setPageData, type CoverItem, type Page } from '../../core/nav';
import { settingsStore } from '../../core/settings';
import { ALBUM_SORT, currentSort, sortBy, sortKeyText } from '../../core/sorting';
import { useCoverPalette, type CoverPalette } from './theme';

type CoverFlowPage = Extract<Page, { kind: 'coverFlow' }>;

/** Covers shown on each side of the selected one, like the original. */
const VISIBLE_SIDE = 3;
/** One extra cover is rendered (invisible when still) so covers slide in and out smoothly. */
const WINDOW = VISIBLE_SIDE + 1;
const SIDE_ANGLE = 75;
const CAPTION_HEIGHT = 36;
/** Depth between stacked covers; larger than half a rotated cover's width. */
const DEPTH_STEP = 300;
/** Most covers one wheel notch may move (the wheel speeds up when spun fast). Bigger jumps snap instead of sliding. */
const MAX_STEP = 12;

/** Sort keys for Cover Flow: the same options as the Albums lists (ALBUM_SORT). */
const COVER_KEYS: Record<string, (item: CoverItem) => string | number> = {
  album: (i) => i.title, artist: (i) => i.subtitle ?? '', year: (i) => i.year ?? 0, length: (i) => i.duration ?? 0,
  added: (i) => -(i.added ?? 0),
};

/**
 * 3D album carousel. The wheel moves one cover per notch, the centre button opens the album.
 * Covers on each side are turned towards the middle and stacked, with a mirrored reflection.
 */
export function CoverFlowView({ page, active }: { page: CoverFlowPage; active: boolean }) {
  // Albums from an earlier visit show at once when you come back; they are still refreshed.
  const [loaded, setLoaded] = useState<CoverItem[] | null>(() => (getPageData(page.id) as CoverItem[] | undefined) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // Same saved choice as the Albums lists: sort in one place, it applies in both.
  const sorts = settingsStore.use((s) => s.sorts);
  const choice = currentSort(ALBUM_SORT, sorts);
  const { key: sortKey, desc } = choice;
  const { fast, noteScroll } = useFastScroll();
  // Cover Flow has its own light or dark setting, independent of the rest of the screen.
  const cover_palette = useCoverPalette();
  const styles = useMemo(() => makeStyles(cover_palette), [cover_palette]);
  // Which cover is centred is remembered by id, not position, so changing the sort keeps the same album centred.
  const centerId = navStore.use((s) => s.center[page.id]);
  const [pos] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let alive = true;
    page.load().then((i) => { if (alive) { setLoaded(i); setPageData(page.id, i); } }).catch((e) => alive && setError(String(e?.message ?? e)));
    return () => { alive = false; };
  }, [page]);

  // Sorted here, from the albums as loaded (React's compiler caches this between renders).
  const items = loaded ? sortBy(loaded, choice, COVER_KEYS, (i) => i.title) : null;
  const count = items?.length ?? 0;
  const found = items && centerId ? items.findIndex((i) => i.id === centerId) : -1;
  const selected = Math.max(0, found);

  // Ease out without overshoot: a bouncy spring makes the centre cover wobble through its side angles.
  // A new sort order is a different arrangement, so it jumps instead of sliding across the whole list.
  const ready = count > 0;
  // A long jump (the wheel spun fast) snaps too, because the covers in between aren't being drawn.
  const sortSignature = `${sortKey}-${desc}`;
  const firstRun = useRef(true);
  const lastSignature = useRef(sortSignature);
  const lastSelected = useRef(selected);
  useEffect(() => {
    if (!ready) return;
    const jump = Math.abs(selected - lastSelected.current);
    lastSelected.current = selected;
    if (firstRun.current || lastSignature.current !== sortSignature || jump > VISIBLE_SIDE) {
      firstRun.current = false;
      lastSignature.current = sortSignature;
      pos.setValue(selected);
      return;
    }
    Animated.timing(pos, { toValue: selected, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [selected, ready, pos, sortSignature]);

  // Latest values for the wheel handler, updated after each render (not during it).
  const latest = useRef({ items, selected });
  useLayoutEffect(() => { latest.current = { items, selected }; });

  useEffect(() => {
    if (!active) return;
    registerInput({
      scroll: (d) => {
        const { items: list, selected: s } = latest.current;
        if (!list?.length) return;
        const step = Math.sign(d) * Math.min(Math.abs(d), MAX_STEP);
        const target = list[Math.max(0, Math.min(list.length - 1, s + step))];
        if (target) setCenter(page.id, target.id);
        noteScroll(Math.abs(step));
      },
      select: () => {
        const { items: list, selected: s } = latest.current;
        const item = list?.[s];
        if (item) push(page.open(item));
      },
    });
    return () => registerInput(null);
  }, [active, page, noteScroll]);

  // Title bar counter: which album of all the albums is in the middle.
  const counterText = count > 0 ? `${selected + 1} / ${count}` : null;
  useEffect(() => {
    if (!active) return;
    counterStore.set({ text: counterText });
    return () => counterStore.set({ text: null });
  }, [active, counterText]);

  // The album in the middle, for Quick Settings > Favorite.
  const centred = items?.[selected];
  const centredId = centred?.id;
  const centredFavorite = centred?.favorite;
  useEffect(() => {
    if (!active) return;
    highlightStore.set({ target: centredId ? { id: centredId, base: centredFavorite } : null, albumId: centredId ?? null });
    return () => highlightStore.set({ target: null, albumId: null, play: null });
  }, [active, centredId, centredFavorite]);

  if (error) return <View style={styles.center}><Text style={styles.caption}>{error}</Text></View>;
  if (!items) return <View style={styles.center}><ActivityIndicator color={cover_palette.spinner} /></View>;
  if (!items.length) return <View style={styles.center}><Text style={styles.caption}>{page.empty ?? 'No albums'}</Text></View>;

  // Vertical layout: [top margin][cover][reflection][caption strip]
  const top = 6;
  const reflection = 0.16;
  // Height is what limits the size here: a shorter caption strip and reflection leave room for a bigger cover.
  // Bigger than the original: outer covers may be cut off a little at the sides.
  const cover = Math.min(box.w * 0.64, (box.h - CAPTION_HEIGHT - top) / (1 + reflection));
  // Sized so the third cover on each side still fits on screen: side + 2 * gap + half a tilted cover
  // (about 0.11 of a cover) must stay under half the screen width. With the cover at about 0.48 of the
  // screen width that allows up to about 1.04 covers: 0.60 + 0.30 + 0.11 = 1.01.
  const side = cover * 0.6; // distance from centre to the first side cover
  const gap = cover * 0.15; // spacing between stacked side covers (they overlap, like the original)
  const current = items[selected];
  // Letter indicator while spinning fast: the album's or artist's first letter, only when sorted by a name.
  const letterText = fast && current ? sortKeyText(ALBUM_SORT, choice, COVER_KEYS, current) : undefined;

  const first = Math.max(0, selected - WINDOW);
  const last = Math.min(items.length - 1, selected + WINDOW);
  const visible: number[] = [];
  for (let i = first; i <= last; i++) visible.push(i);
  // Draw from the outside in so the selected cover ends up on top.
  visible.sort((a, b) => Math.abs(b - selected) - Math.abs(a - selected));

  return (
    <View style={styles.container} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {/* No background layer here on purpose: iOS depth-sorts the rotated covers against sibling
          layers, and the far half of each side cover would vanish behind a background view. */}
      {box.w > 0 &&
        visible.map((i) => {
          const input = [i - 3, i - 1, i, i + 1, i + 3];
          const translateX = pos.interpolate({ inputRange: input, outputRange: [side + gap * 2, side, 0, -side, -side - gap * 2], extrapolate: 'extend' });
          const rotateY = pos.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [`-${SIDE_ANGLE}deg`, '0deg', `${SIDE_ANGLE}deg`], extrapolate: 'clamp' });
          const scale = pos.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [0.86, 1, 0.86], extrapolate: 'clamp' });
          // Fully visible within VISIBLE_SIDE of the centre; the cover one step further out fades away.
          const opacity = pos.interpolate({
            inputRange: [i - WINDOW, i - VISIBLE_SIDE, i + VISIBLE_SIDE, i + WINDOW],
            outputRange: [0, 1, 1, 0],
            extrapolate: 'clamp',
          });
          const item = items[i];
          return (
            <Animated.View
              key={item.id}
              style={{
                // iOS depth-sorts 3D-rotated siblings, so a cover's far edge can slip behind its neighbour
                // and "pop" in mid-animation. Separate the layers in depth by more than any rotated edge
                // can travel, so the selected cover is always in front and neighbours stack behind it.
                zIndex: (WINDOW + 1 - Math.abs(i - selected)) * DEPTH_STEP,
                opacity,
                position: 'absolute',
                left: (box.w - cover) / 2,
                top,
                width: cover,
                height: cover * (1 + reflection),
                transform: [{ perspective: 700 }, { translateX }, { rotateY }, { scale }],
              }}
            >
              <Pressable onPress={() => (i === selected ? push(page.open(item)) : setCenter(page.id, item.id))}>
                <Art uri={item.imageUri} size={cover} />
                {/* Reflection: the same cover mirrored and faded into the floor. */}
                <View style={{ height: cover * reflection, overflow: 'hidden' }}>
                  <View style={{ transform: [{ scaleY: -1 }] }}>
                    <Art uri={item.imageUri} size={cover} />
                  </View>
                  <LinearGradient colors={cover_palette.fade} locations={[0, 0.8]} style={StyleSheet.absoluteFill} />
                </View>
              </Pressable>
            </Animated.View>
          );
        })}
      <View style={[styles.captionBox, { height: Math.max(CAPTION_HEIGHT, box.h - top - cover * (1 + reflection)) }]}>
        <Text numberOfLines={1} style={styles.title}>{current?.title}</Text>
        {current?.subtitle ? <Text numberOfLines={1} style={styles.caption}>{current.subtitle}</Text> : null}
      </View>
      {letterText !== undefined ? <View pointerEvents="none" style={styles.badgeLayer}><LetterBadge letter={indexChar(letterText)} /></View> : null}
    </View>
  );
}

function Art({ uri, size }: { uri?: string; size: number }) {
  const palette = useCoverPalette();
  return (
    <View style={{ width: size, height: size, backgroundColor: palette.placeholderBg, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="disk" transition={120} />
      ) : (
        <Ionicons name="musical-notes" size={size * 0.4} color={palette.placeholderIcon} />
      )}
    </View>
  );
}

const makeStyles = (p: CoverPalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg, overflow: 'hidden' },
  center: { flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center', padding: 12 },
  // Own strip at the bottom, drawn above the covers so the album name is never hidden.
  // Above the covers (their depth layers go up to about 1500) so the indicator is never hidden behind one.
  badgeLayer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 200000 },
  captionBox: {
    position: 'absolute', left: 0, right: 0, bottom: 0, height: CAPTION_HEIGHT,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
    backgroundColor: p.bg, zIndex: 100000, elevation: 10,
  },
  title: { color: p.title, fontWeight: '800', fontSize: 14 },
  caption: { color: p.caption, fontSize: 12, textAlign: 'center' },
});
