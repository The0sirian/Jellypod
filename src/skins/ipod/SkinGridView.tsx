import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { push, registerInput } from '../../core/nav';
import { accentPresets, autoColor, makeBodyTheme, partPresets, presets, type ColorKey } from './colors';
import { pickerPage } from './pages';
import { ipodSettingsStore, updateIpodSettings } from './settings';
import { useThemedStyles, type Palette } from './theme';

const COLUMNS = 5;
const TEXTURE_HEIGHT = 34;

const changeTexture = (dir: number) => {
  const next = Math.round(ipodSettingsStore.get().textureStrength * 10) + dir;
  updateIpodSettings({ textureStrength: Math.max(0, Math.min(10, next)) / 10 });
};

const PARTS = [
  { key: 'bodyColor', label: 'Body' },
  { key: 'wheelColor', label: 'Wheel' },
  { key: 'centerColor', label: 'Button' },
  { key: 'labelColor', label: 'Wheel Text' },
] as const;
const PART_ROW = -1;
/** Which part was being coloured, so coming back from Custom stays on it. */
let lastPart = 0;

/**
 * Colours as previews in a grid. Without `colorKey`: the iPod's parts, picked in the row above, with the grain's
 * strength below. With it: that one colour (the accent). The last preview is Custom.
 */
export function SkinGridView({ active, colorKey }: { active: boolean; colorKey?: ColorKey }) {
  const parts = !colorKey;
  const [part, setPart] = useState(lastPart);
  const key = colorKey ?? PARTS[part].key;
  const list = key === 'bodyColor' ? presets : key === 'accentColor' ? accentPresets : partPresets;
  const CUSTOM = list.length;
  // One step of the wheel past Custom reaches the texture row (body only).
  // The grain belongs to the body (the button shares it), so only Body has the row.
  const textured = key === 'bodyColor';
  const TEXTURE_ROW = textured ? CUSTOM + 1 : -2;
  const LAST = textured ? TEXTURE_ROW : CUSTOM;
  const FIRST = parts ? PART_ROW : 0;
  const changePart = (dir: number) => {
    setPart((part + dir + PARTS.length) % PARTS.length);
    setCursor(PART_ROW);
  };
  const choose = (index: number) => {
    if (index === CUSTOM) push(pickerPage(key));
    else updateIpodSettings({ [key]: list[index].color });
  };
  const { styles, palette } = useThemedStyles(makeStyles);
  const body = ipodSettingsStore.use((s) => s[key]);
  const strength = ipodSettingsStore.use((s) => s.textureStrength);
  const preset = list.findIndex((p) => p.color === body);
  const current = preset < 0 ? CUSTOM : preset;
  const [cursor, setCursor] = useState(parts ? PART_ROW : current);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => { lastPart = part; }, [part]);

  const latest = useRef(cursor);
  useLayoutEffect(() => { latest.current = cursor; });

  useEffect(() => {
    if (!active) return;
    const move = (d: number) => setCursor((c) => Math.max(FIRST, Math.min(LAST, c + d)));
    registerInput({
      scroll: (d) => move(Math.sign(d)),
      select: () => {
        if (latest.current === PART_ROW) changePart(1);
        else if (latest.current !== TEXTURE_ROW) choose(latest.current);
      },
      // Left and right: the part or the grain on their rows, otherwise one preview along.
      adjust: (dir) => {
        if (latest.current === PART_ROW) changePart(dir);
        else if (latest.current === TEXTURE_ROW) changeTexture(dir);
        else move(dir);
        return true;
      },
    });
    return () => registerInput(null);
  // `choose`, `changePart` and the row numbers only depend on the part shown.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, key]);

  const rows = Math.ceil((CUSTOM + 1) / COLUMNS);
  // `size` is the grid's own area, between the two rows.
  const cell = Math.floor(Math.max(0, Math.min(size.w / COLUMNS, size.h / rows)));
  const onTexture = cursor === TEXTURE_ROW;

  return (
    <View style={styles.container}>
      {!parts ? null : (
      <Pressable style={[styles.row, styles.partRow]} onPress={() => changePart(1)}>
        {cursor === PART_ROW ? <LinearGradient colors={palette.highlight} style={StyleSheet.absoluteFill} /> : null}
        <Pressable onPress={() => changePart(-1)} hitSlop={8} accessibilityLabel="Previous part">
          <Ionicons name="chevron-back" size={18} color={cursor === PART_ROW ? palette.highlightText : palette.text} />
        </Pressable>
        <Text style={[styles.label, styles.partName, cursor === PART_ROW && styles.hiText]}>{PARTS[part].label}</Text>
        <Pressable onPress={() => changePart(1)} hitSlop={8} accessibilityLabel="Next part">
          <Ionicons name="chevron-forward" size={18} color={cursor === PART_ROW ? palette.highlightText : palette.text} />
        </Pressable>
      </Pressable>
      )}
      <View style={styles.gridArea} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        <View style={[styles.grid, { width: cell * COLUMNS }]}>
          {Array.from({ length: cell ? CUSTOM + 1 : 0 }, (_, i) => {
            const custom = i === CUSTOM;
            // The custom preview shows the chosen colour once there is one, dark until then.
            const color = custom ? (current === CUSTOM ? body : '#26262a') : list[i].color || autoColor(key, ipodSettingsStore.get());
            const theme = makeBodyTheme(color);
            const mark = theme.statusBar === 'dark' ? '#000' : '#fff';
            return (
              <Pressable
                key={i}
                onPress={() => { setCursor(i); choose(i); }}
                accessibilityRole="button"
                accessibilityLabel={custom ? 'Custom colour' : list[i].name}
                accessibilityState={{ selected: i === current }}
                style={{ width: cell, height: cell, padding: 2 }}
              >
                <View style={[styles.ring, i === cursor && { borderColor: palette.highlight[1] }]}>
                  <View style={styles.swatch}>
                    <LinearGradient colors={theme.body} style={StyleSheet.absoluteFill} />
                    <LinearGradient colors={['rgba(255,255,255,0.35)', 'rgba(255,255,255,0.04)']} style={styles.gloss} />
                    {i === current ? <Ionicons name="checkmark" size={cell * 0.45} color={mark} /> : null}
                    {custom ? <View style={styles.badge}><ColourWheel size={cell * 0.34} /></View> : null}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
      {!textured ? (parts ? <View style={styles.row} /> : null) : (
      <Pressable style={[styles.row, styles.textureRow]} onPress={() => setCursor(TEXTURE_ROW)}>
        {onTexture ? <LinearGradient colors={palette.highlight} style={StyleSheet.absoluteFill} /> : null}
        <Text style={[styles.label, onTexture && styles.hiText]}>Texture</Text>
        <Pressable onPress={() => { setCursor(TEXTURE_ROW); changeTexture(-1); }} hitSlop={8} accessibilityLabel="Less texture">
          <Ionicons name="remove" size={20} color={onTexture ? palette.highlightText : palette.text} />
        </Pressable>
        <Text style={[styles.value, onTexture && styles.hiText]}>{Math.round(strength * 100)}%</Text>
        <Pressable onPress={() => { setCursor(TEXTURE_ROW); changeTexture(1); }} hitSlop={8} accessibilityLabel="More texture">
          <Ionicons name="add" size={20} color={onTexture ? palette.highlightText : palette.text} />
        </Pressable>
      </Pressable>
      )}
    </View>
  );
}

const HUES = ['#ff3b30', '#ffcc00', '#34c759', '#32ade6', '#5856d6', '#ff2d92'];

/** Six coloured slices: a small colour wheel. */
function ColourWheel({ size }: { size: number }) {
  const point = (i: number) => `${10 + 10 * Math.cos((i * Math.PI) / 3)} ${10 + 10 * Math.sin((i * Math.PI) / 3)}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      {HUES.map((c, i) => <Path key={c} d={`M10 10 L${point(i)} A10 10 0 0 1 ${point(i + 1)} Z`} fill={c} />)}
    </Svg>
  );
}

const makeStyles = (p: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.bg },
  gridArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  ring: { flex: 1, borderWidth: 2, borderColor: 'transparent', borderRadius: 12, padding: 1 },
  swatch: {
    flex: 1, borderRadius: 9, overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: p.dim,
  },
  gloss: { position: 'absolute', left: 0, right: 0, top: 0, height: '45%' },
  badge: { position: 'absolute', right: 2, bottom: 2 },
  row: { height: TEXTURE_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 8 },
  partRow: { borderBottomWidth: 2, borderBottomColor: p.actionLine },
  textureRow: { borderTopWidth: 2, borderTopColor: p.actionLine },
  partName: { textAlign: 'center' },
  label: { flex: 1, fontSize: 16, fontWeight: '700', color: p.text },
  value: { width: 44, textAlign: 'center', fontSize: 13, fontWeight: '600', color: p.muted },
  hiText: { color: p.highlightText },
});
