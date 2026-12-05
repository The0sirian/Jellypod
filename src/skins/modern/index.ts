import { tapeSkin } from '../tape';
import type { Skin } from '../types';
import { ModernPod } from './ModernPod';

/** The iPod's screens with its own colours, so the same settings as the Tape Deck. */
export const modernSkin: Skin = { id: 'modern', name: 'Modern', Root: ModernPod, hooks: tapeSkin.hooks };
