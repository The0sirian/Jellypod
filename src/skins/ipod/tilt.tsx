import { LinearGradient } from 'expo-linear-gradient';
import { Accelerometer } from 'expo-sensors';
import { useEffect, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { ipodSettingsStore } from './settings';

/** How far the phone is turned (x) and tipped (y), each -1..1; glow is how far from rest. All 0 while Tilt Effects is off. */
export const tilt = { x: new Animated.Value(0), y: new Animated.Value(0), glow: new Animated.Value(0) };

/** Feeds `tilt` from the accelerometer. Used once, by the iPod itself. */
export function useTiltSensor() {
  const on = ipodSettingsStore.use((s) => s.parallax);
  useEffect(() => {
    if (!on) return;
    // Measured against a slowly following baseline, so however the phone is held becomes the middle.
    let base: { x: number; y: number } | null = null;
    const now = { x: 0, y: 0 };
    Accelerometer.setUpdateInterval(33);
    const sub = Accelerometer.addListener((g) => {
      base ??= { x: g.x, y: g.y };
      for (const axis of ['x', 'y'] as const) {
        base[axis] += (g[axis] - base[axis]) * 0.02;
        // Negative: things turn against the phone, as if they want to stay where they were.
        const raw = Math.max(-1, Math.min(1, (base[axis] - g[axis]) * 3.5));
        // Small movements count for much less than big ones, so an unsteady hand doesn't stir anything.
        const target = raw * (0.25 + 0.75 * Math.abs(raw));
        now[axis] += (target - now[axis]) * 0.25;
        tilt[axis].setValue(now[axis]);
      }
      // The light shows only while turned.
      tilt.glow.setValue(Math.min(1, Math.hypot(now.x, now.y) * 4));
    });
    return () => { sub.remove(); tilt.x.setValue(0); tilt.y.setValue(0); tilt.glow.setValue(0); };
  }, [on]);
}

/**
 * A band of light across whatever it is laid over, sliding with the tilt. `strength` is how white its middle is,
 * `width` how broad it is (0..0.5 of the gradient). Draws nothing while Tilt Effects is off.
 */
export function Sheen({ strength, width }: { strength: number; width: number }) {
  const on = ipodSettingsStore.use((s) => s.parallax);
  const [size, setSize] = useState({ w: 0, h: 0 });
  if (!on) return null;
  // Three times the area, so its edges never come into view; at rest the light sits towards the top left.
  const slide = (value: Animated.Value, length: number) => value.interpolate({ inputRange: [-1, 1], outputRange: [-length * 0.85, length * 0.35] });
  const white = (alpha: number) => `rgba(255,255,255,${alpha})`;
  return (
    <Animated.View
      pointerEvents="none"
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={[StyleSheet.absoluteFill, { overflow: 'hidden', opacity: tilt.glow }]}
    >
      <Animated.View style={{ position: 'absolute', left: -size.w, top: -size.h, width: size.w * 3, height: size.h * 3,
        transform: [{ translateX: slide(tilt.x, size.w) }, { translateY: slide(tilt.y, size.h) }] }}>
        <LinearGradient
          colors={[white(0), white(strength / 4), white(strength), white(strength / 4), white(0)]}
          locations={[0.5 - width, 0.5 - width / 2, 0.5, 0.5 + width / 2, 0.5 + width]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </Animated.View>
  );
}
