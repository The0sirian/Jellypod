import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { downloadAllStore } from '../../downloads/downloadAll';
import { downloadStore } from '../../downloads/manager';
import { playerStore } from '../../player/player';
import { networkStore } from '../../sync/sync';
import { effectiveFavorite, favoriteStore } from '../../core/favorites';
import { busyStore, counterStore, getPageData, highlightStore, navStore, push, registerInput, reloadStore, setPageData, setScroll, setSelection, type MenuItem, type Page } from '../../core/nav';
import { effectiveIgnored, ignoredStore } from '../../core/ignored';
import { resumeStore } from '../../core/resume';
import { Glass, GlassPane } from './glass';
import { LetterBadge, indexChar, useFastScroll } from './LetterBadge';
import { settingsStore } from '../../core/settings';
import { ipodSettingsStore } from './settings';
import { currentSort } from '../../core/sorting';
import { screen, useThemedStyles, type Palette } from './theme';

type MenuPage = Extract<Page, { kind: 'menu' }>;

export function MenuView({ page, active }: { page: MenuPage; active: boolean }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const glass = useContext(Glass);
  // Data loaded on an earlier visit shows at once (no "Loading…" when you come back); it is still refreshed.
  const cached = getPageData(page.id);
  const [data, setData] = useState<unknown>(cached);
  const [loading, setLoading] = useState(!!page.load && cached === undefined);
  const [error, setError] = useState<string | null>(null);
  const [height, setHeight] = useState(0);
  // Start where this menu was left, so going back shows the same rows as before.
  const [top, setTop] = useState(() => navStore.get().scroll[page.id] ?? 0);

  const rows = downloadStore.use((s) => s.rows);
  const currentTrackId = playerStore.use((s) => s.queue[s.index]?.id);
  const online = networkStore.use((s) => s.online);
  networkStore.use((s) => s.wifi); // rows that say "Waiting for Wi-Fi"
  const sel = navStore.use((s) => s.selection[page.id] ?? 0);
  settingsStore.use((s) => s); // re-render Settings rows when they change
  ipodSettingsStore.use((s) => s);
  resumeStore.use((s) => s.spots);
  ignoredStore.use((s) => s.ids);
  favoriteStore.use((s) => s.overrides); // hearts change at once when something is favourited
  busyStore.use((s) => s.key); // re-render rows that show "Loading…" while a slow action runs
  downloadAllStore.use((s) => `${s.running}-${s.letter}-${s.albumsDone}-${s.queue.join('')}`); // Download All progress and waiting letters
  playerStore.use((s) => `${s.shuffle}-${s.repeat}`);
  playerStore.use((s) => s.queue); // the Up Next screen follows queue changes

  const reload = reloadStore.use((s) => s.n);
  useEffect(() => {
    if (!page.load) return;
    let alive = true;
    // A first part is only shown (never saved) and only when nothing is on screen yet.
    const partial = (d: unknown) => { if (alive && cached === undefined) { setData(d); setLoading(false); } };
    page.load(partial)
      .then((d) => { if (alive) { setData(d); setPageData(page.id, d); } })
      .catch((e) => alive && setError(String(e?.message ?? e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
    // `cached` is what was there when the page opened; a change to it must not load again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, reload]);

  // The saved sort choice for this kind of list (Quick Settings), handed to the page so it can sort its rows.
  const sorts = settingsStore.use((s) => s.sorts);
  const sort = page.sort ? currentSort(page.sort, sorts) : undefined;
  const items: MenuItem[] = loading || error ? [] : page.items(data, { rows, currentTrackId, online, sort });
  // Rich rows (cover + two lines) are four to a screen, like the original's Albums list;
  // plain rows have a fixed height and as many fit as there is room for.
  const rich = !!page.rich;
  const rowHeight = rich ? height / RICH_VISIBLE : screen.rowHeight;
  const tiles = rich && glass;
  const visible = rich ? RICH_VISIBLE : Math.max(1, Math.floor(height / screen.rowHeight));
  const selected = Math.min(sel, Math.max(0, items.length - 1));

  // Keep the highlighted row on screen: adjust the first visible row during render
  // (React's "adjust state when props change" pattern) instead of in an effect.
  // Only once the list height and items are known: before that, "1 row fits" or "0 items"
  // would scroll the selection to the top and lose the remembered position.
  let firstRow = top;
  if (height > 0 && items.length > 0) {
    if (selected < firstRow) firstRow = selected;
    else if (selected >= firstRow + visible) firstRow = selected - visible + 1;
    firstRow = Math.max(0, Math.min(firstRow, items.length - visible));
  }
  if (firstRow !== top) setTop(firstRow);

  // Remember the position for when we come back to this menu.
  useEffect(() => { setScroll(page.id, top); }, [page.id, top]);

  // Letter indicator while the wheel spins fast (only on lists sorted by a name).
  const { fast, noteScroll } = useFastScroll();
  const letters = !!page.letters;

  // Title bar counter: the highlighted item's position among the list's items. Command rows (Play, Download)
  // aren't counted; while one of them is highlighted it shows "- / 340".
  let counterText: string | null = null;
  if (page.counter) {
    const total = items.filter((i) => !i.header).length;
    if (total) {
      const here = items[selected];
      const position = here && !here.header ? items.slice(0, selected + 1).filter((i) => !i.header).length : 0;
      counterText = `${position || '-'} / ${total}`;
    }
  }
  useEffect(() => {
    if (!active) return;
    counterStore.set({ text: counterText });
    return () => counterStore.set({ text: null });
  }, [active, counterText]);

  // The highlighted item, for Quick Settings > Favorite (only rows that stand for an album, song, artist or playlist).
  const favId = items[selected]?.favId;
  const favBase = items[selected]?.favorite;
  // The same row's song and queue position, for Quick Settings > Play Next, Add to Queue, Move, Remove.
  const rowTrack = items[selected]?.track ?? null;
  const rowQueueIndex = items[selected]?.queueIndex ?? null;
  const rowAlbum = items[selected]?.albumId ?? null;
  const rowIgnore = items[selected]?.ignoreId ?? null;
  const rowPlay = items[selected]?.play ?? null;
  const rowEntry = items[selected]?.entry ?? null;
  useEffect(() => {
    if (!active) return;
    highlightStore.set({ ignoreId: rowIgnore, target: favId ? { id: favId, base: favBase } : null, track: rowTrack, queueIndex: rowQueueIndex, albumId: rowAlbum, play: rowPlay, entry: rowEntry });
    return () => highlightStore.set({ ignoreId: null, target: null, track: null, queueIndex: null, albumId: null, play: null, entry: null });
    // rowPlay is a new object on every render; its id says when it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, favId, favBase, rowTrack, rowQueueIndex, rowAlbum, rowIgnore, rowPlay?.id, rowEntry?.entryId]);

  /** Scrolls the list so 	arget is the first visible row (touch scrolling). The highlight stays inside the visible rows. */
  const scrollTo = (target: number) => {
    const { items: list, selected: s, visible: shown } = latest.current;
    const next = Math.max(0, Math.min(Math.max(0, list.length - shown), target));
    setTop(next);
    if (s < next) setSelection(page.id, next);
    else if (s > next + shown - 1) setSelection(page.id, next + shown - 1);
  };

  // Latest values for the wheel and touch handlers, updated after each render (not during it).
  const latest = useRef({ items, selected, visible });
  useLayoutEffect(() => { latest.current = { items, selected, visible }; });

  const activate = async (item: MenuItem | undefined) => {
    if (!item) return;
    if (item.open) push(item.open());
    else if (item.action) await item.action();
  };

  useEffect(() => {
    if (!active) return;
    registerInput({
      scroll: (d) => {
        const { items: list, selected: s } = latest.current;
        if (!list.length) return;
        // A fast turn stops at the end first; the next click goes round to the other end.
        const last = list.length - 1;
        const from = Math.min(s, last);
        const to = from + d;
        setSelection(page.id, to > last ? (from === last ? 0 : last) : to < 0 ? (from === 0 ? last : 0) : to);
        if (letters) noteScroll(Math.abs(d));
      },
      select: () => void activate(latest.current.items[latest.current.selected]),
      // Left and right buttons change the highlighted setting (Settings rows); elsewhere they skip tracks.
      adjust: (dir) => {
        const item = latest.current.items[latest.current.selected];
        if (!item?.adjust) return false;
        item.adjust(dir);
        return true;
      },
    });
    return () => registerInput(null);
  }, [active, page.id, letters, noteScroll]);

  // Which letter to show: the sort's own text when the list has a sort (undefined when it isn't sorted by a name),
  // otherwise the label. Command rows (Play, Download) have none.
  const current = items[selected];
  const fastLetter =
    fast && letters && current && !current.header
      ? page.sort ? (current.sortText !== undefined ? indexChar(current.sortText) : null) : indexChar(current.label)
      : null;

  const showScrollbar = items.length > visible;
  const thumbHeight = showScrollbar ? Math.max(16, (visible / items.length) * height) : 0;
  const thumbTop = showScrollbar ? (firstRow / (items.length - visible)) * (height - thumbHeight) : 0;

  // Touch scrolling talks to this list through a module-level handler (see dragResponder): while this screen
  // is the active one, it tells the handler where the list is and how to scroll it.
  useLayoutEffect(() => {
    if (!active) return;
    dragHooks = {
      firstRow, rowHeight, scrollTo, noteScroll: letters ? noteScroll : () => {},
      count: items.length, visible, thumbHeight,
    };
  });
  const zoneRef = useRef<React.ComponentRef<typeof View>>(null);

  return (
    <View style={[styles.container, glass && styles.clear]} onLayout={(e) => setHeight(e.nativeEvent.layout.height)} {...dragResponder.panHandlers}>
      {loading ? (
        <View style={styles.center}><ActivityIndicator color={palette.spinner} /><Text style={styles.muted}>Loading…</Text></View>
      ) : error ? (
        <View style={styles.center}><Text style={styles.muted}>{error}</Text></View>
      ) : !items.length ? (
        <View style={styles.center}><Text style={styles.muted}>{page.empty ?? 'Empty'}</Text></View>
      ) : (
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <View style={{ flex: 1 }}>
            {items.slice(firstRow, firstRow + visible).map((item, i) => {
              const index = firstRow + i;
              const hi = index === selected;
              const ignored = !!item.ignoreId && effectiveIgnored(item.ignoreId, item.ignored);
              // On glass the grey is nearly invisible, so dimmed rows are normal text at half strength.
              const faded = glass && !hi && (item.dim || ignored);
              const color = hi ? palette.highlightText : faded ? palette.text : item.dim || ignored ? palette.dim : item.header ? palette.accent : palette.text;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => { setSelection(page.id, index); void activate(item); }}
                  style={[
                    styles.row,
                    { height: tiles ? rowHeight - TILE_GAP : rowHeight },
                    rich && !item.header && styles.richRow,
                    item.header && styles.headerRow,
                    glass && styles.glassRow,
                    item.groupEnd && styles.groupEnd,
                    item.indent && styles.indent,
                    faded && { opacity: 0.5 },
                    tiles && !item.header && { marginHorizontal: TILE_GAP, marginBottom: TILE_GAP, borderRadius: 10 },
                  ]}
                >
                  {!hi ? null : glass ? <GlassPane style={[styles.glassShape, tiles && { borderRadius: 10 }]} tint={palette.highlight[1]} />
                    : <LinearGradient colors={palette.highlight} style={StyleSheet.absoluteFill} />}
                  {!rich && item.thumb !== undefined ? (
                    <View style={styles.smallThumb}><Thumb uri={item.thumb} size={rowHeight - 6} palette={palette} small /></View>
                  ) : null}
                  {rich && !item.header ? <Thumb uri={item.thumb} size={tiles ? rowHeight - TILE_GAP : rowHeight - 4} palette={palette} tiles={tiles} /> : null}
                  {item.icon ? <Ionicons name={item.icon} size={17} color={color} style={styles.rowIcon} /> : null}
                  {rich && !item.header ? (
                    <View style={styles.richText}>
                      <Text numberOfLines={1} style={[styles.label, styles.richLabel, { color }, palette.font]}>{hi ? palette.marker : null}{item.label}</Text>
                      {item.subtitle ? (
                        <View style={styles.subtitleRow}>
                          {item.kind ? (
                            <Ionicons name={item.kind.icon} size={13} color={hi ? palette.highlightText : palette.subtitle} accessibilityLabel={item.kind.label} />
                          ) : null}
                          <Text numberOfLines={1} style={[styles.subtitle, { color: hi ? palette.highlightText : palette.subtitle }]}>{item.subtitle}</Text>
                        </View>
                      ) : null}
                    </View>
                  ) : (
                    <Text numberOfLines={1} style={[styles.label, { color }, palette.font]}>{hi ? palette.marker : null}{item.label}</Text>
                  )}
                  {item.detail ? <Text style={[styles.detail, { color: hi ? palette.highlightText : palette.muted }]}>{item.detail}</Text> : null}
                  {ignored ? <Ionicons name="ban" size={13} color={color} accessibilityLabel="Ignored" style={{ marginLeft: 5 }} /> : null}
                  {item.favId && effectiveFavorite(item.favId, item.favorite) ? (
                    <Ionicons name="heart" size={13} color={hi ? palette.highlightText : palette.bad} style={{ marginLeft: 5 }} />
                  ) : null}
                  {item.playing ? <Ionicons name="volume-high" size={14} color={color} style={{ marginLeft: 6 }} /> : null}
                  {(item.chevron ?? !!item.open) ? <Ionicons name="chevron-forward" size={16} color={color} style={{ marginLeft: 4 }} /> : null}
                </Pressable>
              );
            })}
          </View>
          {showScrollbar ? (
            <View style={[styles.scrollTrack, glass && styles.glassTrack]}>
              <View style={[styles.scrollThumb, { height: thumbHeight, top: thumbTop }]} />
            </View>
          ) : null}
          {showScrollbar ? (
            // An invisible, wider strip over the scrollbar that is easy to hit with a finger.
            <View
              ref={zoneRef}
              style={styles.scrollZone}
              onLayout={() => zoneRef.current?.measureInWindow((_x, y, _w, h) => { scrollbarBounds.top = y; scrollbarBounds.height = h; })}
              {...scrollbarResponder.panHandlers}
            />
          ) : null}
        </View>
      )}
      {fastLetter ? <LetterBadge letter={fastLetter} /> : null}
    </View>
  );
}

const RICH_VISIBLE = 4;
/** Glass lists of covers: the same gap on every side of the screen and between the covers. */
const TILE_GAP = 8;

/** What the finger-drag handler needs from the list that is on screen. */
interface DragHooks {
  firstRow: number;
  rowHeight: number;
  scrollTo: (firstRow: number) => void;
  noteScroll: (rows: number) => void;
  /** For the scrollbar: how many rows there are, how many show, and the height of the thumb. */
  count: number;
  visible: number;
  thumbHeight: number;
}
let dragHooks: DragHooks | null = null;

/**
 * Dragging a list with a finger scrolls it, a row for each row's height of movement; the highlight stays inside the
 * visible rows. It takes the touch over from the rows once the drag is clearly vertical. One handler for all lists:
 * only the one on screen gets touches.
 */
const dragResponder = (() => {
  let startRow = 0;
  let lastRows = 0;
  return PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
    onPanResponderGrant: () => { startRow = dragHooks?.firstRow ?? 0; lastRows = 0; },
    onPanResponderMove: (_e, g) => {
      const hooks = dragHooks;
      if (!hooks) return;
      const rows = Math.round(-g.dy / (hooks.rowHeight || 1));
      hooks.scrollTo(startRow + rows);
      if (rows !== lastRows) hooks.noteScroll(Math.abs(rows - lastRows));
      lastRows = rows;
    },
  });
})();
/** Where the scrollbar's touch area is on screen (window coordinates). */
const scrollbarBounds = { top: 0, height: 1 };

/**
 * The scrollbar can be grabbed: a finger on the strip along the right edge puts the thumb under the finger, and the
 * list moves to match. Dragging along the strip scrolls through the whole list, handy for long ones.
 */
const scrollbarResponder = (() => {
  let lastRow = -1;
  const moveTo = (y: number) => {
    const hooks = dragHooks;
    if (!hooks) return;
    const travel = Math.max(1, scrollbarBounds.height - hooks.thumbHeight);
    const ratio = Math.max(0, Math.min(1, (y - scrollbarBounds.top - hooks.thumbHeight / 2) / travel));
    const row = Math.round(ratio * Math.max(0, hooks.count - hooks.visible));
    hooks.scrollTo(row);
    if (row !== lastRow) hooks.noteScroll(lastRow < 0 ? 2 : Math.abs(row - lastRow));
    lastRow = row;
  };
  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (_e, g) => { lastRow = -1; moveTo(g.y0); },
    onPanResponderMove: (_e, g) => moveTo(g.moveY),
  });
})();

/** Cover thumbnail, a little smaller than its row so neighbouring covers don't touch. */
function Thumb({ uri, size, palette, tiles, small }: { uri?: string | null; size: number; palette: Palette; tiles?: boolean; small?: boolean }) {
  return (
    <View style={{ width: size, height: size, margin: tiles || small ? 0 : 2, borderRadius: tiles ? 10 : 0, overflow: 'hidden', backgroundColor: palette.placeholderBg, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? (
        <ExpoImage source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="disk" />
      ) : (
        <Ionicons name="musical-notes" size={size * 0.4} color={palette.placeholderIcon} />
      )}
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg },
  clear: { backgroundColor: 'transparent' },
  glassRow: { marginHorizontal: 6, borderRadius: 13, overflow: 'hidden', borderBottomWidth: 0, backgroundColor: 'transparent' },
  glassShape: { borderRadius: 13 },
  glassTrack: { width: 6, borderLeftWidth: 0, backgroundColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12, gap: 8 },
  muted: { color: p.muted, textAlign: 'center' },
  row: { height: screen.rowHeight, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  richRow: { paddingLeft: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: p.separator },
  richText: { flex: 1, paddingLeft: 8, justifyContent: 'center' },
  richLabel: { flex: 0, fontSize: 17 },
  subtitleRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 },
  subtitle: { flexShrink: 1, fontSize: 14, fontWeight: '500' },
  indent: { paddingLeft: 22 },
  // Play / Play Shuffled / Download: tinted, with an icon, and a heavier line under the group.
  headerRow: { backgroundColor: p.actionBg },
  groupEnd: { borderBottomWidth: 2, borderBottomColor: p.actionLine },
  rowIcon: { marginRight: 8, width: 18 },
  // The small picture in front of a song or artist, with its corners barely rounded.
  smallThumb: { marginRight: 8, borderRadius: 4, overflow: 'hidden' },
  label: { flex: 1, fontSize: 16, fontWeight: '700' },
  detail: { fontSize: 13, fontWeight: '600', marginLeft: 6 },
  scrollZone: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 22 },
  scrollTrack: { width: 10, borderLeftWidth: 1, borderColor: p.scrollEdge, backgroundColor: p.scrollTrack },
  scrollThumb: { position: 'absolute', left: 1, right: 1, backgroundColor: p.scrollThumb },
});