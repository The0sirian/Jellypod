import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { List, Row, Section, useColors } from '../../src/appSettings/List';
import { forgetMusicAssistant, listSpeakers, loadMusicAssistant, maStore, saveMusicAssistant } from '../../src/core/musicAssistant';

export default function MusicAssistantSettings() {
  const c = useColors();
  const [server, setServer] = useState(maStore.get().server);
  const [token, setToken] = useState(maStore.get().token);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const saved = maStore.use((s) => !!s.token);

  useEffect(() => {
    void loadMusicAssistant().then(() => { setServer(maStore.get().server); setToken(maStore.get().token); });
  }, []);

  const connect = async () => {
    setBusy(true);
    setStatus('Connecting…');
    try {
      await saveMusicAssistant({ server: server.trim(), token: token.trim() });
      const speakers = await listSpeakers();
      setStatus(`Connected. Speakers: ${speakers.map((s) => s.name).join(', ') || 'none'}`);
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
    </List>
  );
}

const styles = StyleSheet.create({
  input: { fontSize: 17, padding: 12, borderRadius: 12, marginBottom: 12 },
  status: { fontSize: 13, marginHorizontal: 16 },
});
