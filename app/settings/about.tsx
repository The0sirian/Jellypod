import Constants from 'expo-constants';
import { List, Row, Section } from '../../src/appSettings/List';
import { getCurrent } from '../../src/auth/SessionContext';
import { downloadStore } from '../../src/downloads/manager';
import { formatBytes } from '../../src/lib/store';
import { networkStore } from '../../src/sync/sync';

export default function About() {
  const done = Object.values(downloadStore.use((s) => s.rows)).filter((r) => r.status === 'done');
  const online = networkStore.use((s) => s.online);
  const { session } = getCurrent();
  const info: [string, string][] = [
    ['Server', session?.serverUrl.replace(/^https?:\/\//, '') ?? '-'],
    ['User', session?.userName ?? '-'],
    ['Songs', String(done.length)],
    ['Used', formatBytes(done.reduce((n, r) => n + r.bytes_written, 0))],
    ['Network', online ? 'Online' : 'Offline'],
    ['Version', Constants.expoConfig?.version ?? '1.0.0'],
  ];
  return <List><Section>{info.map(([label, value]) => <Row key={label} label={label} value={value} />)}</Section></List>;
}
