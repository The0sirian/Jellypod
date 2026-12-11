import { useEffect, useState } from 'react';
import { Text, TextInput } from 'react-native';
import { List, Row, Section, SwitchRow, useColors } from '../../src/appSettings/List';
import { QUICK_SLOTS, quickAction, type QuickPick } from '../../src/core/picks';
import * as library from '../../src/core/library';
import { settingsStore, updateSettings } from '../../src/core/settings';
import { nativeGaplessAvailable } from '../../src/player/nativeGapless';
import { syncQuickActions } from '../../src/shortcuts/quickActions';

/** More matches than this are not listed: type to narrow it down. */
const SHOWN = 50;

const SLOTS = Array.from({ length: QUICK_SLOTS }, (_, i) => i);
const KIND = { album: 'Album', playlist: 'Playlist' };
const FIXED: QuickPick[] = [{ kind: 'random-album' }, { kind: 'shuffle-all' }, { kind: 'favorites' }];

/** What a long press on the app icon offers. */
export default function QuickActions() {
  const c = useColors();
  const picks = settingsStore.use((s) => s.quickSlots);
  const [slot, setSlot] = useState<number | null>(null);
  const [typed, setTyped] = useState('');
  const [all, setAll] = useState<Extract<QuickPick, { id: string }>[] | 'failed' | null>(null);

  useEffect(() => {
    Promise.all([library.playlists(), library.albums()])
      .then(([playlists, albums]) => setAll([
        ...playlists.map((p) => ({ kind: 'playlist' as const, id: p.id, name: p.name })),
        ...albums.map((a) => ({ kind: 'album' as const, id: a.id, name: a.name })),
      ]))
      .catch(() => setAll('failed'));
  }, []);

  const save = (at: number, pick: QuickPick | null) => {
    updateSettings({ quickSlots: SLOTS.map((i) => (i === at ? pick : picks[i] ?? null)) });
    syncQuickActions();
  };
  const choose = (pick: QuickPick | null) => {
    if (slot !== null) save(slot, pick);
    setSlot(null);
    setTyped('');
  };
  const wanted = typed.trim().toLowerCase();
  const found = Array.isArray(all) ? all.filter((p) => p.name.toLowerCase().includes(wanted)) : [];

  if (slot !== null) {
    const now = picks[slot];
    return (
      <List>
        <Section>
          <Row label="Nothing" checked={!now} onPress={() => choose(null)} />
          {FIXED.map((p) => <Row key={p.kind} label={quickAction(p).title} checked={now?.kind === p.kind} onPress={() => choose(p)} />)}
          <Row label="Cancel" tone="action" onPress={() => setSlot(null)} />
        </Section>
        <TextInput
          value={typed} onChangeText={setTyped} placeholder="Search playlists and albums" placeholderTextColor={c.muted} autoCorrect={false} clearButtonMode="while-editing"
          style={{ backgroundColor: c.row, color: c.text, borderRadius: 10, padding: 12, fontSize: 17, marginBottom: 16 }}
        />
        <Section title={all === null ? 'LOADING…' : all === 'failed' ? 'COULDN’T LOAD' : found.length > SHOWN ? `FIRST ${SHOWN} OF ${found.length}` : undefined}>
          {found.slice(0, SHOWN).map((p) => (
            <Row key={p.id} label={p.name} value={KIND[p.kind]} checked={!!now && 'id' in now && now.id === p.id} onPress={() => choose(p)} />
          ))}
        </Section>
      </List>
    );
  }
  return (
    <List>
      {SLOTS.map((i) => {
        const p = picks[i];
        return (
          <Section key={i} title={`ACTION ${i + 1}`}>
            <Row link label={p ? quickAction(p).title : 'Nothing'} value={p && 'id' in p ? KIND[p.kind] : undefined} onPress={() => setSlot(i)} />
            {p && 'id' in p ? <SwitchRow label="Shuffle" on={!!p.shuffle} onChange={(shuffle) => save(i, { ...p, shuffle })} /> : null}
          </Section>
        );
      })}
      {nativeGaplessAvailable ? null : <Text style={{ color: c.muted, marginHorizontal: 16 }}>Quick actions only appear on the installed app, not in Expo Go.</Text>}
    </List>
  );
}
