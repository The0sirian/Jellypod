/** The Snake game's rules on a grid. No drawing here. */
export const GRID = { w: 20, h: 15 };

export interface Cell { x: number; y: number }
export interface Snake {
  /** Head first. */
  body: Cell[];
  /** 0 up, 1 right, 2 down, 3 left. */
  heading: number;
  /** The heading of the next step, so two quick turns can't double back into the neck. */
  turned: number;
  food: Cell;
  score: number;
  over: boolean;
}

const STEP = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];
const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;

function freeCell(body: Cell[], random: () => number): Cell {
  const free: Cell[] = [];
  for (let y = 0; y < GRID.h; y++) {
    for (let x = 0; x < GRID.w; x++) if (!body.some((c) => c.x === x && c.y === y)) free.push({ x, y });
  }
  return free[Math.floor(random() * free.length)] ?? { x: -1, y: -1 };
}

export function newSnake(random = Math.random): Snake {
  const body = [{ x: 5, y: 7 }, { x: 4, y: 7 }, { x: 3, y: 7 }];
  return { body, heading: 1, turned: 1, food: freeCell(body, random), score: 0, over: false };
}

/** Turns right (1) or left (-1) of the way the snake is moving. */
export const turn = (s: Snake, dir: 1 | -1): Snake => ({ ...s, turned: (s.heading + dir + 4) % 4 });

/** Points the snake up (0), right (1), down (2) or left (3); straight back into itself is ignored. */
export const face = (s: Snake, heading: number): Snake => (heading === (s.heading + 2) % 4 ? s : { ...s, turned: heading });

export function advance(s: Snake, random = Math.random): Snake {
  if (s.over) return s;
  const head = { x: s.body[0].x + STEP[s.turned].x, y: s.body[0].y + STEP[s.turned].y };
  const eats = same(head, s.food);
  // The tail moves out of the way unless the snake is growing.
  const kept = eats ? s.body : s.body.slice(0, -1);
  if (head.x < 0 || head.y < 0 || head.x >= GRID.w || head.y >= GRID.h || kept.some((c) => same(c, head))) return { ...s, over: true };
  const body = [head, ...kept];
  return { ...s, body, heading: s.turned, food: eats ? freeCell(body, random) : s.food, score: s.score + (eats ? 10 : 0) };
}
