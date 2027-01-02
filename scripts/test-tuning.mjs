import assert from 'node:assert/strict';
import { parseHz, tuningOf } from '../src/core/tuning.ts';

assert.deepEqual(tuningOf(440, 'pitch'), { rate: 1, cents: 0 });
assert.deepEqual(tuningOf(440, 'slowed'), { rate: 1, cents: 0 });
assert.equal(Math.round(tuningOf(432, 'pitch').cents), -32);
assert.equal(tuningOf(432, 'slowed').rate, 432 / 440);
assert.equal(parseHz(' 432,5 '), 432.5);
for (const bad of ['', 'abc', '20', '5000']) assert.equal(parseHz(bad), null);
console.log('tuning: ok');
