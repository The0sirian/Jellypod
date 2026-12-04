import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Track } from '../../api/types';
import { getHistory } from '../../db/database';
import { registerInput } from '../../core/nav';
import { playAlbumNow } from '../../core/pages';
import { playQueue } from '../../player/player';
import { useThemedStyles, type Palette } from './theme';

/** Now Playing with nothing playing: says so, and offers to pick up where you were. */
export function IdleNowPlaying({ active }: { active: boolean }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const [history, setHistory] = useState<Track[]>([]);
  const [selected, setSelected] = useState(0);

  useEffect(() => { void getHistory(100).then(setHistory).catch(() => {}); }, []);

  const last = history[0];
  const album = history.find((t) => t.albumId);
  const choices = [
    ...(last ? [{ label: 'Play Last Song', detail: last.name, run: () => playQueue([last], 0) }] : []),
    ...(album ? [{ label: 'Play Last Album', detail: album.albumName ?? '', run: () => playAlbumNow(album.albumId!) }] : []),
  ];
  const latest = useRef({ choices, selected });
  useEffect(() => { latest.current = { choices, selected }; });

  useEffect(() => {
    if (!active) return;
    registerInput({
      scroll: (d) => setSelected((s) => Math.max(0, Math.min(latest.current.choices.length - 1, s + Math.sign(d)))),
      select: () => void latest.current.choices[latest.current.selected]?.run(),
    });
    return () => registerInput(null);
  }, [active]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Nothing playing</Text>
      {choices.map((c, i) => (
        <Pressable key={c.label} style={styles.row} onPress={() => void c.run()}>
          {i === selected ? <LinearGradient colors={palette.highlight} style={StyleSheet.absoluteFill} /> : null}
          <Text style={[styles.label, i === selected && styles.light]}>{c.label}</Text>
          <Text numberOfLines={1} style={[styles.detail, i === selected && styles.light]}>{c.detail}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg, justifyContent: 'center', gap: 4 },
  title: { textAlign: 'center', fontSize: 17, fontWeight: '800', color: p.muted, marginBottom: 10 },
  row: { paddingHorizontal: 12, paddingVertical: 5 },
  label: { fontSize: 16, fontWeight: '700', color: p.text },
  detail: { fontSize: 13, fontWeight: '500', color: p.subtitle },
  light: { color: '#fff' },
});
