import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';

let booted = false;

/** The Music skin is made of its own screens (app/(music)): this only goes there, past a boot screen on launch. */
export function MusicRoot() {
  const [ready, setReady] = useState(booted);
  const dark = useColorScheme() === 'dark';
  useEffect(() => {
    const timer = setTimeout(() => { booted = true; setReady(true); }, booted ? 0 : 900);
    return () => clearTimeout(timer);
  }, []);
  if (ready) return <Redirect href="/music" />;

  // The app's outline before its contents: a title, a grid of covers and the tab bar.
  const block = { backgroundColor: dark ? '#1c1c1e' : '#e9e9ee' };
  return (
    <View style={[styles.screen, { backgroundColor: dark ? '#000' : '#fff' }]}>
      <View style={[block, styles.title]} />
      <View style={styles.grid}>
        {[0, 1, 2, 3, 4, 5].map((i) => <View key={i} style={[block, styles.tile]} />)}
      </View>
      <View style={[block, styles.tabs]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingTop: 70, paddingHorizontal: 20, paddingBottom: 30 },
  title: { width: 180, height: 32, borderRadius: 8, marginBottom: 20 },
  grid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignContent: 'flex-start', gap: 14, overflow: 'hidden' },
  tile: { width: '47%', aspectRatio: 1, borderRadius: 10 },
  tabs: { height: 52, borderRadius: 16 },
});
