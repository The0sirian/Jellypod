import { push } from '../../core/nav';
import { nowPlayingPage } from '../../core/pages';
import type { Skin } from '../types';
import { click, tick } from './feedback';
import { IPod } from './IPod';
import { ipodSettingsRows } from './pages';

export const ipodSkin: Skin = {
  id: 'ipod', name: 'iPod Classic', Root: IPod,
  hooks: {
    settingsRows: ipodSettingsRows, features: { coverFlow: true }, feedback: { tick, click },
    showNowPlaying: () => push(nowPlayingPage),
  },
};
