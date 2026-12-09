/** Body colours: presets, colour maths, and the palette derived from one body colour. */

export interface Hsl { h: number; s: number; l: number } // h 0..360, s/l 0..1

export const presets: { name: string; color: string }[] = [
  { name: 'Black', color: '#36363a' },
  { name: 'Silver', color: '#dedee2' },
  { name: 'White', color: '#f2f2f0' },
  { name: 'Blue', color: '#3d6fb8' },
  { name: 'Pink', color: '#e27fae' },
  { name: 'Green', color: '#6daf4c' },
  { name: 'Red', color: '#b5242d' },
  { name: 'Gold', color: '#c9a96b' },
  { name: 'Purple', color: '#6b4c9f' },
  { name: 'Teal', color: '#2e8c8c' },
];

export const DEFAULT_BODY = presets[0].color;

/** For the wheel, centre button and wheel text: Auto ('') or any body colour. */
export const partPresets = [{ name: 'Auto', color: '' }, ...presets];

export type PartKey = 'wheelColor' | 'centerColor' | 'labelColor';
export type ColorKey = 'bodyColor' | 'accentColor' | PartKey;

export const CLASSIC_ACCENT = '#2d7fe0';
export const accentPresets: { name: string; color: string }[] = [
  { name: 'Blue', color: '' },
  { name: 'Pink', color: '#d6538f' },
  { name: 'Red', color: '#c8323b' },
  { name: 'Orange', color: '#e8791a' },
  { name: 'Gold', color: '#b08d3f' },
  { name: 'Green', color: '#4f9a34' },
  { name: 'Teal', color: '#23898c' },
  { name: 'Purple', color: '#7a55b8' },
  { name: 'Graphite', color: '#6b6b72' },
];

// ---------- conversions ----------

function toRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function toHex([r, g, b]: number[]): string {
  return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}

export function hexToHsl(hex: string): Hsl {
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return { h, s, l };
}

export function hslToHex({ h, s, l }: Hsl): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}

/** Blend `hex` towards `target` by `amount` (0..1). */
export function mix(hex: string, target: string, amount: number): string {
  const a = toRgb(hex);
  const b = toRgb(target);
  return toHex(a.map((v, i) => v + (b[i] - v) * amount));
}

/** Perceived brightness 0..1. */
export function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

// ---------- palette ----------

export interface BodyTheme {
  body: [string, string];
  wheel: [string, string];
  wheelBorder: string;
  center: [string, string];
  /** The grain on the centre button, which is the same material as the body. */
  centerTextureOpacity: number;
  centerBorder: string;
  /** The light caught by the lower rim of the dished centre button. */
  centerRim: string;
  label: string;
  /** Status bar text colour that reads on this body. */
  statusBar: 'light' | 'dark';
  /** How strongly to show the grain; it shows up more on light bodies. */
  textureOpacity: number;
}

/** The user's own choices for the parts; empty or missing follows the body. */
export type Parts = Partial<Record<PartKey, string>>;

const grain = (color: string) => (luminance(color) > 0.55 ? 0.7 : 1);

/**
 * Everything is derived from the body colour unless a part has its own. Dark, grey bodies get a dark wheel (like the black
 * iPod); light or colourful bodies get a white wheel (like the silver and coloured models).
 */
export function makeBodyTheme(color: string, parts: Parts = {}): BodyTheme {
  const lum = luminance(color);
  const { s } = hexToHsl(color);
  const whiteWheel = lum > 0.55 || s > 0.3;
  const body: [string, string] = [mix(color, '#ffffff', 0.1), mix(color, '#000000', 0.22)];

  // Nearly flat, and on a dark body clearly darker than it, so the ring stands out.
  const wheel: [string, string] = parts.wheelColor
    ? [mix(parts.wheelColor, '#ffffff', 0.02), mix(parts.wheelColor, '#000000', 0.02)]
    : whiteWheel ? ['#fcfdfe', '#f5f7f8'] : [mix(color, '#000000', 0.38), mix(color, '#000000', 0.43)];
  // The centre is the body's own material, dished: shaded at the top, lit at the bottom.
  const centerColor = parts.centerColor || color;
  const lightCenter = luminance(centerColor) > 0.55;
  const lightWheel = parts.wheelColor ? luminance(parts.wheelColor) > 0.55 : whiteWheel;

  return {
    body,
    wheel,
    wheelBorder: mix(parts.wheelColor || color, '#000000', parts.wheelColor || whiteWheel ? 0.3 : 0.75),
    center: [mix(centerColor, '#000000', lightCenter ? 0.09 : 0.04), mix(centerColor, '#ffffff', lightCenter ? 0.08 : 0.04)],
    centerTextureOpacity: grain(centerColor),
    centerBorder: mix(centerColor, '#000000', lightCenter ? 0.2 : 0.35),
    centerRim: `rgba(255,255,255,${lightCenter ? 0.55 : 0.08})`,
    label: parts.labelColor || (lightWheel ? '#a2a6ad' : '#d8d8dc'),
    statusBar: lum > 0.55 ? 'dark' : 'light',
    textureOpacity: grain(color),
  };
}

/** What a colour setting looks like while it is empty (Auto, or the original blue). */
export function autoColor(key: ColorKey, s: { bodyColor: string; wheelColor: string }): string {
  if (key === 'accentColor') return CLASSIC_ACCENT;
  const theme = makeBodyTheme(s.bodyColor, key === 'wheelColor' ? {} : { wheelColor: s.wheelColor });
  if (key === 'wheelColor') return theme.wheel[1];
  return key === 'labelColor' ? theme.label : s.bodyColor;
}
