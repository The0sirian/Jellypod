import assert from 'node:assert';
import { summarise } from '../src/core/yearStats.ts';

const play = (year, name, artist = 'A') => ({ playedAt: new Date(year, 5, 1).getTime(), id: name, name, artist, album: 'X', duration: 120 });
const s = summarise([play(2026, 'one'), play(2026, 'two'), play(2026, 'two'), play(2025, 'old')], 2026);
assert.equal(s.plays, 3);
assert.equal(s.minutes, 6);
assert.deepEqual(s.songs[0], { name: 'two · A', plays: 2 });
assert.deepEqual(s.artists, [{ name: 'A', plays: 3 }]);
assert.equal(summarise([], 2026).plays, 0);
console.log('year: ok');
