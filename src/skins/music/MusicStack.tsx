import { Stack } from 'expo-router';
import { ACCENT, useMusicColors } from './theme';

export function MusicStack() {
  const c = useMusicColors();
  return (
    // No swipe back: that gesture belongs to the iPod skin only.
    <Stack screenOptions={{ gestureEnabled: false, headerTintColor: ACCENT, headerTitleStyle: { color: c.text }, headerLargeTitleStyle: { color: c.text }, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Screen name="browse/[kind]" options={{ title: '', headerLargeTitleEnabled: true }} />
      <Stack.Screen name="album/[id]" options={{ title: '' }} />
      <Stack.Screen name="playlist/[id]" options={{ title: '' }} />
    </Stack>
  );
}
