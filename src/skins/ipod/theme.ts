import { createContext, useContext, useMemo } from 'react';
import { useColorScheme, type TextStyle } from 'react-native';
import { luminance, mix } from './colors';
import { ipodSettingsStore, type ThemeChoice } from './settings';

/** Height of one plain menu row. */
export const screen = { rowHeight: 27 };

/**
 * Colours of the screen (menus, Now Playing, the popup, ...). Light is the look the app started with; dark takes its
 * colours from the original Now Playing screenshot: black screen, white title, grey artist and album lines,
 * dark progress bar with a blue fill. The body and wheel colours are separate (colors.ts).
 */
export interface Palette {
  dark: boolean;
  bg: string;
  /** Row text. */
  text: string;
  /** Emphasised text: the song title on Now Playing, scores. */
  strong: string;
  /** Second-level text: details, the artist line. */
  muted: string;
  /** Third-level text: hints, counters. */
  faint: string;
  /** Greyed-out rows. */
  dim: string;
  /** Title bar: gradient colours (with their positions), the line under it, and the title text. */
  titleColors: string[];
  titleLocations: number[];
  titleBorder: string;
  titleText: string;
  /** The highlighted row. */
  highlight: [string, string];
  highlightText: string;
  /** Blue for the Play rows and links. */
  accent: string;
  /** The line under an album title (the artist). */
  subtitle: string;
  separator: string;
  /** The tinted Play / Play Shuffled group, and the heavier line under it. */
  actionBg: string;
  actionLine: string;
  placeholderBg: string;
  placeholderIcon: string;
  scrollTrack: string;
  scrollEdge: string;
  scrollThumb: string;
  inputBg: string;
  inputIcon: string;
  inputPlaceholder: string;
  panelBorder: string;
  /** A reflection fading into the background. */
  fade: [string, string];
  /** Progress bar track (top, middle, bottom) and its top and bottom edge lines. */
  barTrack: [string, string, string];
  barTop: string;
  barBottom: string;
  /** Shuffle / repeat icons when on and when off. */
  iconOn: string;
  iconOff: string;
  good: string;
  bad: string;
  error: string;
  spinner: string;
  /** Progress bar fill, from top to bottom. */
  fill: [string, string, string];
  /** Lettering of menu rows and the title, and what goes before the picked row (other skins' displays). */
  font?: TextStyle;
  marker?: string;
}

const CLASSIC_FILL: [string, string, string] = ['#2784e6', '#2786e6', '#3dcffc'];

export const lightPalette: Palette = {
  dark: false,
  bg: '#ffffff',
  text: '#000000',
  strong: '#3c3c3c',
  muted: '#555555',
  faint: '#6b6b6b',
  dim: '#888888',
  titleColors: ['#f1f1f1', '#e7e7e7', '#cfcfcf', '#a8a8a8'],
  titleLocations: [0, 0.45, 0.62, 1],
  titleBorder: '#6a6a6a',
  titleText: '#4a4a4a',
  highlight: ['#6eb4f5', '#2d7fe0'],
  highlightText: '#ffffff',
  accent: '#1f6fd0',
  subtitle: '#6a7c99',
  separator: '#c9ced6',
  actionBg: '#eef1f6',
  actionLine: '#aab2c0',
  placeholderBg: '#d9dce1',
  placeholderIcon: '#9aa0aa',
  scrollTrack: '#e6e6e6',
  scrollEdge: '#999999',
  scrollThumb: '#3a86e0',
  inputBg: '#eef1f6',
  inputIcon: '#6a7c99',
  inputPlaceholder: '#9aa3b2',
  panelBorder: '#6a6a6a',
  fade: ['rgba(255,255,255,0.55)', '#ffffff'],
  barTrack: ['#f2f2f2', '#f2f2f2', '#b9b9b9'],
  barTop: '#cecece',
  barBottom: '#5a5a5a',
  iconOn: '#1f6fd0',
  iconOff: '#a9adb4',
  good: '#3d9a4a',
  bad: '#d9534f',
  error: '#cc0000',
  spinner: '#333333',
  fill: CLASSIC_FILL,
};

export const darkPalette: Palette = {
  dark: true,
  bg: '#000000',
  text: '#f2f2f2',
  strong: '#ffffff',
  muted: '#b4b4b4',
  faint: '#8c8c8c',
  dim: '#666666',
  titleColors: ['#5c5c62', '#303034'],
  titleLocations: [0, 1],
  titleBorder: '#18181a',
  titleText: '#ffffff',
  highlight: ['#4f9df2', '#1d63c7'],
  highlightText: '#ffffff',
  accent: '#5aa9f0',
  subtitle: '#8fa6c6',
  separator: '#2a2a2d',
  actionBg: '#121a26',
  actionLine: '#3a4658',
  placeholderBg: '#1c1c1e',
  placeholderIcon: '#6a6a70',
  scrollTrack: '#161618',
  scrollEdge: '#3a3a3c',
  scrollThumb: '#3a86e0',
  inputBg: '#121a26',
  inputIcon: '#8fa6c6',
  inputPlaceholder: '#6c7686',
  panelBorder: '#4a4a4e',
  fade: ['rgba(0,0,0,0.55)', '#000000'],
  barTrack: ['#3d3d40', '#28282a', '#111113'],
  barTop: '#555558',
  barBottom: '#000000',
  iconOn: '#5aa9f0',
  iconOff: '#6a6a6e',
  good: '#2f9e44',
  bad: '#d9534f',
  error: '#ff6b6b',
  spinner: '#ffffff',
  fill: CLASSIC_FILL,
};

/** Cover Flow has its own colours and its own light/dark setting, independent of the rest of the screen. */
export interface CoverPalette {
  dark: boolean;
  bg: string;
  /** A reflection fading into the background. */
  fade: [string, string];
  title: string;
  caption: string;
  placeholderBg: string;
  placeholderIcon: string;
  spinner: string;
}

export const darkCoverPalette: CoverPalette = {
  dark: true,
  bg: '#000000',
  fade: ['rgba(0,0,0,0.55)', '#000000'],
  title: '#ffffff',
  caption: '#bbbbbb',
  placeholderBg: '#333333',
  placeholderIcon: '#777777',
  spinner: '#ffffff',
};

export const lightCoverPalette: CoverPalette = {
  dark: false,
  bg: '#f1f2f5',
  fade: ['rgba(241,242,245,0.55)', '#f1f2f5'],
  title: '#1c1c1e',
  caption: '#5a5f6b',
  placeholderBg: '#d9dce1',
  placeholderIcon: '#9aa0aa',
  spinner: '#333333',
};

/** "System" follows the phone's own light or dark mode. */
const resolve = (choice: ThemeChoice, system: 'light' | 'dark' | null | undefined): 'light' | 'dark' =>
  choice === 'system' ? (system === 'dark' ? 'dark' : 'light') : choice;

/** Which theme setting the screens below follow: the menus', unless a provider says Now Playing. */
export const ThemeKey = createContext<'uiTheme' | 'nowPlayingTheme'>('uiTheme');

/** A skin with a display of its own sets its colours here; the iPod's theme settings then don't apply. */
export const PaletteOverride = createContext<Palette | null>(null);

export function usePalette(): Palette {
  const own = useContext(PaletteOverride);
  const key = useContext(ThemeKey);
  const choice = ipodSettingsStore.use((s) => s[key]);
  const system = useColorScheme();
  const accent = ipodSettingsStore.use((s) => s.accentColor);
  const base = resolve(choice, system) === 'dark' ? darkPalette : lightPalette;
  // Memoised: styles are rebuilt only when the palette is a new object.
  const chosen = useMemo(() => (accent ? withAccent(base, accent) : base), [base, accent]);
  return own ?? chosen;
}

/** For things drawn over a darkened cover: dark whatever the theme says, still with the chosen accent. */
export function useDarkPalette(): Palette {
  const accent = ipodSettingsStore.use((s) => s.accentColor);
  return useMemo(() => (accent ? withAccent(darkPalette, accent) : darkPalette), [accent]);
}

/** The palette with the chosen colour wherever the original is blue. */
function withAccent(p: Palette, color: string): Palette {
  const text = p.dark ? mix(color, '#ffffff', 0.3) : mix(color, '#000000', 0.12);
  return {
    ...p,
    highlight: [mix(color, '#ffffff', 0.25), mix(color, '#000000', 0.12)],
    highlightText: luminance(color) > 0.65 ? '#000000' : '#ffffff',
    accent: text,
    iconOn: text,
    scrollThumb: color,
    fill: [color, color, mix(color, '#ffffff', 0.4)],
  };
}

export function useCoverPalette(): CoverPalette {
  const choice = ipodSettingsStore.use((s) => s.coverFlowTheme);
  const system = useColorScheme();
  return resolve(choice, system) === 'dark' ? darkCoverPalette : lightCoverPalette;
}

/** Styles built from the current palette. Pass a module-level factory so the result is cached until the palette changes. */
export function useThemedStyles<T>(factory: (p: Palette) => T): { styles: T; palette: Palette } {
  const palette = usePalette();
  const styles = useMemo(() => factory(palette), [factory, palette]);
  return { styles, palette };
}
