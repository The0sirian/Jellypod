import { settingsStore } from '../core/settings';
import { setSkinHooks } from '../core/skinHooks';
import { ipodSkin } from './ipod';
import { modernSkin } from './modern';
import { musicSkin } from './music';
import { tapeSkin } from './tape';
import type { Skin } from './types';

/** Every skin the app has; the first is the default. */
export const skins: Skin[] = [ipodSkin, musicSkin, tapeSkin, modernSkin];
const byId = (id: string) => skins.find((s) => s.id === id) ?? skins[0];
export const activeSkin = (): Skin => byId(settingsStore.get().skin);
export const useActiveSkin = (): Skin => byId(settingsStore.use((s) => s.skin));

// Core is given the hooks of whichever skin is chosen.
setSkinHooks(activeSkin().hooks);
settingsStore.subscribe(() => setSkinHooks(activeSkin().hooks));
