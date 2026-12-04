import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { List, Row, Section } from '../../src/appSettings/List';
import { getCachedAlbums, getCachedTracks } from '../../src/db/database';
import { downloadStore, removeDownload } from '../../src/downloads/manager';
import { formatBytes } from '../../src/lib/store';

/** What the downloads take, per album, biggest first. Tap an album to remove it. */
export default function Storage() {
  const rows = Object.values(downloadStore.use((s) => s.rows));
  const [names, setNames] = useState<{ albums: Record<string, string>; tracks: Record<string, string> }>({ albums: {}, tracks: {} });
  useEffect(() => {
    Promise.all([getCachedAlbums(), getCachedTracks()]).then(([albums, tracks]) => setNames({
      albums: Object.fromEntries(albums.map((a) => [a.id, a.name])),
      tracks: Object.fromEntries(tracks.map((t) => [t.id, t.name])),
    }), () => {});
  }, [rows.length]);

  const groups = new Map<string, { bytes: number; ids: string[] }>();
  for (const r of rows) {
    const key = r.album_id ?? r.item_id;
    const g = groups.get(key) ?? { bytes: 0, ids: [] };
    g.bytes += r.bytes_written;
    g.ids.push(r.item_id);
    groups.set(key, g);
  }
  const list = [...groups].sort((a, b) => b[1].bytes - a[1].bytes);
  if (!list.length) return <List><Section><Row label="Nothing downloaded" /></Section></List>;

  const remove = (name: string, ids: string[]) => Alert.alert(`Remove ${name}?`, `${ids.length} downloaded song(s)`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => void Promise.all(ids.map(removeDownload)) },
  ]);

  return (
    <List>
      <Section>
        <Row label="Total" value={formatBytes(list.reduce((n, [, g]) => n + g.bytes, 0))} />
      </Section>
      <Section title="BY ALBUM">
        {list.map(([key, g]) => {
          const name = names.albums[key] ?? names.tracks[key] ?? 'Unknown';
          return <Row key={key} label={name} value={formatBytes(g.bytes)} onPress={() => remove(name, g.ids)} />;
        })}
      </Section>
    </List>
  );
}
