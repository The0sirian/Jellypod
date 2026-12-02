import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput } from 'react-native';
import { useSession } from '../src/auth/SessionContext';
import { colors } from '../src/components/theme';

export default function Login() {
  const { signIn } = useSession();
  const [server, setServer] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(server, username, password);
    } catch (e: any) {
      const status = e?.response?.status;
      setError(status === 401 ? 'Wrong username or password.' : `Could not connect: ${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.container}>
      <Text style={styles.logo}>Jellypod</Text>
      <Text style={styles.subtitle}>Sign in to your Jellyfin server</Text>
      <TextInput style={styles.input} placeholder="http://192.168.1.10:8096" placeholderTextColor={colors.muted}
        autoCapitalize="none" autoCorrect={false} keyboardType="url" value={server} onChangeText={setServer} />
      <TextInput style={styles.input} placeholder="Username" placeholderTextColor={colors.muted}
        autoCapitalize="none" autoCorrect={false} value={username} onChangeText={setUsername} />
      <TextInput style={styles.input} placeholder="Password" placeholderTextColor={colors.muted}
        secureTextEntry value={password} onChangeText={setPassword} onSubmitEditing={submit} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable style={[styles.button, (!server || !username || busy) && { opacity: 0.5 }]} disabled={!server || !username || busy} onPress={submit}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Sign in</Text>}
      </Pressable>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24, gap: 12 },
  logo: { color: colors.text, fontSize: 36, fontWeight: '800', textAlign: 'center' },
  subtitle: { color: colors.muted, textAlign: 'center', marginBottom: 16 },
  input: { backgroundColor: colors.card, color: colors.text, borderRadius: 10, padding: 14, fontSize: 16, borderWidth: 1, borderColor: colors.border },
  error: { color: colors.danger },
  button: { backgroundColor: colors.accent, borderRadius: 10, padding: 16, alignItems: 'center', marginTop: 8 },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
