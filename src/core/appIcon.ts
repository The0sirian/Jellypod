import { ICON_COLOURS, ICON_DEFAULT, ICON_DESIGNS, ICON_PREVIEWS } from './iconCatalog';

/** An app icon is a design, a light or dark version of it, and a background colour. */
export interface IconChoice {
  design: (typeof ICON_DESIGNS)[number];
  variant: 'Light' | 'Dark';
  colour: string;
}

export const DESIGN_NAMES: Record<IconChoice['design'], string> = { Wheel: 'Click Wheel', Music: 'Music' };

export const iconName = (c: IconChoice) => c.design + c.variant + c.colour;

/** What iOS is asked for: null is the app's own icon. */
export const alternateName = (c: IconChoice) => (iconName(c) === ICON_DEFAULT ? null : iconName(c));

/** The parts of a stored icon name. Names from before there were designs were just a colour ('Blue', 'Dark'). */
export function parseIcon(stored: string | null | undefined): IconChoice {
  const name = stored ?? ICON_DEFAULT;
  if (name === 'Dark') return { design: 'Wheel', variant: 'Dark', colour: 'Black' };
  if (name in ICON_COLOURS) return { design: 'Wheel', variant: 'Light', colour: name };
  const match = /^(Wheel|Music)(Light|Dark)(\w+)$/.exec(name);
  if (!match || !(name in ICON_PREVIEWS)) return parseIcon(ICON_DEFAULT);
  return { design: match[1] as IconChoice['design'], variant: match[2] as IconChoice['variant'], colour: match[3] };
}

export const iconLabel = (stored: string | null | undefined) => {
  const c = parseIcon(stored);
  return `${DESIGN_NAMES[c.design]}, ${c.colour}`;
};
