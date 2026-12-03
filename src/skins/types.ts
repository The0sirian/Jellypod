import type { ComponentType } from 'react';
import type { SkinHooks } from '../core/skinHooks';

/** A skin owns the whole experience: browsing, Now Playing, controls and its own settings (see core/skinHooks.ts). */
export interface Skin {
  id: string;
  name: string;
  /** What core needs from the skin while it is the active one. */
  hooks: SkinHooks;
  Root: ComponentType;
}
