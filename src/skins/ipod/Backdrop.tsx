import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { useArtwork } from '../../components/useArtwork';
import { settingsStore } from '../../core/settings';
import { usePalette } from './theme';

/** Behind the glass: the last played cover, blurred and washed so text stays readable. */
/** `still`: no fade-in, for a copy drawn over one that is already showing. */
export function Backdrop({ still }: { still?: boolean }) {
  const last = settingsStore.use((s) => s.lastCover);
  const uri = useArtwork(last?.imageItemId, last?.albumId, 300);
  const { dark, highlight } = usePalette();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={12} transition={still ? 0 : 300} />
        : <LinearGradient colors={highlight} style={StyleSheet.absoluteFill} />}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: dark ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.6)' }]} />
    </View>
  );
}
