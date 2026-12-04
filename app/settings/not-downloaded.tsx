import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { getAllAlbums, getAlbumTracks, getItemsByIds, getSongs, toTrack } from '../../src/api/library';
import type { Album, Track } from '../../src/api/types';
import { Row, useColors } from '../../src/appSettings/List';
import { getCurrent } from '../../src/auth/SessionContext';
import { downloadStore, downloadTracks } from '../../src/downloads/manager';

type Kind = 'albums' | 'songs';

async function load() {
  const { api, session } = getCurrent();
  if (!api || !session) throw new Error('Not signed in');
  const [albums, songs] = await Promise.all([getAllAlbums(api, session.userId), getSongs(api, session.userId, { limit: 100000 })]);
  return { albums, songs };
}

/** Fetched again on tap: the file type, which names the downloaded file, only comes with these requests. */
async function download(album: Album | null, song?: Track) {
  const { api, session } = getCurrent();
  if (!api || !session) return;
  const tracks = album ? await getAlbumTracks(api, session.userId, album.id) : (await getItemsByIds(api, session.userId, [song!.id])).map(toTrack);
  // A single song brings its album along, for the cover offline.
  const of = album ?? (await getAllAlbums(api, session.userId)).find((a) => a.id === song!.albumId) ?? null;
  await downloadTracks(of, tracks);
}

/** The albums and songs that aren't (completely) on the phone. Tap one to download it. */
export default function NotDownloaded() {
  const c = useColors();
  const rows = downloadStore.use((s) => s.rows);
  const [data, setData] = useState<{ albums: Album[]; songs: Track[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>('albums');
  useEffect(() => {
    load().then(setData, (e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const missing = data?.songs.filter((t) => !rows[t.id]) ?? [];
  const count = new Map<string, number>();
  for (const t of missing) if (t.albumId) count.set(t.albumId, (count.get(t.albumId) ?? 0) + 1);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  const items = kind === 'albums'
    ? (data?.albums ?? []).filter((a) => count.has(a.id)).map((a) => ({
      key: a.id, label: a.name, value: `${count.get(a.id)} songs`, run: () => void download(a).catch(fail),
    }))
    : missing.map((t) => ({ key: t.id, label: t.name, value: t.artist, run: () => void download(null, t).catch(fail) }));

  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      data={items}
      ListHeaderComponent={(
        <View style={[styles.header, { backgroundColor: c.row }]}>
          <Row label="Albums" checked={kind === 'albums'} onPress={() => setKind('albums')} />
          <Row label="Songs" checked={kind === 'songs'} onPress={() => setKind('songs')} />
          {error || !data || !items.length ? <Row label={error ?? (data ? 'Everything is downloaded' : 'Loading…')} /> : null}
        </View>
      )}
      renderItem={({ item }) => (
        <View style={{ backgroundColor: c.row, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
          <Row label={item.label} value={item.value} onPress={item.run} />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingBottom: 40 },
  header: { borderRadius: 12, overflow: 'hidden', marginBottom: 24 },
});
