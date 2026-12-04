import { click, type MenuItem, type Page } from '../../core/nav';
import { accentPresets, type ColorKey } from './colors';
import { ipodSettingsStore, updateIpodSettings, type ThemeChoice } from './settings';

/** The iPod's own rows of the Settings menu. */
export function ipodSettingsRows(): MenuItem[] {
  const s = ipodSettingsStore.get();
  const themes = THEME_KEYS.map((k) => s[k.key]);
  const common = themes.every((t) => t === themes[0]) ? themes[0] : null;
  return [
    { key: 'ipod-colours', label: 'iPod Colours', open: () => coloursPage },
    { key: 'accent', label: 'Accent Colour', detail: accentPresets.find((p) => p.color === s.accentColor)?.name ?? 'Custom',
      open: () => accentPage, adjust: cycleAccent },
    { key: 'clicker', label: 'Clicker', detail: CLICKER_LABEL[s.clicker], chevron: false,
      action: () => cycleClicker(1), adjust: cycleClicker },
    { key: 'text-scroll', label: 'Text Scrolling', detail: s.textScroll === 'loop' ? 'Repeat' : 'Back and Forth', chevron: false,
      action: toggleTextScroll, adjust: toggleTextScroll },
    { key: 'parallax', label: 'Cover Parallax', detail: s.parallax ? 'On' : 'Off', chevron: false,
      action: toggleParallax, adjust: toggleParallax },
    // Theme sets all three below at once; setting one of them afterwards changes that screen only.
    { key: 'theme', label: 'Theme', detail: common ? THEME_LABEL[common] : 'Mixed', chevron: false, header: true,
      action: () => cycleAllThemes(1), adjust: cycleAllThemes },
    ...THEME_KEYS.map(({ key, label }) => ({
      key, label, indent: true, detail: THEME_LABEL[s[key]], chevron: false,
      action: () => cycleTheme(key, 1), adjust: (dir: 1 | -1) => cycleTheme(key, dir),
    })),
  ];
}

const toggleTextScroll = () => updateIpodSettings({ textScroll: ipodSettingsStore.get().textScroll === 'loop' ? 'bounce' : 'loop' });

const toggleParallax = () => updateIpodSettings({ parallax: !ipodSettingsStore.get().parallax });

const CLICKER_ORDER =['vibration', 'both', 'sound', 'off'] as const;
const CLICKER_LABEL = { vibration: 'Vibration', both: 'Vibration & Sound', sound: 'Sound', off: 'Off' } as const;

/** Steps the clicker through Vibration, Vibration & Sound, Sound and Off. */
function cycleClicker(dir: 1 | -1) {
  const index = CLICKER_ORDER.indexOf(ipodSettingsStore.get().clicker);
  const clicker = CLICKER_ORDER[(index + dir + CLICKER_ORDER.length) % CLICKER_ORDER.length];
  updateIpodSettings({ clicker });
  // Let the user hear or feel the new setting straight away.
  if (clicker !== 'off') click();
}

/** Left and right wheel buttons step through the accent colours. */
function cycleAccent(dir: 1 | -1) {
  const index = accentPresets.findIndex((p) => p.color === ipodSettingsStore.get().accentColor);
  const next = index < 0 ? (dir > 0 ? 0 : accentPresets.length - 1) : (index + dir + accentPresets.length) % accentPresets.length;
  updateIpodSettings({ accentColor: accentPresets[next].color });
}

const THEME_ORDER = ['system', 'light', 'dark'] as const;
const THEME_LABEL = { system: 'System', light: 'Light', dark: 'Dark' } as const;
const THEME_KEYS = [
  { key: 'uiTheme', label: 'Menus' },
  { key: 'nowPlayingTheme', label: 'Now Playing' },
  { key: 'coverFlowTheme', label: 'Cover Flow' },
] as const;

/** The next (or previous) of System, Light, Dark. */
const stepTheme = (current: ThemeChoice, dir: 1 | -1) =>
  THEME_ORDER[(THEME_ORDER.indexOf(current) + dir + THEME_ORDER.length) % THEME_ORDER.length];

function cycleTheme(key: (typeof THEME_KEYS)[number]['key'], dir: 1 | -1) {
  updateIpodSettings({ [key]: stepTheme(ipodSettingsStore.get()[key], dir) });
}

/** Steps on from the menus' theme and gives all three the result. */
function cycleAllThemes(dir: 1 | -1) {
  const next = stepTheme(ipodSettingsStore.get().uiTheme, dir);
  updateIpodSettings({ uiTheme: next, nowPlayingTheme: next, coverFlowTheme: next });
}

/** Body, wheel, button and wheel text colours, and the grain's strength. */
const coloursPage: Page = { kind: 'skinGrid', id: 'ipod-colours', title: 'iPod Colours' };
const accentPage: Page = { kind: 'skinGrid', id: 'ipod-accent', title: 'Accent Colour', colorKey: 'accentColor' };
export const pickerPage = (key: ColorKey): Page => ({ kind: 'colorPicker', id: `picker-${key}`, title: 'Custom Colour', colorKey: key });
