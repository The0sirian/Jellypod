import { Stack } from 'expo-router';
import { ACCENT, useMusicColors } from './theme';

export function MusicStack() {
  const c = useMusicColors();
  return (
    <Stack screenOptions={{ headerTintColor: ACCENT, headerTitleStyle: { color: c.text }, headerLargeTitleStyle: { color: c.text }, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Screen name="music" options={{ title: 'Music', headerLargeTitleEnabled: true }} />
      <Stack.Screen name="search" options={{ title: 'Search', headerLargeTitleEnabled: true }} />
      <Stack.Screen name="browse/[kind]" options={{ title: '', headerLargeTitleEnabled: true }} />
      <Stack.Screen name="album/[id]" options={{ title: '' }} />
      <Stack.Screen name="playlist/[id]" options={{ title: '' }} />
    </Stack>
  );
}
