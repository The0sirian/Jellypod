import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useArtwork } from '../../components/useArtwork';
import { deviceStore, watchSpeaker } from '../../core/devices';
import { playerStore } from '../../player/player';
import { HoldSwitch } from './HoldSwitch';

/**
 * While Hold is on: black with the playing cover, blurred and slowly drifting, so nothing stays in one place on the
 * display (burn-in). It swallows every touch; only the Hold switch stays.
 */
export function HoldScreen({ onRelease, bottom }: { onRelease: () => void; bottom: number }) {
  const { width, height } = useWindowDimensions();
  const local = playerStore.use((s) => s.queue[s.index]);
  const localArt = useArtwork(local?.imageItemId, local?.albumId, 500);
  const id = deviceStore.use((s) => s.speaker?.player_id);
  const speakerArt = deviceStore.use((s) => s.state?.image);
  const art = id ? speakerArt : localArt;
  const title = deviceStore.use((s) => s.state?.title);
  const artist = deviceStore.use((s) => s.state?.artist);
  const album = deviceStore.use((s) => s.state?.album);
  const song = id ? title && { title, artist, album } : local && { title: local.name, artist: local.artist, album: local.albumName };
  const cover = Math.min(width, height) * 0.6;
  useEffect(() => (id ? watchSpeaker(id) : undefined), [id]);

  const [x] = useState(() => new Animated.Value(0));
  const [y] = useState(() => new Animated.Value(0));
  useEffect(() => {
    // Different lengths each way, so the path doesn't repeat soon.
    const drift = (v: Animated.Value, duration: number) => Animated.loop(Animated.sequence([1, 0].map((toValue) =>
      Animated.timing(v, { toValue, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }))));
    const loops = [drift(x, 23000), drift(y, 37000)];
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [x, y]);

  // A square larger than the screen both ways, so it never shows an edge while drifting.
  const size = Math.max(width, height) * 1.3;
  const move = (v: Animated.Value, screen: number) => v.interpolate({ inputRange: [0, 1], outputRange: [0, screen - size] });

  return (
    <View style={styles.screen} onStartShouldSetResponder={() => true}>
      <StatusBar style="light" />
      {art ? (
        <Animated.View style={{ width: size, height: size, transform: [{ translateX: move(x, width) }, { translateY: move(y, height) }] }}>
          <Image source={{ uri: art }} style={StyleSheet.absoluteFill} blurRadius={40} contentFit="cover" transition={800} />
        </Animated.View>
      ) : null}
      <View style={styles.dim} />
      {song ? (
        <View style={styles.song}>
          {art ? <Image source={{ uri: art }} style={{ width: cover, height: cover, opacity: 0.8, marginBottom: 14 }} contentFit="cover" transition={800} /> : null}
          <Text numberOfLines={2} style={styles.title}>{song.title}</Text>
          <Text numberOfLines={1} style={styles.line}>{song.artist}</Text>
          <Text numberOfLines={1} style={styles.line}>{song.album}</Text>
        </View>
      ) : null}
      <View style={[styles.switch, { bottom }]}>
        <HoldSwitch on onChange={onRelease} color="#666" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#000', overflow: 'hidden' },
  dim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.65)' },
  song: { position: 'absolute', left: 24, right: 24, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 3 },
  title: { color: '#bbb', fontSize: 18, fontWeight: '700', textAlign: 'center' },
  line: { color: '#888', fontSize: 14, fontWeight: '600', textAlign: 'center' },
  switch: { position: 'absolute', left: 18, right: 18, height: 30, opacity: 0.5 },
});
