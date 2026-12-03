import assert from 'node:assert/strict';
import { albumsWithSongs, artistsOf, matches, recentlyAdded } from '../src/core/offlineFilter.ts';

assert.deepEqual(albumsWithSongs([{ id: 'a' }, { id: 'b' }], [{ albumId: 'b' }]).map((a) => a.id), ['b']);
assert.deepEqual(recentlyAdded([{ id: 'x', added: 1 }, { id: 'y', added: 2 }], 1).map((a) => a.id), ['y']);
assert.equal(matches('Beyonc\u00e9', 'beyonce'), true);
assert.deepEqual(artistsOf([{ artist: 'Q' }, { artist: 'Q' }], new Set(['Q'])).map((a) => [a.name, a.favorite]), [['Q', true]]);
console.log('ok');
