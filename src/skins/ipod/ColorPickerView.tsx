import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { autoColor, hexToHsl, hslToHex, type ColorKey, type Hsl } from './colors';
import { registerInput } from '../../core/nav';
import { ipodSettingsStore, updateIpodSettings } from './settings';
import { useThemedStyles, type Palette } from './theme';

type Channel = 'h' | 's' | 'l';

const CHANNELS: { key: Channel; label: string; step: number; min: number; max: number; format: (v: number) => string }[] = [
  { key: 'h', label: 'Hue', step: 4, min: 0, max: 360, format: (v) => `${Math.round(v)}°` },
  { key: 's', label: 'Saturation', step: 0.02, min: 0, max: 1, format: (v) => `${Math.round(v * 100)}%` },
  { key: 'l', label: 'Brightness', step: 0.02, min: 0.08, max: 0.92, format: (v) => `${Math.round(v * 100)}%` },
];

/** Gradient behind each slider, showing what turning the wheel will do. */
function trackColors(c: Channel, hsl: Hsl): [string, string, ...string[]] {
  if (c === 'h') {
    const s = Math.max(hsl.s, 0.6);
    return [0, 60, 120, 180, 240, 300, 359].map((h) => hslToHex({ h, s, l: 0.5 })) as [string, string, ...string[]];
  }
  if (c === 's') return [hslToHex({ ...hsl, s: 0 }), hslToHex({ ...hsl, s: 1 })];
  return [hslToHex({ ...hsl, l: 0.08 }), hslToHex({ ...hsl, l: 0.5 }), hslToHex({ ...hsl, l: 0.92 })];
}

/**
 * Custom body colour. Wheel picks Hue / Saturation / Brightness; the centre button starts and
 * stops adjusting the picked one, and the body changes live. Saved when you leave the screen.
 */
export function ColorPickerView({ active, colorKey: key = 'bodyColor' }: { active: boolean; colorKey?: ColorKey }) {
  const { styles, palette } = useThemedStyles(makeStyles);
  // Kept as HSL (not re-derived from hex) so hue isn't lost when saturation is 0.
  const [hsl, setHsl] = useState<Hsl>(() => hexToHsl(ipodSettingsStore.get()[key] || autoColor(key, ipodSettingsStore.get())));
  const [selected, setSelected] = useState(0);
  const [editing, setEditing] = useState(false);
  const color = hslToHex(hsl);
  const [typing, setTyping] = useState(false);
  /** A typed code takes over when it is a whole one (# optional); anything else leaves the colour alone. */
  const applyHex = (text: string) => {
    const hex = /^#?([0-9a-f]{6})$/i.exec(text.trim())?.[1];
    if (hex) setHsl(hexToHsl(`#${hex}`));
    setTyping(false);
  };

  // Live preview without writing to storage on every wheel notch.
  useEffect(() => { ipodSettingsStore.set({ [key]: color }); }, [key, color]);
  // Save once, when leaving the picker.
  useEffect(() => () => updateIpodSettings({ [key]: ipodSettingsStore.get()[key] }), [key]);

  const latest = useRef({ selected, editing });
  useLayoutEffect(() => { latest.current = { selected, editing }; });

  useEffect(() => {
    if (!active) return;
    /** Changes the highlighted channel (hue, saturation or brightness) by a number of steps. */
    const change = (amount: number) => {
      const ch = CHANNELS[latest.current.selected];
      setHsl((prev) => {
        let v = prev[ch.key] + amount * ch.step;
        // Hue wraps around; the others stop at their ends.
        v = ch.key === 'h' ? (v + 360) % 360 : Math.max(ch.min, Math.min(ch.max, v));
        return { ...prev, [ch.key]: v };
      });
    };
    registerInput({
      scroll: (d) => {
        const { selected: sel, editing: ed } = latest.current;
        if (!ed) {
          setSelected(Math.max(0, Math.min(CHANNELS.length - 1, sel + Math.sign(d))));
          return;
        }
        // A fast spin changes the colour faster (up to six times per notch).
        change(Math.sign(d) * Math.min(Math.abs(d), 6));
      },
      select: () => setEditing((e) => !e),
      // The left and right buttons change the highlighted channel directly, without pressing the centre first.
      adjust: (dir) => { change(dir * 2); return true; },
    });
    return () => registerInput(null);
  }, [active]);

  return (
    <View style={styles.container}>
      <View style={styles.previewRow}>
        <View style={[styles.swatch, { backgroundColor: color }]} />
        {typing ? (
          <TextInput
            style={[styles.hex, styles.hexInput]}
            defaultValue={color.toUpperCase()}
            autoFocus
            selectTextOnFocus
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={7}
            returnKeyType="done"
            onEndEditing={(e) => applyHex(e.nativeEvent.text)}
            accessibilityLabel="Hex colour code"
          />
        ) : (
          <Pressable onPress={() => setTyping(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Type a hex colour code">
            <Text style={styles.hex}>{color.toUpperCase()}</Text>
          </Pressable>
        )}
        <Text style={styles.hint}>{editing ? 'Turn to adjust' : 'Press to adjust'}</Text>
      </View>
      {CHANNELS.map((ch, i) => {
        const hi = i === selected;
        const value = hsl[ch.key];
        // A typed colour can be darker or lighter than the slider reaches.
        const pos = Math.max(0, Math.min(1, (value - ch.min) / (ch.max - ch.min)));
        return (
          <Pressable
            key={ch.key}
            style={styles.channel}
            onPress={() => (hi ? setEditing((e) => !e) : (setSelected(i), setEditing(false)))}
          >
            <View style={styles.labelRow}>
              {hi ? <LinearGradient colors={palette.highlight} style={StyleSheet.absoluteFill} /> : null}
              <Text style={[styles.label, hi && styles.hiText]}>{ch.label}</Text>
              <Text style={[styles.value, hi && styles.hiText]}>{hi && editing ? `◂ ${ch.format(value)} ▸` : ch.format(value)}</Text>
            </View>
            <View style={styles.track}>
              <LinearGradient colors={trackColors(ch.key, hsl)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
              <View style={[styles.marker, { left: `${pos * 100}%` }, hi && editing && styles.markerActive]} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg, paddingBottom: 4 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 6 },
  swatch: { width: 26, height: 26, borderWidth: 1, borderColor: p.dim },
  hex: { fontSize: 14, fontWeight: '700', color: p.strong },
  hexInput: { minWidth: 80, padding: 0, borderBottomWidth: 1, borderBottomColor: p.dim },
  hint: { flex: 1, textAlign: 'right', fontSize: 12, fontWeight: '600', color: p.muted },
  channel: { flex: 1, justifyContent: 'center' },
  labelRow: { height: 24, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  label: { flex: 1, fontSize: 15, fontWeight: '700', color: p.text },
  value: { fontSize: 13, fontWeight: '600', color: p.muted },
  hiText: { color: p.highlightText },
  track: { height: 10, marginHorizontal: 10, marginTop: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: p.faint, justifyContent: 'center' },
  marker: {
    position: 'absolute', width: 8, height: 16, marginLeft: -4, top: -4,
    backgroundColor: '#fff', borderWidth: 1, borderColor: '#333',
  },
  markerActive: { borderColor: '#2d7fe0', borderWidth: 2 },
});
