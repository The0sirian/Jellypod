import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Track } from '../../api/types';
import { getHistory } from '../../db/database';
import { busyStore, registerInput } from '../../core/nav';
import { openPlaylists, playAlbumNow, startRandomAlbum, startRandomPlaylist } from '../../core/pages';
import { playQueue } from '../../player/player';
import { useThemedStyles, type Palette } from './theme';

/** Lies over an empty Now Playing: offers to pick up where you were, or to start something. */
export function IdleNowPlaying({ active }: { active: boolean }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  const [history, setHistory] = useState<Track[]>([]);
  const [selected, setSelected] = useState(0);

  useEffect(() => { void getHistory(100).then(setHistory).catch(() => {}); }, []);

  const last = history[0];
  const album = history.find((t) => t.albumId);
  const choices: { label: string; detail: string; run: () => unknown }[] = [
    ...(last ? [{ label: 'Play Last Song', detail: last.name, run: () => playQueue([last], 0) }] : []),
    ...(album ? [{ label: 'Play Last Album', detail: album.albumName ?? '', run: () => playAlbumNow(album.albumId!) }] : []),
  ];
  const busy = busyStore.use((s) => s.key);
  const random = (key: string, label: string, run: () => unknown) =>
    ({ label: busy === key ? 'Loading…' : busy === `${key}:failed` ? 'Failed' : label, detail: '', run });
  choices.push(
    random('random-album', 'Random Album', startRandomAlbum),
    random('random-playlist', 'Random Playlist', startRandomPlaylist),
    { label: 'Playlists', detail: '', run: openPlaylists },
  );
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
      <View style={styles.shade} />
      <Text style={styles.title}>Nothing playing</Text>
      {choices.map((c, i) => (
        <Pressable key={i} style={styles.row} onPress={() => void c.run()}>
          {i === selected ? <LinearGradient colors={palette.highlight} style={StyleSheet.absoluteFill} /> : null}
          <Text style={[styles.label, i === selected && styles.light]}>{c.label}</Text>
          <Text numberOfLines={1} style={[styles.detail, i === selected && styles.light]}>{c.detail}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { ...StyleSheet.absoluteFill, justifyContent: 'center', gap: 2 },
  // The empty player shows faintly through.
  shade: { ...StyleSheet.absoluteFill, backgroundColor: p.bg, opacity: 0.78 },
  title: { textAlign: 'center', fontSize: 17, fontWeight: '800', color: p.muted, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 5 },
  label: { fontSize: 16, fontWeight: '700', color: p.text },
  detail: { flex: 1, textAlign: 'right', fontSize: 13, fontWeight: '500', color: p.subtitle },
  light: { color: '#fff' },
});
