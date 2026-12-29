import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '../src/auth/SessionContext';
import { loadPendingFavorites } from '../src/core/favorites';
import { loadPendingIgnored } from '../src/core/ignored';
import { keepIconChoice } from '../src/core/keepIconChoice';
import { loadMusicAssistant } from '../src/core/musicAssistant';
import { loadSettings, settingsStore } from '../src/core/settings';
import { getDb } from '../src/db/database';
import { initDownloads } from '../src/downloads/manager';
import { playerStore } from '../src/player/player';
import { syncQuickActions } from '../src/shortcuts/quickActions';
import { loadLastSync } from '../src/sync/offlineData';
import { checkServer, startNetworkWatcher, syncPendingProgress } from '../src/sync/sync';

// A link straight to another screen still has the skin underneath it.
export const unstable_settings = { anchor: 'index' };

function RootStack() {
  const { loading, session } = useSession();
  // The saved settings decide the skin, so nothing is drawn before they are read.
  const [ready, setReady] = useState(false);

  useEffect(() => {
    getDb();
    void loadMusicAssistant();
    // Here and not in a skin: App Settings must never save over settings that haven't been read.
    loadSettings()
      .then(() => {
        playerStore.set({ repeat: settingsStore.get().repeat });
        keepIconChoice();
        syncQuickActions();
      })
      .catch((e) => console.warn('[settings]', e instanceof Error ? e.message : e))
      .finally(() => setReady(true));
    return startNetworkWatcher();
  }, []);

  useEffect(() => {
    if (session) {
      void initDownloads();
      void checkServer();
      void syncPendingProgress();
      void loadLastSync();
      void loadPendingFavorites();
      void loadPendingIgnored();
    }
  }, [session]);

  if (loading || !ready) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center' }}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000' }, animation: 'fade' }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="index" options={{ gestureEnabled: false }} />
        <Stack.Screen name="(music)" options={{ gestureEnabled: false }} />
        <Stack.Screen name="now-playing" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="play" />
        <Stack.Screen name="visualiser" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="settings" options={{ presentation: 'modal', animation: 'default' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="light" />
        <RootStack />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
