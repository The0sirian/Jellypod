import { Accelerometer } from 'expo-sensors';
import { useEffect } from 'react';
import { Animated } from 'react-native';
import { ipodSettingsStore } from './settings';

/** How far the phone is turned (x) and tipped (y), each -1..1. Both 0 while Tilt Effects is off. */
export const tilt = { x: new Animated.Value(0), y: new Animated.Value(0) };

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
    });
    return () => { sub.remove(); tilt.x.setValue(0); tilt.y.setValue(0); };
  }, [on]);
}
