import { click, type MenuItem, type Page } from '../../core/nav';
import { presets } from './colors';
import { ipodSettingsStore, updateIpodSettings } from './settings';

/** The iPod's own rows of the Settings menu. */
export function ipodSettingsRows(): MenuItem[] {
  const s = ipodSettingsStore.get();
  return [
    // iPod colour, menu theme, Now Playing theme and Cover Flow theme.
    { key: 'theme', label: 'Theme', open: () => themeMenu },
    { key: 'clicker', label: 'Clicker', detail: CLICKER_LABEL[s.clicker], chevron: false,
      action: () => cycleClicker(1), adjust: cycleClicker },
  ];
}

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

/** Left and right wheel buttons step through the iPod colours. */
function cycleColour(dir: 1 | -1) {
  const index = presets.findIndex((p) => p.color === ipodSettingsStore.get().bodyColor);
  const next = index < 0 ? (dir > 0 ? 0 : presets.length - 1) : (index + dir + presets.length) % presets.length;
  updateIpodSettings({ bodyColor: presets[next].color });
}

/** Theme: the iPod's colour, the screen's theme (System follows the phone) and Cover Flow's own theme, independent of the screen. */
const themeMenu: Page = {
  kind: 'menu', id: 'theme', title: 'Theme',
  items: () => {
    const s = ipodSettingsStore.get();
    return [
      { key: 'ipod-colour', label: 'iPod Colour', detail: presetName(s.bodyColor), open: () => colourMenu, adjust: cycleColour },
      { key: 'ui-theme', label: 'Menus', detail: THEME_LABEL[s.uiTheme], chevron: false, action: () => cycleTheme('uiTheme', 1), adjust: (dir: 1 | -1) => cycleTheme('uiTheme', dir) },
      { key: 'now-playing-theme', label: 'Now Playing', detail: THEME_LABEL[s.nowPlayingTheme], chevron: false, action: () => cycleTheme('nowPlayingTheme', 1), adjust: (dir: 1 | -1) => cycleTheme('nowPlayingTheme', dir) },
      { key: 'coverflow-theme', label: 'Cover Flow', detail: THEME_LABEL[s.coverFlowTheme], chevron: false, action: () => cycleTheme('coverFlowTheme', 1), adjust: (dir: 1 | -1) => cycleTheme('coverFlowTheme', dir) },
    ];
  },
};

const THEME_ORDER = ['system', 'light', 'dark'] as const;
const THEME_LABEL = { system: 'System', light: 'Light', dark: 'Dark' } as const;

/** Steps a theme setting to the next (or previous) of System, Light, Dark. */
function cycleTheme(key: 'uiTheme' | 'nowPlayingTheme' | 'coverFlowTheme', dir: 1 | -1) {
  const index = THEME_ORDER.indexOf(ipodSettingsStore.get()[key]);
  updateIpodSettings({ [key]: THEME_ORDER[(index + dir + THEME_ORDER.length) % THEME_ORDER.length] });
}

const presetName = (color: string) => presets.find((p) => p.color === color)?.name ?? 'Custom';

/** Body colour: presets (✓ on the current one) and a custom colour picker. */
const colourMenu: Page = {
  kind: 'menu', id: 'colour', title: 'Colour',
  items: () => {
    const current = ipodSettingsStore.get().bodyColor;
    const isPreset = presets.some((p) => p.color === current);
    return [
      ...presets.map((p) => ({
        key: p.name, label: p.name, chevron: false,
        detail: p.color === current ? '✓' : undefined,
        action: () => updateIpodSettings({ bodyColor: p.color }),
      })),
      { key: 'custom', label: 'Custom…', detail: isPreset ? undefined : '✓', open: () => colourPickerPage },
    ];
  },
};

const colourPickerPage: Page = { kind: 'colorPicker', id: 'colour-picker', title: 'Custom Colour' };

