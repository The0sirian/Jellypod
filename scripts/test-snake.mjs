import assert from 'node:assert';
import { GRID, advance, newSnake, turn } from '../src/core/snake.ts';

const s = newSnake(() => 0);
assert.deepEqual(advance(s).body[0], { x: 6, y: 7 });
const fed = advance({ ...s, food: { x: 6, y: 7 } }, () => 0);
assert.equal(fed.score, 10);
assert.equal(fed.body.length, 4);
assert.ok(advance({ ...s, body: [{ x: GRID.w - 1, y: 0 }] }).over, 'wall');
assert.equal(turn(turn(s, 1), 1).turned, 2, 'two quick turns do not double back');
console.log('snake: ok');
