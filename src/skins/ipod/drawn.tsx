import { mix } from './colors';
import { ipodSettingsStore } from './settings';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { usePalette } from './theme';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';

/**
 * iPod chrome drawn in code. Colours are sampled from the user's sprites in assets/ipod
 * (middle column of each image), so these match them but scale crisply to any size.
 */

// ---------- title bar ----------

/** Light: titlebar.png (light grey fading to mid grey). Dark: near black. The colours come from the palette. */
export function TitleBarBackground() {
  const p = usePalette();
  return (
    <LinearGradient
      colors={p.titleColors as [string, string, ...string[]]}
      locations={p.titleLocations as [number, number, ...number[]]}
      style={styles.titleBar}
    />
  );
}

// ---------- battery (battery.png 36×19, interior 32×16 at 1,1) ----------

const GREEN = [['#aff152', 0], ['#bfff66', 0.13], ['#cfff8c', 0.27], ['#a4e647', 0.4], ['#6bad0e', 0.53], ['#63a506', 0.6], ['#63a506', 1]] as const;
const RED = [['#ff7676', 0], ['#ff9898', 0.13], ['#ffb0b0', 0.27], ['#ff8080', 0.4], ['#e31e1e', 0.53], ['#d71212', 0.6], ['#d81313', 1]] as const;

export function Battery({ level, height }: { level: number; height: number }) {
  const width = (height * 36) / 19;
  const fill = Math.max(0, Math.min(1, level)) * 32;
  const stops = level < 0.2 ? RED : GREEN;
  return (
    <Svg width={width} height={height} viewBox="0 0 36 19">
      <Defs>
        <SvgGradient id="batt-in" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#515151" />
          <Stop offset="1" stopColor="#979797" />
        </SvgGradient>
        <SvgGradient id="batt-fill" x1="0" y1="0" x2="0" y2="1">
          {stops.map(([c, o]) => <Stop key={o} offset={o} stopColor={c} />)}
        </SvgGradient>
      </Defs>
      <Rect x={0.5} y={0.5} width={33} height={17} fill="url(#batt-in)" stroke="#5a5a5a" strokeWidth={1} />
      <Rect x={34} y={5} width={2} height={8} fill="#5a5a5a" />
      {fill > 0 ? <Rect x={1} y={1} width={fill} height={16} fill="url(#batt-fill)" /> : null}
    </Svg>
  );
}

// ---------- play / pause (19×20) ----------

/** Glossy blue, light in the middle and darker at the top and bottom edges. */
function BlueGloss({ id }: { id: string }) {
  const accent = ipodSettingsStore.use((s) => s.accentColor);
  const edge = accent ? mix(accent, '#000000', 0.25) : '#0072ab';
  const mid = accent || '#139ce0';
  const light = accent ? mix(accent, '#ffffff', 0.45) : '#62cbff';
  return (
    <SvgGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <Stop offset="0" stopColor={edge} />
      <Stop offset="0.18" stopColor={mid} />
      <Stop offset="0.36" stopColor={light} />
      <Stop offset="0.64" stopColor={light} />
      <Stop offset="0.82" stopColor={mid} />
      <Stop offset="1" stopColor={edge} />
    </SvgGradient>
  );
}

export function PlayIcon({ size }: { size: number }) {
  return (
    <Svg width={(size * 19) / 20} height={size} viewBox="0 0 19 20">
      <Defs><BlueGloss id="play" /></Defs>
      <Polygon points="3,2 17,10 3,18" fill="url(#play)" stroke="#5a5a5a" strokeWidth={1} strokeLinejoin="round" />
    </Svg>
  );
}

export function PauseIcon({ size }: { size: number }) {
  return (
    <Svg width={(size * 19) / 20} height={size} viewBox="0 0 19 20">
      <Defs><BlueGloss id="pause" /></Defs>
      <Rect x={2.5} y={1.5} width={5} height={17} fill="url(#pause)" stroke="#5a5a5a" strokeWidth={1} />
      <Rect x={11.5} y={1.5} width={5} height={17} fill="url(#pause)" stroke="#5a5a5a" strokeWidth={1} />
    </Svg>
  );
}

// ---------- shuffle / repeat (30×21, solid #5a5a5a, traced from the sprites) ----------

const ICON_GREY = '#5a5a5a';
const STROKE = 2.6;

export function ShuffleIcon({ height, color = ICON_GREY }: { height: number; color?: string }) {
  return (
    <Svg width={(height * 30) / 21} height={height} viewBox="0 0 30 21">
      {/* Two bars crossing in an S, each ending in an arrowhead on the right. */}
      <Path d="M1.5 4.6 H8 C12.5 4.6 13 14.8 18 14.8 H24" stroke={color} strokeWidth={STROKE} fill="none" />
      <Path d="M1.5 15 H8 C12.5 15 13 4.8 18 4.8 H24" stroke={color} strokeWidth={STROKE} fill="none" />
      <Polygon points="23.5,0.8 28.5,4.8 23.5,8.8" fill={color} />
      <Polygon points="23.5,10.8 28.5,14.8 23.5,18.8" fill={color} />
    </Svg>
  );
}

export function RepeatIcon({ height, one, color = ICON_GREY }: { height: number; one?: boolean; color?: string }) {
  // The 1 and the ring around it are cut out of the icon in the screen's background colour.
  const cutout = usePalette().bg;
  return (
    <Svg width={(height * 30) / 21} height={height} viewBox="0 0 30 21">
      {/* Top-left corner running right into an arrowhead. */}
      <Path d={one ? 'M14.5 4.6 H19' : 'M3.6 13.5 V9.5 Q3.6 4.6 9 4.6 H19'} stroke={color} strokeWidth={STROKE} fill="none" />
      <Polygon points="18.5,0.8 23,4.6 18.5,8.4" fill={color} />
      {/* Bottom-right corner running left, into an arrowhead (plain repeat only). */}
      <Path d={one ? 'M25.8 7 V10.5 Q25.8 15.2 20 15.2 H15' : 'M25.8 7 V10.5 Q25.8 15.2 20 15.2 H11'} stroke={color} strokeWidth={STROKE} fill="none" />
      {one ? (
        <>
          {/* Filled circle with a white "1"; the white ring keeps it apart from the bars. */}
          <Circle cx={7.8} cy={10} r={7.6} fill={color} stroke={cutout} strokeWidth={1.2} />
          <Rect x={7} y={5.8} width={2} height={8.4} fill={cutout} />
        </>
      ) : (
        <Polygon points="11.5,11.4 7,15.2 11.5,19" fill={color} />
      )}
    </Svg>
  );
}

// ---------- progress bar ----------

/**
 * Only the light centre of progress-track.png: #cecece line on top, #f2f2f2 fading to #b9b9b9,
 * #5a5a5a line at the bottom. The blue fill (progress-fill.png) has the same edge lines.
 */
export function ProgressBar({ fraction, knob, style }: { fraction: number; knob?: boolean; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  const pct = `${Math.max(0, Math.min(1, fraction)) * 100}%` as const;
  return (
    <View style={[styles.bar, { borderTopColor: p.barTop, borderBottomColor: p.barBottom }, style]}>
      <LinearGradient colors={p.barTrack} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={p.fill}
        locations={[0, 0.35, 1]}
        style={[styles.barFill, { width: pct }]}
      />
      {knob ? <View style={[styles.knob, { left: pct }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Stretched with left/right (not width: 100%) so it reaches both edges despite parent padding.
  titleBar: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  bar: {
    height: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  barFill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  knob: {
    position: 'absolute', width: 9, height: 9, marginLeft: -4.5,
    backgroundColor: '#fff', borderWidth: 1, borderColor: '#333', transform: [{ rotate: '45deg' }],
  },
});
