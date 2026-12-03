import type { ComponentType } from 'react';

/** A skin owns the whole experience: browsing, Now Playing, controls and its own settings (see core/skinHooks.ts). */
export interface Skin {
  id: string;
  name: string;
  Root: ComponentType;
}
