import assert from 'node:assert/strict';
import { parseHz, parseSlowed, tuningOf } from '../src/core/tuning.ts';

assert.deepEqual(tuningOf(440, 'pitch'), { rate: 1, cents: 0 });
assert.deepEqual(tuningOf(440, 'slowed'), { rate: 1, cents: 0 });
assert.equal(Math.round(tuningOf(432, 'pitch').cents), -32);
assert.equal(tuningOf(432, 'slowed').rate, 432 / 440);
assert.equal(parseHz(' 432,5 '), 432.5);
for (const bad of ['', 'abc', '20', '5000']) assert.equal(parseHz(bad), null);
assert.deepEqual(tuningOf(440, 'pitch', 0), { rate: 1, cents: 0 });
assert.deepEqual(tuningOf(440, 'pitch', 15), { rate: 0.85, cents: 0 });
assert.equal(tuningOf(432, 'pitch', 15).rate, 0.85);
assert.equal(Math.round(tuningOf(432, 'pitch', 15).cents), -32);
assert.equal(tuningOf(432, 'slowed', 15).rate, (432 / 440) * 0.85);
assert.equal(parseSlowed(' 12,5% '), 12.5);
assert.equal(parseSlowed('0'), 0);
for (const bad of ['', 'abc', '-5', '90']) assert.equal(parseSlowed(bad), null);
console.log('tuning: ok');
