import assert from 'node:assert/strict';
import { nextPlayable } from '../src/core/playable.ts';

const has = (...ok) => (i) => ok.includes(i);
assert.equal(nextPlayable(0, 1, 3, false, () => true), 1);
assert.equal(nextPlayable(0, 1, 4, false, has(3)), 3); // skips what can't play
assert.equal(nextPlayable(2, 1, 3, false, () => true), undefined);
assert.equal(nextPlayable(2, 1, 3, true, () => true), 0);
assert.equal(nextPlayable(0, -1, 3, true, has(1)), 1);
assert.equal(nextPlayable(1, 1, 3, true, has(1)), 1); // only itself
assert.equal(nextPlayable(0, 1, 3, true, () => false), undefined);
assert.equal(nextPlayable(0, 1, 0, true, () => true), undefined);
console.log('playable: ok');
