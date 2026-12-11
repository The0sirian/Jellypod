import { Stack, useNavigation } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useColors } from '../../src/appSettings/List';

/** App Settings: its own iOS-style screens, shown over whichever skin is in use. */
export default function SettingsLayout() {
  const c = useColors();
  // The navigation around the whole modal: closing it returns to the skin exactly where it was.
  const modal = useNavigation();
  const done = () => (
    <Pressable onPress={() => modal.goBack()} hitSlop={10}>
      <Text style={{ color: c.tint, fontSize: 17, fontWeight: '600' }}>Done</Text>
    </Pressable>
  );
  return (
    <Stack screenOptions={{ headerRight: done, headerTintColor: c.tint, headerTitleStyle: { color: c.text }, headerStyle: { backgroundColor: c.bg }, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Screen name="index" options={{ title: 'Jellypod Settings' }} />
      <Stack.Screen name="download-all" options={{ title: 'Download All' }} />
      <Stack.Screen name="not-downloaded" options={{ title: 'Not Downloaded' }} />
      <Stack.Screen name="download-queue" options={{ title: 'Download Queue' }} />
      <Stack.Screen name="storage" options={{ title: 'Storage' }} />
      <Stack.Screen name="app-icon" options={{ title: 'App Icon' }} />
      <Stack.Screen name="quick-actions" options={{ title: 'Quick Actions' }} />
      <Stack.Screen name="skin" options={{ title: 'Skin' }} />
      <Stack.Screen name="music-assistant" options={{ title: 'Music Assistant' }} />
      <Stack.Screen name="connection" options={{ title: 'Connection Check' }} />
      <Stack.Screen name="about" options={{ title: 'About' }} />
    </Stack>
  );
}
