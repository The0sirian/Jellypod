import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput } from 'react-native';
import { List, Row, Section, SwitchRow, useColors } from '../../src/appSettings/List';
import { forgetMusicAssistant, listAllSpeakers, loadMusicAssistant, maStore, saveMusicAssistant, setSpeakerShown, speakersConfigured, type Speaker } from '../../src/core/musicAssistant';
import { deleteGroup } from '../../src/core/speakerGroup';

export default function MusicAssistantSettings() {
  const c = useColors();
  const [server, setServer] = useState(maStore.get().server);
  const [token, setToken] = useState(maStore.get().token);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const saved = maStore.use((s) => !!s.token);

  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  const hidden = maStore.use((s) => s.hidden);
  const byName = (list: Speaker[]) => [...list].sort((a, b) => a.name.localeCompare(b.name));

  useEffect(() => {
    void loadMusicAssistant().then(async () => {
      setServer(maStore.get().server);
      setToken(maStore.get().token);
      if (speakersConfigured()) setSpeakers(byName(await listAllSpeakers()));
    }).catch((e) => setStatus(e instanceof Error ? e.message : String(e)));
  }, []);

  const groups = maStore.use((s) => s.groups);
  const confirmDelete = (name: string) => Alert.alert(`Delete ${name}?`, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => void deleteGroup(name) },
  ]);
  const connect = async () => {
    setBusy(true);
    setStatus('Connecting…');
    try {
      await saveMusicAssistant({ server: server.trim(), token: token.trim() });
      const found = byName(await listAllSpeakers());
      setSpeakers(found);
      setStatus(found.length ? 'Connected.' : 'Connected, but there are no speakers.');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };
  const forget = () => {
    void forgetMusicAssistant();
    setServer('');
    setToken('');
    setStatus('');
    setSpeakers([]);
  };
  const input = [styles.input, { color: c.text, backgroundColor: c.row }];

  return (
    <List>
      <TextInput style={input} value={server} onChangeText={setServer} placeholder="Server, e.g. 192.168.1.10:8095"
        placeholderTextColor={c.muted} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
      <TextInput style={input} value={token} onChangeText={setToken} placeholder="Long-lived access token"
        placeholderTextColor={c.muted} autoCapitalize="none" autoCorrect={false} secureTextEntry />
      <Section>
        <Row label="Connect" tone="action" disabled={busy || !server.trim() || !token.trim()} onPress={() => void connect()} />
        {saved ? <Row label="Forget" tone="destructive" onPress={forget} /> : null}
      </Section>
      <Text style={[styles.status, { color: c.muted }]}>{status}</Text>
      {groups.length ? (
        <Section title="SAVED GROUPS">
          {groups.map((g) => <Row key={g.name} label={g.name} value="Delete" onPress={() => confirmDelete(g.name)} />)}
        </Section>
      ) : null}
      {speakers.length ? (
        <Section title="SHOWN SPEAKERS">
          {speakers.map((s) => (
            <SwitchRow key={s.player_id} label={s.name} on={!hidden.includes(s.player_id)} onChange={(on) => void setSpeakerShown(s.player_id, on)} />
          ))}
        </Section>
      ) : null}
    </List>
  );
}

const styles = StyleSheet.create({
  input: { fontSize: 17, padding: 12, borderRadius: 12, marginBottom: 12 },
  status: { fontSize: 13, marginHorizontal: 16, marginBottom: 16 },
});
