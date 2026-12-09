import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Album, Track } from '../../api/types';
import * as library from '../../core/library';
import { downloadStore, downloadTracks, removeDownload } from '../../downloads/manager';
import { effectiveIgnored, ignoredStore } from '../../core/ignored';
import { playerStore } from '../../player/player';
import { networkStore } from '../../sync/sync';
import { Cover } from './Cover';
import { showItemMenu } from './itemMenu';
import { play, playShuffled } from './PlayButtons';
import { Row } from './rows';
import { Status } from './Status';
import { ACCENT, useMusicColors } from './theme';
import { useLoad } from './useLoad';

export function AlbumPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useLoad(() => library.album(id), `album${id}`);
  const a = data?.album;
  return (
    <Tracks
      data={data?.tracks} error={error} reload={reload} album={a} numbered
      title={a?.name ?? ''} art={a?.art ?? null} line={a?.artist} detail={[a?.genres?.[0], a?.year].filter(Boolean).join(' · ')}
    />
  );
}

export function PlaylistPage() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { data, error, reload } = useLoad(() => library.playlistTracks(id), `playlist${id}`);
  return <Tracks data={data} error={error} reload={reload} title={title ?? 'Playlist'} art={data?.find((t) => t.art)?.art ?? null} />;
}

interface Props {
  data?: library.Art<Track>[];
  error?: string;
  reload: () => void;
  album?: Album;
  numbered?: boolean;
  title: string;
  art: string | null;
  line?: string;
  detail?: string;
}

/** A large cover, Play, Shuffle and Download, then the songs. */
function Tracks({ data, error, reload, album, numbered, title, art, line, detail }: Props) {
  const c = useMusicColors();
  const tracks = data ?? [];
  const current = playerStore.use((s) => s.queue[s.index]?.id);
  ignoredStore.use((s) => s.ids);
  const online = networkStore.use((s) => s.online);
  const rows = downloadStore.use((s) => s.rows);
  const done = tracks.filter((t) => rows[t.id]?.status === 'done').length;
  const all = tracks.length > 0 && done === tracks.length;
  const busy = !all && tracks.some((t) => rows[t.id]);
  const minutes = Math.round(tracks.reduce((n, t) => n + t.duration, 0) / 60);

  const download = () => {
    if (tracks.some((t) => !rows[t.id])) {
      void downloadTracks(album ?? null, tracks);
      return;
    }
    Alert.alert('Remove Download?', title, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => tracks.forEach((t) => void removeDownload(t.id)) },
    ]);
  };

  const round = (icon: 'shuffle' | 'arrow-down' | 'checkmark', label: string, press: () => void) => (
    <Pressable onPress={press} accessibilityLabel={label} style={[styles.round, { backgroundColor: c.fill }]}>
      <Ionicons name={icon} size={22} color={ACCENT} />
    </Pressable>
  );

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <FlatList
        style={{ backgroundColor: c.bg }}
        contentInsetAdjustmentBehavior="automatic"
        data={tracks}
        keyExtractor={(t, i) => `${t.id}-${i}`}
        ListHeaderComponent={
          <View style={styles.header}>
            <Cover uri={art} size="68%" radius={10} />
            <Text style={[styles.title, { color: c.text }]}>{title}</Text>
            {line ? <Text style={[styles.line, { color: c.text }]}>{line}</Text> : null}
            {detail ? <Text style={[styles.detail, { color: c.muted }]}>{detail}</Text> : null}
            {tracks.length ? (
              <View style={styles.buttons}>
                {round('shuffle', 'Shuffle', () => playShuffled(tracks))}
                <Pressable onPress={() => play(tracks)} style={styles.play}>
                  <Ionicons name="play" size={18} color="#ffffff" />
                  <Text style={styles.playText}>Play</Text>
                </Pressable>
                {online ? round(all ? 'checkmark' : 'arrow-down', 'Download', download) : null}
              </View>
            ) : null}
            {busy ? <Text style={[styles.detail, { color: c.muted }]}>Downloading {done} of {tracks.length}</Text> : null}
          </View>
        }
        ListEmptyComponent={<Status data={data} error={error} empty="No songs" retry={reload} />}
        ListFooterComponent={tracks.length ? (
          <Text style={[styles.footer, { color: c.muted }]}>
            {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}, {minutes} {minutes === 1 ? 'minute' : 'minutes'}
          </Text>
        ) : undefined}
        renderItem={({ item: t, index }) => (
          <Row
            title={t.name} playing={t.id === current} dim={effectiveIgnored(t.id, t.ignored)} onPress={() => play(tracks, index)}
            onMenu={() => showItemMenu({ track: t })}
            lead={numbered ? String(t.indexNumber ?? index + 1) : undefined}
            art={numbered ? undefined : t.art}
            subtitle={numbered && t.artist === line ? undefined : t.artist}
          />
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', paddingVertical: 12, gap: 4 },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center', marginTop: 14, paddingHorizontal: 20 },
  line: { fontSize: 18, textAlign: 'center' },
  detail: { fontSize: 13, fontWeight: '600' },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 14 },
  round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  play: { height: 48, borderRadius: 24, paddingHorizontal: 44, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: ACCENT },
  playText: { color: '#ffffff', fontSize: 17, fontWeight: '600' },
  footer: { fontSize: 14, padding: 20 },
});
