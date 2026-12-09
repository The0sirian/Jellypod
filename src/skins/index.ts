import { settingsStore, updateSettings } from '../core/settings';
import { setSkinHooks } from '../core/skinHooks';
import { ipodSkin } from './ipod';
import { loadIpodSettings, updateIpodSettings } from './ipod/settings';
import { musicSkin } from './music';
import { tapeSkin } from './tape';
import type { Skin } from './types';

/** Every skin the app has; the first is the default. */
export const skins: Skin[] = [ipodSkin, musicSkin, tapeSkin];
const byId = (id: string) => skins.find((s) => s.id === id) ?? skins[0];
export const activeSkin = (): Skin => byId(settingsStore.get().skin);
export const useActiveSkin = (): Skin => byId(settingsStore.use((s) => s.skin));

// Core is given the hooks of whichever skin is chosen.
setSkinHooks(activeSkin().hooks);
settingsStore.subscribe(() => setSkinHooks(activeSkin().hooks));

// Modern used to be a skin of its own: whoever had it keeps that look, now as a setting of the iPod.
function carryOverModern() {
  if (settingsStore.get().skin !== 'modern') return;
  void loadIpodSettings().then(() => {
    updateIpodSettings({ model: 'modern', glass: true });
    updateSettings({ skin: 'ipod' });
  });
}
carryOverModern();
settingsStore.subscribe(carryOverModern);
