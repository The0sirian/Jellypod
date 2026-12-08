import type { MenuItem } from '../../core/nav';
import { ipodSkin } from '../ipod';
import { ipodSettingsStore, updateIpodSettings } from '../ipod/settings';
import type { Skin } from '../types';
import { ModernPod } from './ModernPod';

const toggleCorners = () => updateIpodSettings({ modernCorners: ipodSettingsStore.get().modernCorners === 'round' ? 'classic' : 'round' });
const toggleTitle = () => updateIpodSettings({ modernTitle: ipodSettingsStore.get().modernTitle === 'left' ? 'center' : 'left' });

const toggleGlass = () => updateIpodSettings({ modernGlass: !ipodSettingsStore.get().modernGlass });

/** Everything the iPod can set, with Modern's screen options after its colours. */
function modernSettingsRows(): MenuItem[] {
  const s = ipodSettingsStore.get();
  const [colours, ...rest] = ipodSkin.hooks.settingsRows();
  return [
    colours,
    { key: 'modern-glass', label: 'Liquid Glass', detail: s.modernGlass ? 'On' : 'Off', chevron: false,
      action: toggleGlass, adjust: toggleGlass },
    { key: 'modern-corners', label: 'Screen Corners', detail: s.modernCorners === 'round' ? 'Round' : 'Classic', chevron: false,
      action: toggleCorners, adjust: toggleCorners },
    { key: 'modern-title', label: 'Title', detail: s.modernTitle === 'left' ? 'Left' : 'Centred', chevron: false,
      action: toggleTitle, adjust: toggleTitle },
    // Now Playing is drawn over the cover here, so it has no theme of its own.
    ...rest.filter((row) => row.key !== 'nowPlayingTheme'),
  ];
}

export const modernSkin: Skin = { id: 'modern', name: 'Modern', Root: ModernPod, hooks: { ...ipodSkin.hooks, settingsRows: modernSettingsRows } };
