import { requireNativeView } from 'expo';
import type { ViewProps } from 'react-native';
import { nativeGaplessAvailable } from '../../player/nativeGapless';

// Part of modules/jellypod-audio, so only in the standalone build.
const Picker = nativeGaplessAvailable ? requireNativeView<ViewProps>('JellypodAudio') : null;

/** The system's AirPlay and output picker. */
export function AirPlayButton() {
  return Picker ? <Picker style={{ width: 44, height: 44 }} /> : null;
}
