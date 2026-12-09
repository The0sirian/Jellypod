import { ipodSkin } from '../ipod';
import { sharedSettingsRows } from '../ipod/pages';
import type { Skin } from '../types';
import { TapeDeck } from './TapeDeck';

/** Shares the iPod's screens, so also its settings, except the ones that colour the iPod. */
export const tapeSkin: Skin = {
  id: 'tape', name: 'Tape Deck', Root: TapeDeck,
  hooks: { ...ipodSkin.hooks, settingsRows: sharedSettingsRows },
};
