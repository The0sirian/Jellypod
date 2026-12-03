import { useMemo, useRef, useState, type ComponentRef, type ReactElement, type ReactNode } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { sections } from './sections';
import { ACCENT, useMusicColors } from './theme';

const LETTER_HEIGHT = 32;

interface Props<T> {
  items: T[];
  /** Given when the list is sorted by name: letter headers and the A–Z strip. */
  letter?: (item: T) => string;
  /** 1 for rows, 2 for the album grid. */
  columns?: number;
  rowHeight: number;
  rowStyle?: object;
  renderItem: (item: T, index: number) => ReactNode;
  keyOf: (item: T) => string;
  header?: ReactElement;
  empty: ReactElement;
}

type Line<T> = { key: string; title: string } | { key: string; items: { item: T; index: number }[] };

/** A long list whose lines all have a known height, so only what is visible is drawn and the strip can jump. */
export function IndexedList<T>({ items, letter, columns = 1, rowHeight, rowStyle, renderItem, keyOf, header, empty }: Props<T>) {
  const c = useMusicColors();
  const list = useRef<FlatList<Line<T>>>(null);
  const [headerHeight, setHeaderHeight] = useState(0);

  const { lines, offsets, letters } = useMemo(() => {
    const lines: Line<T>[] = [];
    const letters: { title: string; line: number }[] = [];
    const numbered = items.map((item, index) => ({ item, index }));
    const groups = letter ? sections(numbered, (n) => letter(n.item)) : [{ title: '', data: numbered }];
    for (const group of groups) {
      if (letter) {
        letters.push({ title: group.title, line: lines.length });
        lines.push({ key: `letter-${lines.length}`, title: group.title });
      }
      for (let i = 0; i < group.data.length; i += columns) {
        const part = group.data.slice(i, i + columns);
        // The same song can be in a playlist twice, so the position is part of the key.
        lines.push({ key: `${keyOf(part[0].item)}-${part[0].index}`, items: part });
      }
    }
    const offsets: number[] = [];
    let at = 0;
    for (const line of lines) {
      offsets.push(at);
      at += 'title' in line ? LETTER_HEIGHT : rowHeight;
    }
    return { lines, offsets, letters };
  }, [items, letter, columns, rowHeight, keyOf]);

  const strip = useRef<ComponentRef<typeof View>>(null);
  const place = useRef({ top: 0, height: 1 });
  const jump = (pageY: number) => {
    const at = Math.floor(((pageY - place.current.top) / place.current.height) * letters.length);
    const target = letters[Math.max(0, Math.min(letters.length - 1, at))];
    if (target) list.current?.scrollToIndex({ index: target.line, animated: false });
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} collapsable={false}>
      <FlatList
        ref={list}
        data={lines}
        keyExtractor={(l) => l.key}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={<View onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>{header}</View>}
        ListEmptyComponent={empty}
        getItemLayout={(_d, i) => ({
          index: i,
          offset: headerHeight + (offsets[i] ?? 0),
          length: lines[i] && 'title' in lines[i] ? LETTER_HEIGHT : rowHeight,
        })}
        renderItem={({ item: line }) => ('title' in line ? (
          <Text style={[styles.letter, { color: c.text }]}>{line.title}</Text>
        ) : (
          <View style={[{ height: rowHeight }, rowStyle]}>
            {line.items.map(({ item, index }) => <View key={index} style={columns === 1 ? { flex: 1 } : null}>{renderItem(item, index)}</View>)}
          </View>
        ))}
      />
      {letters.length > 1 ? (
        <View style={styles.stripArea} pointerEvents="box-none">
          <View
            ref={strip}
            onStartShouldSetResponder={() => true}
            onResponderTerminationRequest={() => false}
            onResponderGrant={(e) => {
              const y = e.nativeEvent.pageY;
              strip.current?.measureInWindow((_x: number, top: number, _w: number, height: number) => {
                place.current = { top, height };
                jump(y);
              });
            }}
            onResponderMove={(e) => jump(e.nativeEvent.pageY)}
          >
            {letters.map((l) => <Text key={l.line} style={styles.stripLetter}>{l.title}</Text>)}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  letter: { height: LETTER_HEIGHT, fontSize: 19, fontWeight: '700', paddingHorizontal: 20, paddingTop: 6 },
  stripArea: { position: 'absolute', right: 2, top: 0, bottom: 0, justifyContent: 'center' },
  stripLetter: { color: ACCENT, fontSize: 11, fontWeight: '600', textAlign: 'center', width: 18, lineHeight: 14 },
});
