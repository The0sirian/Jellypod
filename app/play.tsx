import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { activeSkin } from '../src/skins';
import { shortcutStore, type ShortcutParams } from '../src/shortcuts/shortcuts';

/**
 * Where `jellypod://play?...` links (Siri Shortcuts) arrive. It only hands the request on and returns to the iPod
 * screen, which plays it as soon as it is up (see src/shortcuts/shortcuts.ts for the links).
 */
export default function PlayLink() {
  const params = useLocalSearchParams();
  const router = useRouter();
  useEffect(() => {
    const request: ShortcutParams = {};
    for (const [key, value] of Object.entries(params)) request[key] = Array.isArray(value) ? value[0] : value;
    shortcutStore.set({ request });
    // Back to the skin that is in use; it plays the request.
    router.dismissTo(activeSkin().id === 'music' ? '/music' : '/');
  }, [params, router]);
  return <View style={{ flex: 1, backgroundColor: '#000' }} />;
}
