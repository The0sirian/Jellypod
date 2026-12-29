import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as library from '../../core/library';
import { busyStore } from '../../core/nav';
import { prepareRandomAlbum, startRandomAlbum, startRandomPlaylist, startShuffleAll } from '../../core/pages';
import { networkStore } from '../../sync/sync';
import { SpeakerButton } from './SpeakerButton';
import { AlbumTile, GRID_PAD } from './AlbumTile';
import { Row } from './rows';
import { Status } from './Status';
import { ACCENT, useMusicColors } from './theme';
import { useLoad } from './useLoad';

const SECTIONS = [
  { kind: 'playlists', title: 'Playlists', icon: 'list' },
  { kind: 'artists', title: 'Artists', icon: 'mic-outline' },
  { kind: 'albums', title: 'Albums', icon: 'albums-outline' },
  { kind: 'songs', title: 'Songs', icon: 'musical-note' },
  { kind: 'genres', title: 'Genres', icon: 'pricetags-outline' },
  { kind: 'downloaded', title: 'Downloaded', icon: 'arrow-down-circle-outline' },
] as const;

export function MusicHome() {
  const c = useMusicColors();
  const online = networkStore.use((s) => s.online);
  const busy = busyStore.use((s) => s.key);
  // Fetched ahead, so Random Album starts at once, like on the iPod.
  useEffect(() => { if (online) prepareRandomAlbum(); }, [online]);
  const { data, error, reload } = useLoad(() => library.recent(), 'recent');
  return (
    <>
      <Stack.Screen options={{
        title: 'Music',
        headerLargeTitleEnabled: true,
        headerLeft: () => <SpeakerButton />,
        headerRight: () => (
          <Pressable onPress={() => router.push('/settings')} hitSlop={12} accessibilityLabel="Settings">
            <Ionicons name="settings-outline" size={22} color={ACCENT} />
          </Pressable>
        ),
      }} />
      <ScrollView style={{ backgroundColor: c.bg }} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.page}>
        {SECTIONS.filter((s) => online || s.kind !== 'downloaded').map((s) => (
          <Row key={s.kind} title={s.title} icon={s.icon} link onPress={() => router.push(`/browse/${s.kind}`)} />
        ))}
        <Row title={busy === 'random-album' ? 'Loading…' : 'Random Album'} icon="dice-outline" onPress={() => void startRandomAlbum()} />
        <Row title={busy === 'random-playlist' ? 'Loading…' : 'Random Playlist'} icon="dice-outline" onPress={() => void startRandomPlaylist()} />
        <Row title={busy === 'random-shuffled' ? 'Loading…' : 'Shuffle All Songs'} icon="shuffle" onPress={() => void startShuffleAll()} />
        <Text style={[styles.heading, { color: c.text }]}>Recently Added</Text>
        {data?.length ? (
          <View style={styles.grid}>{data.map((a) => <AlbumTile key={a.id} album={a} />)}</View>
        ) : (
          <Status data={data} error={error} empty={online ? 'No albums' : 'Nothing downloaded'} retry={reload} />
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  page: { paddingBottom: 24 },
  heading: { fontSize: 22, fontWeight: '700', marginTop: 24, marginBottom: 12, marginHorizontal: GRID_PAD },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12, paddingHorizontal: GRID_PAD },
});
