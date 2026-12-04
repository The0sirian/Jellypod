/** Klondike solitaire, one card drawn at a time. No drawing here. */

/** 0 to 51: the suit is card / 13 (spades, hearts, clubs, diamonds), the rank card % 13 (0 is the ace). */
export type Card = number;
export const rank = (c: Card) => c % 13;
export const suit = (c: Card) => Math.floor(c / 13);
const red = (c: Card) => suit(c) % 2 === 1;

export interface Column { cards: Card[]; hidden: number }
export interface Table {
  stock: Card[];
  waste: Card[];
  /** One pile per suit. */
  homes: Card[][];
  columns: Column[];
}

/** Where the cursor can be, left to right and then the columns. */
export type Spot = { kind: 'stock' } | { kind: 'waste' } | { kind: 'home'; i: number } | { kind: 'column'; i: number };
export const SPOTS: Spot[] = [
  { kind: 'stock' }, { kind: 'waste' },
  ...Array.from({ length: 4 }, (_, i): Spot => ({ kind: 'home', i })),
  ...Array.from({ length: 7 }, (_, i): Spot => ({ kind: 'column', i })),
];

export function deal(random = Math.random): Table {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const columns = Array.from({ length: 7 }, (_, i) => ({ cards: deck.splice(0, i + 1), hidden: i }));
  return { stock: deck, waste: [], homes: [[], [], [], []], columns };
}

export const won = (t: Table) => t.homes.every((h) => h.length === 13);

/** Turns the next card over; an empty stock takes the waste back. */
export function draw(t: Table): Table {
  if (!t.stock.length) return { ...t, stock: [...t.waste].reverse(), waste: [] };
  return { ...t, stock: t.stock.slice(0, -1), waste: [...t.waste, t.stock[t.stock.length - 1]] };
}

const fitsColumn = (c: Card, col: Column) => {
  const top = col.cards[col.cards.length - 1];
  return top === undefined ? rank(c) === 12 : rank(c) === rank(top) - 1 && red(c) !== red(top);
};
/** Home piles take their own suit, ace first. */
const fitsHome = (c: Card, home: Card[], i: number) => suit(c) === i && rank(c) === home.length;

function take(t: Table, from: Spot, count: number): Table {
  if (from.kind === 'waste') return { ...t, waste: t.waste.slice(0, -count) };
  if (from.kind === 'home') return { ...t, homes: t.homes.map((h, i) => (i === from.i ? h.slice(0, -count) : h)) };
  if (from.kind !== 'column') return t;
  return {
    ...t,
    columns: t.columns.map((col, i) => {
      if (i !== from.i) return col;
      const cards = col.cards.slice(0, -count);
      // A card that is uncovered turns face up.
      return { cards, hidden: Math.min(col.hidden, Math.max(0, cards.length - 1)) };
    }),
  };
}

/** The face-up cards that could be picked up at a spot, deepest first. */
function holding(t: Table, from: Spot): Card[] {
  if (from.kind === 'waste') return t.waste.slice(-1);
  if (from.kind === 'home') return t.homes[from.i].slice(-1);
  if (from.kind === 'column') return t.columns[from.i].cards.slice(t.columns[from.i].hidden);
  return [];
}

/** Moves what fits from one spot to another (as many face-up cards as the target takes), or null when nothing does. */
export function move(t: Table, from: Spot, to: Spot): Table | null {
  const cards = holding(t, from);
  if (!cards.length) return null;
  if (to.kind === 'home') {
    const c = cards[cards.length - 1];
    if (from.kind === 'home' || !fitsHome(c, t.homes[to.i], to.i)) return null;
    const next = take(t, from, 1);
    return { ...next, homes: next.homes.map((h, i) => (i === to.i ? [...h, c] : h)) };
  }
  if (to.kind !== 'column' || (from.kind === 'column' && from.i === to.i)) return null;
  const at = cards.findIndex((c) => fitsColumn(c, t.columns[to.i]));
  if (at < 0) return null;
  const run = cards.slice(at);
  const next = take(t, from, run.length);
  return { ...next, columns: next.columns.map((col, i) => (i === to.i ? { ...col, cards: [...col.cards, ...run] } : col)) };
}

/** Sends the top card of a spot to its home pile, or null when it doesn't fit. */
export function sendHome(t: Table, from: Spot): Table | null {
  const cards = holding(t, from);
  return cards.length ? move(t, from, { kind: 'home', i: suit(cards[cards.length - 1]) }) : null;
}
