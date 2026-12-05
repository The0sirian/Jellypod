import { darkPalette, type Palette } from '../ipod/theme';

const ORANGE = '#ff9a1f';

/** The deck's display: black, white machine lettering, orange for what is picked. */
export const tapePalette: Palette = {
  ...darkPalette,
  bg: '#000000', text: '#ffffff', strong: '#ffffff', muted: '#8d8d8d', faint: '#777777', subtitle: '#8d8d8d',
  titleColors: ['#000000', '#000000'], titleLocations: [0, 1], titleBorder: '#444444', titleText: ORANGE,
  highlight: ['#1c1204', '#1c1204'], highlightText: ORANGE, accent: ORANGE, iconOn: ORANGE, scrollThumb: ORANGE,
  separator: '#333333', actionBg: '#000000', actionLine: '#444444', panelBorder: ORANGE, spinner: ORANGE,
  fill: [ORANGE, ORANGE, ORANGE],
  font: { fontFamily: 'Menlo', textTransform: 'uppercase', fontSize: 13, letterSpacing: 0 },
  marker: '> ',
};
