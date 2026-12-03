import { useColorScheme } from 'react-native';

export const ACCENT = '#FA233B';

/** The Music skin follows the phone's light or dark mode. */
export function useMusicColors() {
  const dark = useColorScheme() === 'dark';
  return dark
    ? { bg: '#000000', text: '#ffffff', muted: '#8e8e93', line: '#2c2c2e', fill: '#1c1c1e' }
    : { bg: '#ffffff', text: '#000000', muted: '#6c6c70', line: '#d1d1d6', fill: '#f2f2f7' };
}
