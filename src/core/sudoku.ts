/** Sudoku rules. A grid is 81 numbers, row by row; 0 is empty. No drawing here. */
export type Grid = number[];

export interface Puzzle {
  /** The starting numbers, which stay. */
  given: Grid;
  grid: Grid;
}

const row = (i: number) => Math.floor(i / 9);
const col = (i: number) => i % 9;
const box = (i: number) => Math.floor(row(i) / 3) * 3 + Math.floor(col(i) / 3);

/** Whether the number at `i` appears again in its row, column or box. */
export const clashes = (g: Grid, i: number): boolean =>
  !!g[i] && g.some((v, j) => j !== i && v === g[i] && (row(j) === row(i) || col(j) === col(i) || box(j) === box(i)));

export const solved = (g: Grid) => g.every((v, i) => !!v && !clashes(g, i));

function shuffled<T>(list: T[], random: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** How many ways the grid can be finished, counting no further than 2. */
export function solutions(g: Grid): number {
  let at = -1;
  let choices: number[] = [];
  // The emptiest cell first keeps this fast.
  for (let i = 0; i < 81; i++) {
    if (g[i]) continue;
    const used = new Set(g.filter((_, j) => row(j) === row(i) || col(j) === col(i) || box(j) === box(i)));
    const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => !used.has(n));
    if (at < 0 || free.length < choices.length) { at = i; choices = free; }
    if (free.length < 2) break;
  }
  if (at < 0) return 1;
  let found = 0;
  for (const n of choices) {
    g[at] = n;
    found += solutions(g);
    if (found > 1) break;
  }
  g[at] = 0;
  return found;
}

/** A new puzzle with one solution and about `holes` empty cells. */
export function newPuzzle(random = Math.random, holes = 45): Puzzle {
  // A finished grid from the standard pattern, with rows, columns and digits shuffled within the rules.
  const order = () => shuffled([0, 1, 2], random).flatMap((band) => shuffled([0, 1, 2], random).map((i) => band * 3 + i));
  const rows = order();
  const cols = order();
  const digits = shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9], random);
  const given = rows.flatMap((r) => cols.map((c) => digits[(3 * (r % 3) + Math.floor(r / 3) + c) % 9]));
  let left = holes;
  for (const i of shuffled(Array.from({ length: 81 }, (_, n) => n), random)) {
    if (!left) break;
    const was = given[i];
    given[i] = 0;
    if (solutions([...given]) === 1) left--;
    else given[i] = was;
  }
  return { given, grid: [...given] };
}
