import { ipodSkin } from './ipod';
import type { Skin } from './types';

/** Every skin the app has. With a second one, App Settings gets a chooser and activeSkin() reads the choice. */
export const skins: Skin[] = [ipodSkin];
export const activeSkin = (): Skin => skins[0];
