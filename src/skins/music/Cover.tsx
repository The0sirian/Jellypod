import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { View, type DimensionValue } from 'react-native';
import { useMusicColors } from './theme';

/** A square cover, or a note where there is none. */
export function Cover({ uri, size, radius = 6 }: { uri: string | null; size: DimensionValue; radius?: number }) {
  const c = useMusicColors();
  const box = { width: size, aspectRatio: 1, borderRadius: radius, backgroundColor: c.fill } as const;
  if (uri) return <Image source={{ uri }} style={box} contentFit="cover" recyclingKey={uri} />;
  return (
    <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}>
      <Ionicons name="musical-notes" size={typeof size === 'number' ? size * 0.45 : 48} color={c.muted} />
    </View>
  );
}
