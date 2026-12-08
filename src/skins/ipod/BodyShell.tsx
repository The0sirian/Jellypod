import { LinearGradient } from 'expo-linear-gradient';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BODY_TEXTURE } from './ClickWheel';
import { makeBodyTheme } from './colors';
import { ipodSettingsStore } from './settings';

/** The iPod's body, filling the whole phone: colour, grain, shaded sides and a lit top edge. */
export function BodyShell() {
  const theme = makeBodyTheme(ipodSettingsStore.use((s) => s.bodyColor));
  const textureStrength = ipodSettingsStore.use((s) => s.textureStrength);
  const { width, height } = useWindowDimensions();
  // A dark status bar means a light body, which needs softer shade and stronger light.
  const light = theme.statusBar === 'dark';
  const shade = `rgba(0,0,0,${light ? 0.16 : 0.3})`;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={theme.body} style={StyleSheet.absoluteFill} />
      {/* Explicit pixel sizes: percentage/fill sizing made React Native's Image draw at its native size. */}
      <Image source={BODY_TEXTURE} resizeMode="repeat"
        style={{ position: 'absolute', left: 0, top: 0, width, height, opacity: theme.textureOpacity * textureStrength }} />
      <LinearGradient colors={[shade, 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', shade]} locations={[0, 0.07, 0.93, 1]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={[`rgba(255,255,255,${light ? 0.7 : 0.22})`, 'rgba(255,255,255,0)']}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: height * 0.07 }} />
    </View>
  );
}
