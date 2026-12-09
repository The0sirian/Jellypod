import { click, type MenuItem, type Page } from '../../core/nav';
import { accentPresets, type ColorKey } from './colors';
import { ipodSettingsStore, updateIpodSettings, type ThemeChoice } from './settings';

/** The iPod's own rows of the Settings menu. */
export function ipodSettingsRows(): MenuItem[] {
  const s = ipodSettingsStore.get();
  return [
    { key: 'ipod-theme', label: 'iPod Theme', detail: MODEL_LABEL[s.model], open: () => themePage },
    { key: 'ipod-ui', label: 'UI', open: () => uiPage },
  ];
}

const MODEL_LABEL = { classic: 'iPod Classic', modern: 'iPod Modern' } as const;
const MODELS = ['classic', 'modern'] as const;
const TICK = '✓';

const themePage: Page = {
  kind: 'menu', id: 'ipod-theme', title: 'iPod Theme',
  items: () => MODELS.map((model) => ({
    key: model, label: MODEL_LABEL[model], detail: ipodSettingsStore.get().model === model ? TICK : undefined,
    // Choosing a model puts it on, then shows its own settings.
    open: () => { updateIpodSettings({ model }); return modelPages[model]; },
  })),
};

const coloursRow = (): MenuItem => ({ key: 'ipod-colours', label: 'iPod Colours', open: () => coloursPage });

function titleRow(key: 'classicTitle' | 'modernTitle'): MenuItem {
  const toggle = () => updateIpodSettings({ [key]: ipodSettingsStore.get()[key] === 'left' ? 'center' : 'left' });
  return { key, label: 'Title Alignment', detail: ipodSettingsStore.get()[key] === 'left' ? 'Left' : 'Centred', chevron: false, action: toggle, adjust: toggle };
}

const toggleCorners = () => updateIpodSettings({ modernCorners: ipodSettingsStore.get().modernCorners === 'round' ? 'classic' : 'round' });

const modelPages: Record<(typeof MODELS)[number], Page> = {
  classic: { kind: 'menu', id: 'ipod-classic', title: MODEL_LABEL.classic, items: () => [coloursRow(), titleRow('classicTitle')] },
  modern: {
    kind: 'menu', id: 'ipod-modern', title: MODEL_LABEL.modern,
    items: () => [
      coloursRow(),
      { key: 'corners', label: 'Screen Corners', detail: ipodSettingsStore.get().modernCorners === 'round' ? 'Round' : 'Classic', chevron: false,
        action: toggleCorners, adjust: toggleCorners },
      titleRow('modernTitle'),
    ],
  },
};

const uiThemeLabel = () => (ipodSettingsStore.get().glass ? 'Liquid Glass' : 'iPod Classic');

const uiThemePage: Page = {
  kind: 'menu', id: 'ui-theme', title: 'UI Theme',
  items: () => [false, true].map((glass) => ({
    key: `glass-${glass}`, label: glass ? 'Liquid Glass' : 'iPod Classic', chevron: false,
    detail: ipodSettingsStore.get().glass === glass ? TICK : undefined,
    action: () => updateIpodSettings({ glass }),
  })),
};

/** How the screens look and the wheel behaves, whichever iPod is chosen. */
function uiRows(): MenuItem[] {
  const s = ipodSettingsStore.get();
  // The Modern iPod's Now Playing is drawn on the cover, so it has no theme of its own.
  const themeKeys = THEME_KEYS.filter((k) => s.model === 'classic' || k.key !== 'nowPlayingTheme');
  const themes = themeKeys.map((k) => s[k.key]);
  const common = themes.every((t) => t === themes[0]) ? themes[0] : null;
  return [
    { key: 'ui-theme', label: 'UI Theme', detail: uiThemeLabel(), open: () => uiThemePage },
    { key: 'accent', label: 'Accent Colour', detail: accentPresets.find((p) => p.color === s.accentColor)?.name ?? 'Custom',
      open: () => accentPage, adjust: cycleAccent },
    { key: 'clicker', label: 'Clicker', detail: CLICKER_LABEL[s.clicker], chevron: false,
      action: () => cycleClicker(1), adjust: cycleClicker },
    { key: 'text-scroll', label: 'Text Scrolling', detail: s.textScroll === 'loop' ? 'Repeat' : 'Back and Forth', chevron: false,
      action: toggleTextScroll, adjust: toggleTextScroll },
    // Sets all of those below at once; setting one of them afterwards changes that screen only.
    { key: 'theme', label: 'Dark/Light Mode', detail: common ? THEME_LABEL[common] : 'Mixed', chevron: false, header: true,
      action: () => cycleAllThemes(1), adjust: cycleAllThemes },
    ...themeKeys.map(({ key, label }) => ({
      key, label, indent: true, detail: THEME_LABEL[s[key]], chevron: false,
      action: () => cycleTheme(key, 1), adjust: (dir: 1 | -1) => cycleTheme(key, dir),
    })),
  ];
}

const uiPage: Page = { kind: 'menu', id: 'ipod-ui', title: 'UI', items: uiRows };

/** The settings that mean something to a skin that only borrows the iPod's screens. */
export const sharedSettingsRows = () => uiRows()
  .filter((row) => ['clicker', 'text-scroll', 'coverFlowTheme'].includes(row.key))
  // There is no Dark/Light row above Cover Flow here, so it isn't indented and says what it is.
  .map((row) => (row.key === 'coverFlowTheme' ? { ...row, indent: false, label: 'Cover Flow Theme' } : row));

const toggleTextScroll = () => updateIpodSettings({ textScroll: ipodSettingsStore.get().textScroll === 'loop' ? 'bounce' : 'loop' });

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
