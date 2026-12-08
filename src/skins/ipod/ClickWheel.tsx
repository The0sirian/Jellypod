import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState, type ReactNode } from 'react';
import { Image, PanResponder, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { makeBodyTheme } from './colors';
import { ipodSettingsStore } from './settings';
import { click, tick } from '../../core/nav';

/** Neutral grain tile (scripts/make-texture.ps1); @2x only, so a grain is 1.5 device pixels on 3x phones. */
export const BODY_TEXTURE = require('../../../assets/ipod/body-texture.png');

/** Degrees of rotation per scroll step (24 notches per full turn). */
const STEP_DEG = 15;
/** Rotation below this many degrees counts as a tap, not a spin. */
const TAP_SLOP_DEG = 8;

/**
 * Wheel speed (degrees per second) to items moved per notch: [below this speed, items]. A comfortable
 * turn (about 150 degrees per second) stays at one item per notch, so slow scrolling is precise;
 * a brisk spin moves several, and a flick through a big library flies. Tune these to taste.
 */
const SPEED_STEPS: [number, number][] = [[240, 1], [420, 2], [650, 4], [950, 8], [1400, 16]];
const FASTEST_STEPS = 32;

function stepsFor(speed: number): number {
  for (const [below, steps] of SPEED_STEPS) if (speed < below) return steps;
  return FASTEST_STEPS;
}

/** What the wheel does. Pass a module-level constant: the gesture handler is created once. */
export interface WheelActions {
  /** One call per notch. `delta` is the number of steps, signed: 1 when slow, more when the wheel is spun fast. */
  scroll: (delta: number) => void;
  select: () => void;
  menu: () => void;
  playPause: () => void;
  prev: () => void;
  next: () => void;
  /** Holding the left (-1) or right (1) button: called again and again, `repeat` counting up from 0. */
  scrub: (dir: 1 | -1, repeat: number) => void;
  /** Holding MENU: search, from anywhere. */
  search: () => void;
  /** Holding the centre button. */
  longSelect: () => void;
  /** Holding the bottom button: jump to Now Playing; held there, the device list (or back). */
  nowPlaying: () => void;
}

/** How long MENU must be held to count as a hold. */
const HOLD_MS = 500;
/** Time between scrub steps while an arrow stays held. */
const SCRUB_MS = 200;

/** Wheel centre in window coordinates. There is only one click wheel on screen. */
const wheelOrigin = { x: 0, y: 0 };

/**
 * Turns touches on the ring into rotation steps and button taps. Lives outside the component so
 * its gesture state (angles, accumulated rotation) is plain mutable data, not render state.
 */
function createWheelResponder(actions: WheelActions) {
  let lastAngle = 0;
  let acc = 0;
  let travelled = 0;
  let lastMove = 0;
  /** Smoothed rotation speed in degrees per second. */
  let speed = 0;
  // Holding MENU or an arrow: a timer started on touch, and a flag so the release afterwards isn't also a tap.
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let held = false;
  let scrubTimer: ReturnType<typeof setInterval> | null = null;
  const clearHold = () => {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    if (scrubTimer) { clearInterval(scrubTimer); scrubTimer = null; }
  };
  const isMenuZone = (angle: number) => angle >= -135 && angle < -45;

  const angleOf = (e: GestureResponderEvent) => {
    const dx = e.nativeEvent.pageX - wheelOrigin.x;
    const dy = e.nativeEvent.pageY - wheelOrigin.y;
    return (Math.atan2(dy, dx) * 180) / Math.PI;
  };

  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      lastAngle = angleOf(e);
      acc = 0;
      travelled = 0;
      lastMove = Date.now();
      speed = 0;
      held = false;
      clearHold();
      const angle = lastAngle;
      holdTimer = setTimeout(() => {
        // Only while still pressing without turning the wheel.
        if (travelled > TAP_SLOP_DEG) return;
        held = true;
        click();
        // MENU searches, play/pause goes to Now Playing; the arrows scrub through the song.
        if (isMenuZone(angle)) return actions.search();
        if (angle >= 45 && angle < 135) return actions.nowPlaying();
        const dir = angle >= -45 && angle < 45 ? 1 : -1;
        let repeat = 0;
        actions.scrub(dir, repeat);
        scrubTimer = setInterval(() => actions.scrub(dir, ++repeat), SCRUB_MS);
      }, HOLD_MS);
    },
    onPanResponderMove: (e) => {
      const angle = angleOf(e);
      let d = angle - lastAngle;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      lastAngle = angle;
      acc += d;
      travelled += Math.abs(d);
      // Turning the wheel ends a hold.
      if (travelled > TAP_SLOP_DEG) clearHold();

      // How fast the finger is turning, smoothed over a few touch events. After a pause (more than
      // 120 ms between events) the measurement starts again from the new movement.
      const now = Date.now();
      const dt = Math.max(8, now - lastMove);
      lastMove = now;
      const instant = (Math.abs(d) / dt) * 1000;
      speed = dt > 120 ? instant : speed * 0.5 + instant * 0.5;

      // Clockwise (positive in screen coordinates) scrolls down / turns up. Each notch moves one item when
      // turning slowly and more as the wheel gets faster.
      while (acc >= STEP_DEG) { acc -= STEP_DEG; tick(); actions.scroll(stepsFor(speed)); }
      while (acc <= -STEP_DEG) { acc += STEP_DEG; tick(); actions.scroll(-stepsFor(speed)); }
    },
    onPanResponderTerminate: clearHold,
    onPanResponderRelease: (e) => {
      clearHold();
      if (held || travelled > TAP_SLOP_DEG) return;
      const angle = angleOf(e);
      click();
      if (isMenuZone(angle)) actions.menu();
      else if (angle >= -45 && angle < 45) actions.next();
      else if (angle >= 45 && angle < 135) actions.playPause();
      else actions.prev();
    },
  });
}

type WheelColors = Pick<ReturnType<typeof makeBodyTheme>, 'wheel' | 'wheelBorder' | 'label' | 'center' | 'centerBorder' | 'centerTextureOpacity'>;

/** For another skin: its own `colors`, `plain` leaves out the printed labels, `children` are drawn on the ring. */
export function ClickWheel({ size, actions, colors, plain, children }: {
  size: number; actions: WheelActions; colors?: WheelColors; plain?: boolean; children?: ReactNode;
}) {
  const settings = ipodSettingsStore.use((s) => s);
  const theme = { ...makeBodyTheme(settings.bodyColor, settings), ...colors };
  const centerSize = size * 0.38;
  const wheelRef = useRef<React.ComponentRef<typeof View>>(null);
  const [responder] = useState(() => createWheelResponder(actions));
  const onSelect = actions.select;
  const measure = () =>
    wheelRef.current?.measureInWindow((x, y, w, h) => {
      // Wheel centre in window coordinates; touches arrive as pageX/pageY.
      wheelOrigin.x = x + w / 2;
      wheelOrigin.y = y + h / 2;
    });

  const labelStyle = { color: theme.label };

  return (
    <View
      ref={wheelRef}
      onLayout={measure}
      style={[styles.wheel, { width: size, height: size, borderRadius: size / 2, borderColor: theme.wheelBorder }]}
      {...responder.panHandlers}
    >
      <LinearGradient colors={theme.wheel} style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]} />
      {children}
      {plain ? null : (<>
      <Text style={[styles.menu, labelStyle, { top: size * 0.09 }]}>MENU</Text>
      <View style={[styles.side, { left: size * 0.08 }]}>
        <Ionicons name="play-back" size={size * 0.07} color={theme.label} />
      </View>
      <View style={[styles.side, { right: size * 0.08 }]}>
        <Ionicons name="play-forward" size={size * 0.07} color={theme.label} />
      </View>
      <View style={[styles.bottom, { bottom: size * 0.085 }]}>
        <Ionicons name="play" size={size * 0.05} color={theme.label} />
        <Ionicons name="pause" size={size * 0.05} color={theme.label} />
      </View>
      </>)}
      <Pressable
        onPress={() => { click(); onSelect(); }}
        onLongPress={() => { click(); actions.longSelect(); }}
        delayLongPress={450}
        style={({ pressed }) => [
          styles.center,
          {
            width: centerSize, height: centerSize, borderRadius: centerSize / 2,
            borderColor: theme.centerBorder, opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <LinearGradient colors={theme.center} style={[StyleSheet.absoluteFill, { borderRadius: centerSize / 2 }]} />
        <Image
          source={BODY_TEXTURE}
          resizeMode="repeat"
          style={{ position: 'absolute', left: 0, top: 0, width: centerSize, height: centerSize, opacity: theme.centerTextureOpacity * settings.textureStrength }}
        />
        {/* A skin with its own colours draws its own button. */}
        {colors ? null : <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.rim, { borderRadius: centerSize / 2, borderBottomColor: theme.centerRim }]} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wheel: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, overflow: 'hidden' },
  menu: { position: 'absolute', fontWeight: '800', fontSize: 13, letterSpacing: 1 },
  side: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center' },
  bottom: { position: 'absolute', flexDirection: 'row' },
  center: { borderWidth: 1, overflow: 'hidden' },
  rim: { borderWidth: 1, borderColor: 'transparent' },
});
