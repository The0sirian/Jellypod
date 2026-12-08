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
  const dim = light ? 0.1 : 0.18;
  // A half-way stop makes the shade fade out in a curve, not a visible band.
  const side = [dim, dim * 0.35, 0, 0, dim * 0.35, dim].map((a) => `rgba(0,0,0,${a})`) as [string, string, ...string[]];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={theme.body} style={StyleSheet.absoluteFill} />
      {/* Explicit pixel sizes: percentage/fill sizing made React Native's Image draw at its native size. */}
      <Image source={BODY_TEXTURE} resizeMode="repeat"
        style={{ position: 'absolute', left: 0, top: 0, width, height, opacity: theme.textureOpacity * textureStrength }} />
      <LinearGradient colors={side} locations={[0, 0.07, 0.22, 0.78, 0.93, 1]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={[`rgba(255,255,255,${light ? 0.4 : 0.12})`, `rgba(255,255,255,${light ? 0.12 : 0.04})`, 'rgba(255,255,255,0)']}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: height * 0.18 }} />
    </View>
  );
}
