import { setAudioModeAsync } from 'expo-audio';

/**
 * How the app's audio session is set up. Playing music needs an exclusive session (it also gives the lock screen
 * controls and background playback). The clicker sound must not interrupt another app's music while nothing of ours
 * is playing, and should follow the silent switch, so it uses a session that mixes with others instead.
 */
let mode: 'none' | 'exclusive' | 'mix' = 'none';

export function enterExclusiveSession() {
  if (mode === 'exclusive') return;
  mode = 'exclusive';
  void setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true, // only effective in a custom build (UIBackgroundModes=audio)
    interruptionMode: 'doNotMix',
  }).catch(() => {});
}

export function enterMixingSession() {
  if (mode === 'mix') return;
  mode = 'mix';
  void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
}
