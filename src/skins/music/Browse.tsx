import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { ScrollView } from 'react-native';
import * as library from '../../core/library';
import { settingsStore } from '../../core/settings';
import { ALBUM_SORT, ARTIST_SORT, currentSort, GENRE_SORT, indexChar, PLAYLIST_SORT, SONG_SORT, sortBy, sortOption, type SortConfig } from '../../core/sorting';
import { playerStore } from '../../player/player';
import { AlbumTile, gridRow, useTileSize } from './AlbumTile';
import { IndexedList } from './IndexedList';
import { showItemMenu } from './itemMenu';
import { play, PlayButtons, playShuffled } from './PlayButtons';
import { Row, ROW_HEIGHT } from './rows';
import { SortButton } from './SortButton';
import { Status } from './Status';
import { useLoad } from './useLoad';

type Kind = 'songs' | 'albums' | 'artists' | 'genres' | 'playlists' | 'downloaded' | 'favorites';
type Params = { kind: Kind; artistId?: string; genreId?: string; favorite?: string; title?: string };

/** One list of the library: /browse/songs, /browse/albums?artistId=…, /browse/playlists and so on. */
export function Browse() {
  const p = useLocalSearchParams<Params>();
  if (p.kind === 'favorites') return <Favorites />;
  if (p.kind === 'songs') return <Songs {...p} />;
  if (p.kind === 'albums' || p.kind === 'downloaded') return <Albums {...p} />;
  return <Names {...p} />;
}

function Favorites() {
  return (
    <>
      <Stack.Screen options={{ title: 'Favourites' }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic">
        {(['songs', 'albums', 'artists'] as const).map((kind) => (
          <Row key={kind} link title={kind[0].toUpperCase() + kind.slice(1)}
            onPress={() => router.push({ pathname: '/browse/[kind]', params: { kind, favorite: '1' } })} />
        ))}
      </ScrollView>
    </>
  );
}

type Keys<T> = Record<string, (item: T) => string | number>;

/** Sorted by the saved choice; the letter function only when that sort is by name. */
function useSorted<T>(items: T[] | undefined, config: SortConfig, keys: Keys<T>, name: (item: T) => string) {
  const sorts = settingsStore.use((s) => s.sorts);
  const choice = currentSort(config, sorts);
  const alpha = !!sortOption(config, choice).alpha;
  const list = useMemo(() => sortBy(items ?? [], { key: choice.key, desc: choice.desc }, keys, name), [items, choice.key, choice.desc, keys, name]);
  const letter = useCallback((item: T) => indexChar(String(keys[choice.key]?.(item) ?? '')), [choice.key, keys]);
  return { list, letter: alpha ? letter : undefined };
}

type Song = Awaited<ReturnType<typeof library.songs>>[number];
type Disc = Awaited<ReturnType<typeof library.albums>>[number];
type Named = { id: string; name: string; art?: string | null; count?: number; added?: number };

const SONG_KEYS: Keys<Song> = {
  title: (t) => t.name, artist: (t) => t.artist, album: (t) => t.albumName ?? '',
  length: (t) => t.duration, added: (t) => -(t.added ?? 0),
};
const ALBUM_KEYS: Keys<Disc> = {
  album: (a) => a.name, artist: (a) => a.artist, year: (a) => a.year ?? 0,
  length: (a) => a.duration ?? 0, added: (a) => -(a.added ?? 0),
};
const NAMED_KEYS: Keys<Named> = { name: (n) => n.name, size: (n) => n.count ?? 0, added: (n) => -(n.added ?? 0) };
const nameOf = (x: { name: string }) => x.name;
const idOf = (x: { id: string }) => x.id;

function Songs({ favorite }: Params) {
  const { data, error, reload } = useLoad(() => library.songs(!!favorite), `songs${favorite ?? ''}`);
  const { list, letter } = useSorted(data, SONG_SORT, SONG_KEYS, nameOf);
  const current = playerStore.use((s) => s.queue[s.index]?.id);
  return (
    <>
      <Stack.Screen options={{ title: 'Songs', headerRight: () => <SortButton config={SONG_SORT} /> }} />
      <IndexedList
        items={list} letter={letter} rowHeight={ROW_HEIGHT} keyOf={idOf}
        header={list.length ? <PlayButtons onPlay={() => play(list)} onShuffle={() => playShuffled(list)} /> : undefined}
        empty={<Status data={data} error={error} empty="No songs" retry={reload} />}
        renderItem={(t, i) => <Row title={t.name} subtitle={t.artist} art={t.art} playing={t.id === current} onPress={() => play(list, i)} onMenu={() => showItemMenu({ track: t })} />}
      />
    </>
  );
}

function Albums({ kind, artistId, genreId, favorite, title }: Params) {
  const downloaded = kind === 'downloaded';
  const { data, error, reload } = useLoad(
    () => (downloaded ? library.downloadedAlbums() : library.albums({ artistId, genreId, favorite: !!favorite })),
    `albums${kind}${artistId ?? ''}${genreId ?? ''}${favorite ?? ''}`,
  );
  const { list, letter } = useSorted(data, ALBUM_SORT, ALBUM_KEYS, nameOf);
  const tile = useTileSize();

  /** The songs of the albums on screen, album by album as shown. */
  const playAll = async (shuffled: boolean) => {
    const order = new Map(list.map((a, i) => [a.id, i]));
    const songs = (await library.songs())
      .filter((t) => t.albumId && order.has(t.albumId))
      .sort((a, b) => order.get(a.albumId!)! - order.get(b.albumId!)!
        || (a.discNumber ?? 0) - (b.discNumber ?? 0) || (a.indexNumber ?? 0) - (b.indexNumber ?? 0));
    if (shuffled) playShuffled(songs);
    else play(songs);
  };
  const run = (shuffled: boolean) => void playAll(shuffled).catch((e) => console.warn('[play]', e instanceof Error ? e.message : e));

  return (
    <>
      <Stack.Screen options={{ title: title ?? (downloaded ? 'Downloaded' : 'Albums'), headerRight: () => <SortButton config={ALBUM_SORT} /> }} />
      <IndexedList
        items={list} letter={letter} columns={2} rowHeight={tile.height + 12} rowStyle={gridRow} keyOf={idOf}
        header={list.length ? <PlayButtons onPlay={() => run(false)} onShuffle={() => run(true)} /> : undefined}
        empty={<Status data={data} error={error} empty="No albums" retry={reload} />}
        renderItem={(a) => <AlbumTile album={a} />}
      />
    </>
  );
}

/** Artists, genres and playlists: rows that open something. */
function Names({ kind, favorite }: Params) {
  const config = kind === 'artists' ? ARTIST_SORT : kind === 'genres' ? GENRE_SORT : PLAYLIST_SORT;
  const { data, error, reload } = useLoad<Named[]>(
    () => (kind === 'artists' ? library.artists(!!favorite) : kind === 'genres' ? library.genres() : library.playlists()),
    `${kind}${favorite ?? ''}`,
  );
  const { list, letter } = useSorted(data, config, NAMED_KEYS, nameOf);
  const title = kind === 'artists' ? 'Artists' : kind === 'genres' ? 'Genres' : 'Playlists';
  const open = (item: Named) => {
    if (kind === 'playlists') router.push({ pathname: '/playlist/[id]', params: { id: item.id, title: item.name } });
    else {
      const filter = kind === 'artists' ? { artistId: item.id } : { genreId: item.id };
      router.push({ pathname: '/browse/[kind]', params: { kind: 'albums', title: item.name, ...filter } });
    }
  };
  return (
    <>
      <Stack.Screen options={{ title, headerRight: () => <SortButton config={config} /> }} />
      <IndexedList
        items={list} letter={letter} rowHeight={ROW_HEIGHT} keyOf={idOf}
        header={kind === 'playlists' ? <Row title="Favourites" icon="star" link onPress={() => router.push('/browse/favorites')} /> : undefined}
        empty={<Status data={data} error={error} empty={`No ${title.toLowerCase()}`} retry={reload} />}
        renderItem={(n) => (
          <Row title={n.name} link art={kind === 'genres' ? undefined : n.art ?? null}
            subtitle={n.count !== undefined ? `${n.count} ${n.count === 1 ? 'song' : 'songs'}` : undefined} onPress={() => open(n)} />
        )}
      />
    </>
  );
}
