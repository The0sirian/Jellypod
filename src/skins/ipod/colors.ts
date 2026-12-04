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
  centerBorder: string;
  label: string;
  /** Status bar text colour that reads on this body. */
  statusBar: 'light' | 'dark';
  /** How strongly to show the grain; it shows up more on light bodies. */
  textureOpacity: number;
}

/**
 * Everything is derived from one colour. Dark, grey bodies get a dark wheel (like the black
 * iPod); light or colourful bodies get a white wheel (like the silver and coloured models).
 */
export function makeBodyTheme(color: string): BodyTheme {
  const lum = luminance(color);
  const { s } = hexToHsl(color);
  const whiteWheel = lum > 0.55 || s > 0.3;
  const body: [string, string] = [mix(color, '#ffffff', 0.1), mix(color, '#000000', 0.22)];

  if (whiteWheel) {
    return {
      body,
      wheel: ['#ffffff', '#e9e9ec'],
      wheelBorder: mix(color, '#000000', 0.25),
      center: ['#e6e6ea', '#cfcfd4'],
      centerBorder: '#b8b8be',
      label: '#a2a6ad',
      statusBar: lum > 0.55 ? 'dark' : 'light',
      textureOpacity: lum > 0.55 ? 0.7 : 1,
    };
  }
  return {
    body,
    wheel: [mix(color, '#ffffff', 0.08), mix(color, '#000000', 0.08)],
    wheelBorder: mix(color, '#000000', 0.35),
    center: [mix(color, '#ffffff', 0.1), mix(color, '#000000', 0.15)],
    centerBorder: mix(color, '#000000', 0.4),
    label: '#d8d8dc',
    statusBar: 'light',
    textureOpacity: 1,
  };
}
