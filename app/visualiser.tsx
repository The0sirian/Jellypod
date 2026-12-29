import * as FileSystem from 'expo-file-system/legacy';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { authHeaders, downloadUrl } from '../src/api/urls';
import { useSession } from '../src/auth/SessionContext';
import { localTrackUri } from '../src/downloads/manager';
import { playerStore } from '../src/player/player';
import page from '../src/visualiser/page.json';

// Test feature: see docs/visualiser-test-notes.md.
// shortcut: the whole file goes to the page as text and is decoded there, so very large files are refused.
const LIMIT = 80 * 1024 * 1024;

export default function Visualiser() {
  const { session } = useSession();
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  const id = playerStore.use((s) => s.queue[s.index]?.id);
  const position = playerStore.use((s) => s.position);
  const playing = playerStore.use((s) => s.playing);
  const run = (code: string) => web.current?.injectJavaScript(`${code};true;`);

  useEffect(() => {
    if (ready) run(`window.jellypod.at(${Number(position) || 0}, ${playing})`);
  }, [ready, position, playing]);

  useEffect(() => {
    if (!ready || !id || !session) return;
    let stale = false;
    const local = localTrackUri(id);
    const temp = `${FileSystem.cacheDirectory}visualiser-${id}`;
    run(`window.jellypod.fail('Loading song')`);
    (async () => {
      let file = local;
      if (!file) {
        const got = await FileSystem.downloadAsync(downloadUrl(session, id), temp, { headers: authHeaders(session) });
        if (got.status !== 200) throw new Error(`HTTP ${got.status}`);
        file = got.uri;
      }
      const info = await FileSystem.getInfoAsync(file);
      if (!info.exists || info.size > LIMIT) throw new Error('too large');
      const data = await FileSystem.readAsStringAsync(file, { encoding: 'base64' });
      if (!stale) run(`window.jellypod.song("${data}")`);
    })()
      .catch((e) => {
        console.warn('[visualiser]', e instanceof Error ? e.message : e);
        if (!stale) run(`window.jellypod.fail('Song not available')`);
      })
      .finally(() => {
        if (!local) void FileSystem.deleteAsync(temp, { idempotent: true });
      });
    return () => {
      stale = true;
    };
  }, [ready, id, session]);

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <StatusBar hidden />
      <WebView<object>
        ref={web}
        // A made-up https address, so the page may keep its settings.
        source={{ html: page.html, baseUrl: 'https://jellypod.local' }}
        originWhitelist={['*']}
        onMessage={(e) => (e.nativeEvent.data === 'ready' ? setReady(true) : router.back())}
        onContentProcessDidTerminate={() => {
          setReady(false);
          web.current?.reload();
        }}
        scrollEnabled={false}
        bounces={false}
        contentInsetAdjustmentBehavior="never"
        style={{ backgroundColor: '#000' }}
      />
    </View>
  );
}
