import { router } from 'expo-router';
import type { Skin } from '../types';
import { MusicRoot } from './MusicRoot';

export const musicSkin: Skin = {
  id: 'music', name: 'Music', Root: MusicRoot,
  hooks: {
    settingsRows: () => [], features: {}, feedback: { tick: () => {}, click: () => {} },
    showNowPlaying: () => router.navigate('/now-playing'),
  },
};
