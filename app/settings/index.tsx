import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { List, Row, Section, SwitchRow } from '../../src/appSettings/List';
import { getCurrent, sessionActions } from '../../src/auth/SessionContext';
import { iconLabel } from '../../src/core/appIcon';
import { clearPageData } from '../../src/core/nav';
import { settingsStore, updateSettings } from '../../src/core/settings';
import { MAX_HZ, MAX_SLOWED, MIN_HZ, parseHz, parseSlowed, SLOWED_CHOICES } from '../../src/core/tuning';
import { downloadBlock, downloadStore, removeAllDownloads, removeDownload } from '../../src/downloads/manager';
import { formatBytes } from '../../src/lib/store';
import { appIconNames, nativeGaplessAvailable } from '../../src/player/nativeGapless';
import { playerStore, setRepeat, setShuffle, type RepeatMode } from '../../src/player/player';
import { useActiveSkin } from '../../src/skins';
import { lastSyncStore, syncOfflineData, syncProgressStore } from '../../src/sync/offlineData';
import { networkStore } from '../../src/sync/sync';

const REPEAT: Record<RepeatMode, string> = { all: 'All', one: 'One', off: 'Off' };
const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { all: 'one', one: 'off', off: 'all' };

/** "Just now", "5 min ago", "3 h ago", "2 days ago". */
function ago(at: number): string {
  const minutes = Math.floor((Date.now() - at) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

export default function AppSettings() {
  const s = settingsStore.use((x) => x);
  const skin = useActiveSkin();
  const shuffle = playerStore.use((x) => x.shuffle);
  const repeat = playerStore.use((x) => x.repeat);
  const rows = Object.values(downloadStore.use((x) => x.rows));
  const online = networkStore.use((x) => x.online);
  networkStore.use((x) => x.wifi);
  const syncStep = syncProgressStore.use((x) => x.text);
  const syncedAt = lastSyncStore.use((x) => x.at);
  const [sync, setSync] = useState<'idle' | 'busy' | 'failed'>('idle');

  const pending = rows.filter((r) => r.status !== 'done').length;
  const bytes = rows.filter((r) => r.status === 'done').reduce((n, r) => n + r.bytes_written, 0);
  const block = downloadBlock();

  const syncNow = () => {
    setSync('busy');
    syncOfflineData().then((gone) => { setSync('idle'); if (gone.length) offerRemoval(gone); }, () => setSync('failed'));
  };
  const offerRemoval = (ids: string[]) => Alert.alert(
    `${ids.length} downloaded ${ids.length === 1 ? 'song is' : 'songs are'} no longer on the server`,
    undefined,
    [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void (async () => { for (const id of ids) await removeDownload(id); })() },
    ],
  );
  const confirmDeleteAll = () => Alert.alert('Delete All Downloads?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete All', style: 'destructive', onPress: () => void removeAllDownloads() },
  ]);
  const confirmSignOut = () => Alert.alert('Sign Out?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Sign Out', style: 'destructive',
      onPress: () => {
        router.dismissTo('/');
        playerStore.set({ queue: [], index: -1 });
        clearPageData();
        void sessionActions.signOut();
      },
    },
  ]);

  // Without the native engine (Expo Go) the choices can still be tried out, they just aren't heard.
  const tunable = !nativeGaplessAvailable || s.gaplessEngine;
  const heard = nativeGaplessAvailable ? 'For downloaded songs.' : 'For downloaded songs. Heard in the installed app only.';
  const askHz = () => Alert.prompt('Custom Frequency', `Between ${MIN_HZ} and ${MAX_HZ} Hz. Normal is 440.`,
    (text) => { const tuneHz = parseHz(text); if (tuneHz !== null) updateSettings({ tuneHz }); },
    'plain-text', String(s.tuneHz), 'decimal-pad');
  const pickHz = () => Alert.alert('Change Frequency', heard, [
    { text: 'Normal', onPress: () => updateSettings({ tuneHz: 440 }) },
    { text: '432 Hz', onPress: () => updateSettings({ tuneHz: 432 }) },
    { text: 'Custom…', onPress: askHz },
    { text: 'Cancel', style: 'cancel' },
  ]);
  const askSlowed = () => Alert.prompt('Custom Slowed', `Percent slower, up to ${MAX_SLOWED}.`,
    (text) => { const slowedPercent = parseSlowed(text); if (slowedPercent !== null) updateSettings({ slowedPercent }); },
    'plain-text', String(s.slowedPercent), 'decimal-pad');
  const pickSlowed = () => Alert.alert('Slowed Mode', heard, [
    ...SLOWED_CHOICES.map((slowedPercent) => ({
      text: slowedPercent ? `${slowedPercent}%` : 'Off', onPress: () => updateSettings({ slowedPercent }),
    })),
    { text: 'Custom…', onPress: askSlowed },
    { text: 'Cancel', style: 'cancel' as const },
  ]);

  return (
    <List>
      <Section title="PLAYBACK">
        <SwitchRow label="Shuffle" on={shuffle} onChange={setShuffle} />
        <Row label="Repeat" value={REPEAT[repeat]} onPress={() => setRepeat(NEXT_REPEAT[repeat])} />
        <SwitchRow label="Gapless Engine" on={nativeGaplessAvailable && s.gaplessEngine} disabled={!nativeGaplessAvailable}
          onChange={(gaplessEngine) => updateSettings({ gaplessEngine })} />
        <Row label="Change Frequency" value={s.tuneHz === 440 ? 'Normal' : `${s.tuneHz} Hz`} disabled={!tunable} onPress={pickHz} />
        {s.tuneHz !== 440 ? (
          <Row label="How" value={s.tuneMethod === 'pitch' ? 'Pitch' : 'Slowed'} disabled={!tunable}
            onPress={() => updateSettings({ tuneMethod: s.tuneMethod === 'pitch' ? 'slowed' : 'pitch' })} />
        ) : null}
        <Row label="Slowed Mode" value={s.slowedPercent ? `${s.slowedPercent}%` : 'Off'} disabled={!tunable} onPress={pickSlowed} />
        {s.slowedPercent ? (
          <SwitchRow label="Reverb" on={s.slowedReverb} disabled={!tunable}
            onChange={(slowedReverb) => updateSettings({ slowedReverb })} />
        ) : null}
        <SwitchRow label="Skip Ignored" on={s.skipIgnored} onChange={(skipIgnored) => updateSettings({ skipIgnored })} />
      </Section>
      <Section title="LIBRARY">
        <SwitchRow label="Offline Mode" on={s.offlineMode} onChange={(offlineMode) => updateSettings({ offlineMode })} />
        <Row label={sync === 'busy' ? 'Syncing…' : sync === 'failed' ? 'Sync failed' : 'Sync Offline Data'} tone="action"
          value={syncStep ?? (syncedAt ? ago(syncedAt) : 'Never')} disabled={!online || sync === 'busy'} onPress={syncNow} />
      </Section>
      <Section title="DOWNLOADS">
        <Row label="Download All" link disabled={!online} onPress={() => router.push('/settings/download-all')} />
        <Row label="Not Downloaded" link disabled={!online} onPress={() => router.push('/settings/not-downloaded')} />
        <Row label="Download Queue" link value={block === 'wifi' && pending ? 'Waiting for Wi-Fi' : String(pending)}
          onPress={() => router.push('/settings/download-queue')} />
        <Row label="Storage" link value={formatBytes(bytes)} onPress={() => router.push('/settings/storage')} />
        <SwitchRow label="Wi-Fi Only" on={s.wifiOnlyDownloads} onChange={(wifiOnlyDownloads) => updateSettings({ wifiOnlyDownloads })} />
        <Row label="Delete All" tone="destructive" value={formatBytes(bytes)} disabled={!rows.length} onPress={confirmDeleteAll} />
      </Section>
      <Section title="APPEARANCE">
        <Row label="Skin" link value={skin.name} onPress={() => router.push('/settings/skin')} />
        {appIconNames().length ? <Row label="App Icon" link value={iconLabel(s.appIcon)} onPress={() => router.push('/settings/app-icon')} /> : null}
        <Row label="Quick Actions" link onPress={() => router.push('/settings/quick-actions')} />
      </Section>
      <Section title="SPEAKERS">
        <Row label="Music Assistant" link onPress={() => router.push('/settings/music-assistant')} />
      </Section>
      <Section title="ACCOUNT">
        <Row label="Connection Check" link onPress={() => router.push('/settings/connection')} />
        <Row label="About" link onPress={() => router.push('/settings/about')} />
        <Row label="Sign Out" tone="destructive" value={getCurrent().session?.userName} onPress={confirmSignOut} />
      </Section>
    </List>
  );
}
