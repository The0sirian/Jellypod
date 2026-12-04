import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { getLibraries } from '../../src/api/library';
import { List, Row, Section, useColors } from '../../src/appSettings/List';
import { getCurrent } from '../../src/auth/SessionContext';
import { callMusicAssistant, loadMusicAssistant, speakersConfigured } from '../../src/core/musicAssistant';
import { settingsStore } from '../../src/core/settings';
import { networkStore } from '../../src/sync/sync';

type Result = { ok: boolean; text: string };

const failed = (e: unknown): Result => ({ ok: false, text: e instanceof Error ? e.message : String(e) });

async function checkJellyfin(): Promise<Result> {
  const { api, session } = getCurrent();
  if (!api || !session) return { ok: false, text: 'Not signed in' };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('No answer')), 8000); });
  try {
    await Promise.race([getLibraries(api, session.userId), late]);
    return { ok: true, text: 'Working' };
  } catch (e) {
    const status = (e as { response?: { status?: number } }).response?.status;
    if (status === 401) return { ok: false, text: 'Sign in again' };
    return status ? { ok: false, text: `Error ${status}` } : { ok: false, text: 'Can’t reach it' };
  } finally {
    clearTimeout(timer);
  }
}

async function checkSpeakers(): Promise<Result> {
  await loadMusicAssistant();
  if (!speakersConfigured()) return { ok: true, text: 'Not set up' };
  return callMusicAssistant('players/all').then(() => ({ ok: true, text: 'Working' }), failed);
}

/** Says which part is the problem: the phone's network, Jellyfin or Music Assistant. */
export default function Connection() {
  const c = useColors();
  const online = networkStore.use((s) => s.deviceOnline);
  const wifi = networkStore.use((s) => s.wifi);
  const offlineMode = settingsStore.use((s) => s.offlineMode);
  const [run, setRun] = useState(0);
  const [server, setServer] = useState<Result | null>(null);
  const [speakers, setSpeakers] = useState<Result | null>(null);

  useEffect(() => {
    if (offlineMode) return;
    let alive = true;
    checkJellyfin().then((r) => { if (alive) setServer(r); });
    checkSpeakers().then((r) => { if (alive) setSpeakers(r); }, (e) => { if (alive) setSpeakers(failed(e)); });
    return () => { alive = false; };
  }, [run, offlineMode]);

  const show = (r: Result | null) => (offlineMode ? 'Not checked' : r ? `${r.ok ? '✓' : '✗'} ${r.text}` : 'Checking…');
  const again = () => { setServer(null); setSpeakers(null); setRun(run + 1); };

  return (
    <List>
      <Section>
        <Row label="Phone Network" value={!online ? '✗ No connection' : wifi ? '✓ Wi-Fi' : '✓ Mobile data'} />
        <Row label="Jellyfin" value={show(server)} />
        <Row label="Music Assistant" value={show(speakers)} />
      </Section>
      {offlineMode ? <Text style={[styles.note, { color: c.muted }]}>Offline Mode is on, so the app makes no requests.</Text> : null}
      <Section>
        <Row label="Check Again" tone="action" disabled={offlineMode} onPress={again} />
      </Section>
    </List>
  );
}

const styles = StyleSheet.create({ note: { fontSize: 13, marginHorizontal: 16, marginBottom: 16 } });
