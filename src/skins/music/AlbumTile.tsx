import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';
import type { Album } from '../../api/types';
import type { Art } from '../../core/library';
import { Cover } from './Cover';
import { showItemMenu } from './itemMenu';
import { useMusicColors } from './theme';

export const GRID_PAD = 20;
const GAP = 14;

/** Two albums fit across the screen; every tile (with its two lines of text) has a known height. */
export function useTileSize() {
  const width = Math.floor((useWindowDimensions().width - GRID_PAD * 2 - GAP) / 2);
  return { width, height: width + 56 };
}

export function AlbumTile({ album }: { album: Art<Album> }) {
  const c = useMusicColors();
  const { width, height } = useTileSize();
  return (
    <Pressable onPress={() => router.push(`/album/${album.id}`)} onLongPress={() => showItemMenu({ album })} style={{ width, height }}>
      <Cover uri={album.art} size={width} radius={8} />
      <Text numberOfLines={1} style={[styles.name, { color: c.text }]}>{album.name}</Text>
      <Text numberOfLines={1} style={[styles.artist, { color: c.muted }]}>{album.artist}</Text>
    </Pressable>
  );
}

export const gridRow = StyleSheet.create({ row: { flexDirection: 'row', gap: GAP, paddingHorizontal: GRID_PAD } }).row;

const styles = StyleSheet.create({
  name: { fontSize: 14, marginTop: 6 },
  artist: { fontSize: 14 },
});
