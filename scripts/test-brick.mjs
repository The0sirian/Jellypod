import assert from 'node:assert';
import { FIELD, PADDLE, launch, movePaddle, newGame, step } from '../src/core/brick.ts';

const g = newGame();
assert.equal(step(g, 0.02), g, 'a held ball stays put');
assert.equal(movePaddle(g, 999).paddle, FIELD.w - PADDLE.w / 2, 'paddle stops at the wall');
assert.equal(movePaddle(g, 10).ball.x, 60, 'held ball follows the paddle');
assert.ok(launch(g).ball.dy < 0);

const at = (ball, extra = {}) => ({ ...g, held: false, ball, ...extra });
assert.ok(step(at({ x: 1.3, y: 50, dx: -40, dy: 10 }), 0.02).ball.dx > 0, 'side wall');
const brick = step(at({ x: 5, y: 29, dx: 0, dy: -40 }), 0.02);
assert.equal(brick.bricks.length, g.bricks.length - 1);
assert.ok(brick.ball.dy > 0);
assert.equal(brick.score, 10);
assert.ok(step(at({ x: 50, y: PADDLE.y - 1.5, dx: 0, dy: 40 }), 0.02).ball.dy < 0, 'paddle');
const lost = step(at({ x: 5, y: FIELD.h, dx: 0, dy: 40 }), 0.02);
assert.equal(lost.lives, 2);
assert.ok(lost.held);
const cleared = step(at({ x: 5, y: 15, dx: 0, dy: -40 }, { bricks: [{ x: 0, y: 10 }] }), 0.02);
assert.equal(cleared.bricks.length, g.bricks.length, 'a new wall');
console.log('brick: ok');
