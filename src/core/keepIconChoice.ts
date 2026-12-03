import { appIconNames, setAppIcon } from '../player/nativeGapless';
import { alternateName, parseIcon } from './appIcon';
import { settingsStore, updateSettings } from './settings';

/** An icon chosen before there were designs has a new name now: switch to it, once. */
export function keepIconChoice() {
  const stored = settingsStore.get().appIcon;
  if (!stored || !appIconNames().length) return;
  const name = alternateName(parseIcon(stored));
  if (name === stored) return;
  setAppIcon(name).then(() => updateSettings({ appIcon: name }))
    .catch((e) => console.warn('[icon]', e instanceof Error ? e.message : e));
}
