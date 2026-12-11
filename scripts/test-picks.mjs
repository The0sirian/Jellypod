import assert from 'node:assert/strict';
import { lastUsedFirst, quickActions, slotsFromPicks } from '../src/core/picks.ts';

const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
const ids = (l) => l.map((p) => p.id).join('');
assert.equal(ids(lastUsedFirst(list, 'c')), 'cab');
assert.equal(ids(lastUsedFirst(list, 'a')), 'abc');
assert.equal(ids(lastUsedFirst(list, 'gone')), 'abc');
assert.equal(ids(lastUsedFirst(list, undefined)), 'abc');
assert.equal(ids(list), 'abc'); // not changed in place

assert.deepEqual(quickActions([null, null]), []);
const chosen = quickActions([{ kind: 'random-album' }, null, { kind: 'playlist', id: 'p 1', name: 'Mix' }]);
assert.deepEqual(chosen.map((a) => a.link), ['jellypod://play?random=album', 'jellypod://play?playlistId=p%201']);
assert.equal(chosen[1].title, 'Mix');
assert.equal(quickActions([{ kind: 'album', id: 'x', name: 'A', shuffle: true }])[0].link, 'jellypod://play?albumId=x&shuffle=1');
assert.equal(quickActions(Array(6).fill({ kind: 'favorites' })).length, 4);
assert.deepEqual(quickActions(slotsFromPicks([{ kind: 'album', id: 'x', name: 'A' }])).map((a) => a.title), ['Random Album', 'A']);
console.log('picks: ok');
