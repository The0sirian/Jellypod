import { setSkinHooks } from '../../core/skinHooks';
import type { Skin } from '../types';
import { click, tick } from './feedback';
import { IPod } from './IPod';
import { ipodSettingsRows } from './pages';

setSkinHooks({ settingsRows: ipodSettingsRows, features: { coverFlow: true }, feedback: { tick, click } });

export const ipodSkin: Skin = { id: 'ipod', name: 'iPod Classic', Root: IPod };
