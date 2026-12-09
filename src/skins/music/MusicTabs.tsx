import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';
import { useShownDevice } from '../ipod/NowPlayingView';
import { useShortcuts } from '../../shortcuts/useShortcuts';
import { MiniPlayer } from './MiniPlayer';
import { ACCENT } from './theme';

export function MusicTabs() {
  // The iPhone's song or the chosen speaker's.
  const hasTrack = !!useShownDevice(true).track;
  useShortcuts();
  const dark = useColorScheme() === 'dark';
  return (
    // Headers and tab bar in the phone's light or dark mode, like the screens under them.
    <ThemeProvider value={dark ? DarkTheme : DefaultTheme}>
      <StatusBar style="auto" />
      <NativeTabs tintColor={ACCENT}>
        {hasTrack ? (
          <NativeTabs.BottomAccessory>
            <MiniPlayer />
          </NativeTabs.BottomAccessory>
        ) : null}
        <NativeTabs.Trigger name="(home)">
          <NativeTabs.Trigger.Label>Music</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="music.note" md="music_note" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(find)" role="search">
          <NativeTabs.Trigger.Label>Search</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
        </NativeTabs.Trigger>
      </NativeTabs>
    </ThemeProvider>
  );
}
