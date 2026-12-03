/**
 * The iPod settings of an install from before skins existed: they sat in the app's own settings. Pure, so that
 * scripts/test-skin-migration.mjs can run it.
 */
export function migrate(legacy: Record<string, unknown> | null): Record<string, string> {
  if (!legacy) return {};
  const out: Record<string, string> = {};
  const take = (key: string) => { const v = legacy[key]; if (typeof v === 'string') out[key] = v; };
  take('bodyColor');
  take('clicker');
  take('uiTheme');
  take('coverFlowTheme');
  // Now Playing used to follow the menus' theme.
  if (out.uiTheme) out.nowPlayingTheme = out.uiTheme;
  // Even older installs: theme was 'black' or 'silver', and the clicker was on or off.
  if (!out.bodyColor && (legacy.theme === 'black' || legacy.theme === 'silver')) out.bodyColor = legacy.theme === 'silver' ? '#dedee2' : '#36363a';
  if (!out.clicker && legacy.haptics !== undefined) out.clicker = legacy.haptics ? 'vibration' : 'off';
  return out;
}
