import { ipodSkin } from '../ipod';
import type { Skin } from '../types';
import { TapeDeck } from './TapeDeck';

/** Shares the iPod's screens, so also its settings, except the ones that colour the iPod. */
const IPOD_ONLY = ['ipod-colours', 'accent', 'theme', 'uiTheme', 'nowPlayingTheme'];

export const tapeSkin: Skin = {
  id: 'tape', name: 'Tape Deck', Root: TapeDeck,
  hooks: { ...ipodSkin.hooks, settingsRows: () => ipodSkin.hooks.settingsRows().filter((row) => !IPOD_ONLY.includes(row.key)) },
};
