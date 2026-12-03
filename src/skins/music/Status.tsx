import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ACCENT, useMusicColors } from './theme';

/** In place of a list that is loading, failed or empty. */
export function Status({ data, error, empty, retry }: { data: unknown; error?: string; empty: string; retry: () => void }) {
  const c = useMusicColors();
  return (
    <View style={styles.box}>
      {error ? (
        <>
          <Text style={[styles.text, { color: c.muted }]}>{error}</Text>
          <Pressable onPress={retry} hitSlop={10}><Text style={[styles.text, { color: ACCENT }]}>Retry</Text></Pressable>
        </>
      ) : data === undefined ? <ActivityIndicator /> : <Text style={[styles.text, { color: c.muted }]}>{empty}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 40, alignItems: 'center', gap: 12 },
  text: { fontSize: 16, textAlign: 'center' },
});
