import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import * as library from '../../core/library';
import { playerStore } from '../../player/player';
import { showItemMenu } from './itemMenu';
import { play } from './PlayButtons';
import { Row } from './rows';
import { Status } from './Status';
import { useMusicColors } from './theme';
import { useLoad } from './useLoad';

export function Search() {
  const c = useMusicColors();
  const [typed, setTyped] = useState('');
  const [term, setTerm] = useState('');
  // Searches once typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => setTerm(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);
  const { data, error, reload } = useLoad(async () => (term ? library.search(term) : null), `search${term}`);
  const current = playerStore.use((s) => s.queue[s.index]?.id);
  const found = term ? data : null;
  const none = found && !found.artists.length && !found.albums.length && !found.tracks.length;
  const heading = (title: string) => <Text style={[styles.heading, { color: c.text }]}>{title}</Text>;

  return (
    <>
      <Stack.Screen options={{
        title: 'Search',
        headerLargeTitleEnabled: true,
        headerSearchBarOptions: {
          placeholder: 'Artists, albums, songs', hideWhenScrolling: false,
          onChangeText: (e) => setTyped(e.nativeEvent.text),
          onCancelButtonPress: () => setTyped(''),
        },
      }} />
      <ScrollView style={{ backgroundColor: c.bg }} contentInsetAdjustmentBehavior="automatic" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
        {term && (!found || none) ? <Status data={data} error={error} empty="No results" retry={reload} /> : null}
        {found?.artists.length ? heading('Artists') : null}
        {found?.artists.map((a) => (
          <Row key={a.id} title={a.name} art={a.art} link onPress={() => router.push({ pathname: '/browse/[kind]', params: { kind: 'albums', artistId: a.id, title: a.name } })} />
        ))}
        {found?.albums.length ? heading('Albums') : null}
        {found?.albums.map((a) => <Row key={a.id} title={a.name} subtitle={a.artist} art={a.art} link onPress={() => router.push(`/album/${a.id}`)} onMenu={() => showItemMenu({ album: a })} />)}
        {found?.tracks.length ? heading('Songs') : null}
        {found?.tracks.map((t, i) => (
          <Row key={t.id} title={t.name} subtitle={t.artist} art={t.art} playing={t.id === current} onPress={() => play(found.tracks, i)} onMenu={() => showItemMenu({ track: t })} />
        ))}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 22, fontWeight: '700', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 6 },
});
