/** The Brick game's rules, in a 100 x 75 field. No drawing here. */
export const FIELD = { w: 100, h: 75 };
export const PADDLE = { w: 18, h: 2, y: 70 };
export const BALL = 1.2;
export const BRICK = { w: 10, h: 3.5, top: 10, columns: 10, rows: 5 };
const SPEED = 45;

export interface Brick { x: number; y: number }
export interface Game {
  /** The paddle's centre. */
  paddle: number;
  ball: { x: number; y: number; dx: number; dy: number };
  /** Waiting on the paddle for the centre button. */
  held: boolean;
  bricks: Brick[];
  lives: number;
  score: number;
}

const wall = (): Brick[] => Array.from({ length: BRICK.columns * BRICK.rows }, (_, i) => ({
  x: (i % BRICK.columns) * BRICK.w, y: BRICK.top + Math.floor(i / BRICK.columns) * BRICK.h,
}));

const resting = (paddle: number) => ({ x: paddle, y: PADDLE.y - BALL, dx: 0, dy: 0 });

export const newGame = (): Game => ({ paddle: 50, ball: resting(50), held: true, bricks: wall(), lives: 3, score: 0 });

export const over = (g: Game) => g.lives <= 0;

export function movePaddle(g: Game, delta: number): Game {
  const paddle = Math.max(PADDLE.w / 2, Math.min(FIELD.w - PADDLE.w / 2, g.paddle + delta));
  return { ...g, paddle, ball: g.held ? resting(paddle) : g.ball };
}

export const launch = (g: Game): Game =>
  g.held && !over(g) ? { ...g, held: false, ball: { ...g.ball, dx: SPEED * 0.5, dy: -SPEED * 0.87 } } : g;

/** Moves the game on by dt seconds (kept small by the caller, so the ball can't jump through a brick). */
export function step(g: Game, dt: number): Game {
  if (g.held || over(g)) return g;
  let { x, y, dx, dy } = g.ball;
  x += dx * dt;
  y += dy * dt;
  if (x < BALL) { x = BALL; dx = Math.abs(dx); }
  if (x > FIELD.w - BALL) { x = FIELD.w - BALL; dx = -Math.abs(dx); }
  if (y < BALL) { y = BALL; dy = Math.abs(dy); }

  let { bricks, score } = g;
  const hit = bricks.findIndex((b) => x + BALL > b.x && x - BALL < b.x + BRICK.w && y + BALL > b.y && y - BALL < b.y + BRICK.h);
  if (hit >= 0) {
    const b = bricks[hit];
    // From the side or from above and below: whichever edge the ball has only just crossed.
    if (g.ball.x < b.x || g.ball.x > b.x + BRICK.w) dx = -dx;
    else dy = -dy;
    bricks = bricks.filter((_, i) => i !== hit);
    score += 10;
    if (!bricks.length) return { ...g, bricks: wall(), score, held: true, ball: resting(g.paddle) };
  }

  const onPaddle = dy > 0 && y + BALL >= PADDLE.y && g.ball.y + BALL <= PADDLE.y + PADDLE.h && Math.abs(x - g.paddle) <= PADDLE.w / 2 + BALL;
  if (onPaddle) {
    // Where it lands on the paddle sets the angle: the edges send it off flatter.
    const off = Math.max(-1, Math.min(1, (x - g.paddle) / (PADDLE.w / 2)));
    dx = SPEED * off * 0.8;
    dy = -Math.sqrt(SPEED * SPEED - dx * dx);
    y = PADDLE.y - BALL;
  }
  if (y > FIELD.h) return { ...g, bricks, score, lives: g.lives - 1, held: true, ball: resting(g.paddle) };
  return { ...g, bricks, score, ball: { x, y, dx, dy } };
}
