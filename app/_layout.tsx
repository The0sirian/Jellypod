import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '../src/auth/SessionContext';
import { getDb } from '../src/db/database';
import { initDownloads } from '../src/downloads/manager';
import { loadLastSync } from '../src/sync/offlineData';
import { checkServer, startNetworkWatcher, syncPendingProgress } from '../src/sync/sync';

function RootStack() {
  const { loading, session } = useSession();

  useEffect(() => {
    getDb();
    return startNetworkWatcher();
  }, []);

  useEffect(() => {
    if (session) {
      void initDownloads();
      void checkServer();
      void syncPendingProgress();
      void loadLastSync();
    }
  }, [session]);

  if (loading) {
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
        <Stack.Screen name="index" />
        <Stack.Screen name="play" />
        <Stack.Screen name="settings" options={{ presentation: 'modal' }} />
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
