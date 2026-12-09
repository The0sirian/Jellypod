import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { createContext, useContext } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { createStore } from '../../lib/store';
import { usePalette } from './theme';

/** A skin that draws its menus and title bar as glass over a blurred cover. */
export const Glass = createContext(false);
/** Whether Now Playing's top bar is open (it is a dot otherwise). */
export const barStore = createStore({ open: false });
/** When the screen or the wheel was last touched: Now Playing's song info fades after a few seconds without. */
export const wakeStore = createStore({ at: 0 });
export const wake = () => wakeStore.set({ at: Date.now() });
/** Room the floating glass title bar takes at the top of the screen. */
/** The top bar's height; menus start a little lower (GLASS_BAR), other screens right below it. */
export const BAR_HEIGHT = 22;
export const GLASS_BAR = 30;

/** A pane of Apple's Liquid Glass; before iOS 26, a see-through pane in its place. */
export function GlassPane({ style, tint }: { style?: StyleProp<ViewStyle>; tint?: string }) {
  const { dark } = usePalette();
  if (isGlassEffectAPIAvailable()) {
    return <GlassView pointerEvents="none" style={[StyleSheet.absoluteFill, style]} tintColor={tint} colorScheme={dark ? 'dark' : 'light'} />;
  }
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint ?? (dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.6)') }, style]} />;
}

/** For game screens: see-through on glass, so the blur shows. */
export const useClear = () => (useContext(Glass) ? { backgroundColor: 'transparent' as const } : null);
