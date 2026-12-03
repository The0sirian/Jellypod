import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { List, Row, Section } from '../../src/appSettings/List';
import { getCachedTracks, type DownloadRow } from '../../src/db/database';
import { downloadBlock, downloadStore, pauseDownload, removeDownload, resumeDownload } from '../../src/downloads/manager';
import { networkStore } from '../../src/sync/sync';

function detail(r: DownloadRow): string {
  const pct = r.bytes_total ? Math.round((r.bytes_written / r.bytes_total) * 100) : 0;
  const block = downloadBlock();
  switch (r.status) {
    case 'downloading': return `${pct}%`;
    case 'queued': return block === 'wifi' ? 'Waiting for Wi-Fi' : block === 'offline' ? 'Offline' : 'Queued';
    case 'paused': return `Paused ${pct}%`;
    case 'error': return 'Failed';
    default: return '';
  }
}

export default function DownloadQueue() {
  const rows = downloadStore.use((s) => s.rows);
  networkStore.use((s) => `${s.online}-${s.wifi}`);
  const [names, setNames] = useState<Record<string, string>>({});
  const pending = Object.values(rows).filter((r) => r.status !== 'done').sort((a, b) => a.created_at - b.created_at);
  useEffect(() => {
    getCachedTracks().then((tracks) => setNames(Object.fromEntries(tracks.map((t) => [t.id, t.name]))), () => {});
  }, [pending.length]);

  if (!pending.length) return <List><Section><Row label="Queue is empty" /></Section></List>;
  const cancelAll = () => Alert.alert('Cancel All Downloads?', undefined, [
    { text: 'Keep', style: 'cancel' },
    { text: 'Cancel All', style: 'destructive', onPress: () => void Promise.all(pending.map((r) => removeDownload(r.item_id))) },
  ]);

  return (
    <List>
      <Section>
        {pending.map((r) => (
          // Tap: pause a running download, resume or retry a stopped one.
          <Row key={r.item_id} label={names[r.item_id] ?? r.item_id} value={detail(r)}
            onPress={() => void (r.status === 'downloading' || r.status === 'queued' ? pauseDownload(r.item_id) : resumeDownload(r.item_id))} />
        ))}
      </Section>
      <Section><Row label="Cancel All" tone="destructive" onPress={cancelAll} /></Section>
    </List>
  );
}
