import assert from 'node:assert/strict';
import { sleepLabel, sleepOf, stepSleep } from '../src/player/sleep.ts';

assert.equal(sleepOf(0, 0), null);
assert.equal(sleepOf('song', 0), 'song');
assert.deepEqual(sleepOf(15, 1000), { until: 901_000 });
assert.equal(stepSleep(null, 1, 0), 15);
assert.equal(stepSleep(null, -1, 0), 'song');
assert.equal(stepSleep('song', 1, 0), 0);
assert.equal(stepSleep(sleepOf(30, 0), 1, 0), 45);
assert.equal(stepSleep(sleepOf(30, 0), 1, 60_000), 45); // 29 minutes left
assert.equal(stepSleep(sleepOf(15, 0), -1, 0), 0);
assert.equal(sleepLabel(null, 0), 'Off');
assert.equal(sleepLabel(sleepOf(15, 0), 61_000), '14 min');
assert.equal(sleepLabel({ until: 0 }, 5), '1 min');
console.log('sleep: ok');
