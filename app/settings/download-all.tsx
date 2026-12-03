import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { List, Row, Section } from '../../src/appSettings/List';
import { downloadAllStore, loadAlbumGroups, startDownloadAll, stopDownloadAll, type AlbumGroup } from '../../src/downloads/downloadAll';
import { downloadStore } from '../../src/downloads/manager';

const start = (letters: string[]) =>
  void startDownloadAll(letters).catch((e) => console.warn('[download all] failed:', e instanceof Error ? e.message : e));

/** "All Music", or one letter at a time. Choosing more while one is running adds them to the line. */
export default function DownloadAll() {
  const [groups, setGroups] = useState<AlbumGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const job = downloadAllStore.use((s) => s);
  const rows = downloadStore.use((s) => s.rows);
  useEffect(() => {
    loadAlbumGroups().then(setGroups, (e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  if (!groups?.length) {
    return <List><Section><Row label={error ?? (groups ? 'No albums found' : 'Loading…')} /></Section></List>;
  }
  const started = new Set(Object.values(rows).map((r) => r.album_id));
  const total = groups.reduce((n, g) => n + g.albums.length, 0);
  const everything = () => Alert.alert('Download Everything?', `${total} albums`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Download All Music', onPress: () => start(groups.map((g) => g.letter)) },
  ]);

  return (
    <List>
      <Section>
        {job.running ? (
          <Row label="Stop" tone="destructive" value={job.letter ? `${job.letter} · ${job.albumsDone}/${job.albumsTotal}` : 'Preparing…'} onPress={stopDownloadAll} />
        ) : null}
        <Row label="All Music" tone="action" value={`${total} albums`} onPress={everything} />
      </Section>
      <Section>
        {groups.map((g) => (
          <Row key={g.letter} label={`All ${g.letter}`} onPress={() => start([g.letter])}
            value={job.letter === g.letter ? `${job.albumsDone}/${job.albumsTotal}`
              : job.queue.includes(g.letter) ? 'Queued'
                : `${g.albums.filter((a) => started.has(a.id)).length}/${g.albums.length}`} />
        ))}
      </Section>
    </List>
  );
}
