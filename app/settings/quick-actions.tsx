import { useEffect, useState } from 'react';
import { Text, TextInput } from 'react-native';
import { List, Row, Section, useColors } from '../../src/appSettings/List';
import type { QuickPick } from '../../src/core/picks';
import * as library from '../../src/core/library';
import { settingsStore, updateSettings } from '../../src/core/settings';
import { nativeGaplessAvailable } from '../../src/player/nativeGapless';
import { syncQuickActions } from '../../src/shortcuts/quickActions';

/** More matches than this are not listed: type to narrow it down. */
const SHOWN = 50;

/** The two albums or playlists a long press on the app icon offers, next to Random Album. */
export default function QuickActions() {
  const c = useColors();
  const picks = settingsStore.use((s) => s.quickPicks);
  const [slot, setSlot] = useState<number | null>(null);
  const [typed, setTyped] = useState('');
  const [all, setAll] = useState<QuickPick[] | 'failed' | null>(null);

  useEffect(() => {
    Promise.all([library.playlists(), library.albums()])
      .then(([playlists, albums]) => setAll([
        ...playlists.map((p): QuickPick => ({ kind: 'playlist', id: p.id, name: p.name })),
        ...albums.map((a): QuickPick => ({ kind: 'album', id: a.id, name: a.name })),
      ]))
      .catch(() => setAll('failed'));
  }, []);

  const choose = (pick: QuickPick | null) => {
    updateSettings({ quickPicks: [0, 1].map((i) => (i === slot ? pick : picks[i] ?? null)) });
    syncQuickActions();
    setSlot(null);
    setTyped('');
  };
  const wanted = typed.trim().toLowerCase();
  const found = Array.isArray(all) ? all.filter((p) => p.name.toLowerCase().includes(wanted)) : [];

  if (slot !== null) {
    return (
      <List>
        <TextInput
          value={typed} onChangeText={setTyped} placeholder="Search" placeholderTextColor={c.muted} autoCorrect={false} clearButtonMode="while-editing"
          style={{ backgroundColor: c.row, color: c.text, borderRadius: 10, padding: 12, fontSize: 17, marginBottom: 16 }}
        />
        <Section>
          <Row label="None" onPress={() => choose(null)} />
          <Row label="Cancel" tone="action" onPress={() => setSlot(null)} />
        </Section>
        <Section title={all === null ? 'LOADING…' : all === 'failed' ? 'COULDN’T LOAD' : found.length > SHOWN ? `FIRST ${SHOWN} OF ${found.length}` : undefined}>
          {found.slice(0, SHOWN).map((p) => (
            <Row key={p.id} label={p.name} value={p.kind === 'album' ? 'Album' : 'Playlist'} checked={picks[slot]?.id === p.id} onPress={() => choose(p)} />
          ))}
        </Section>
      </List>
    );
  }
  return (
    <List>
      <Section title="LONG PRESS ON THE APP ICON">
        <Row label="Random Album" />
        {[0, 1].map((i) => <Row key={i} link label={picks[i]?.name ?? 'Choose…'} value={picks[i] ? (picks[i].kind === 'album' ? 'Album' : 'Playlist') : undefined} onPress={() => setSlot(i)} />)}
      </Section>
      {nativeGaplessAvailable ? null : <Text style={{ color: c.muted, marginHorizontal: 16 }}>Quick actions only appear on the installed app, not in Expo Go.</Text>}
    </List>
  );
}
