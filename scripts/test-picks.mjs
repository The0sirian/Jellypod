import assert from 'node:assert/strict';
import { lastUsedFirst, quickActions } from '../src/core/picks.ts';

const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
const ids = (l) => l.map((p) => p.id).join('');
assert.equal(ids(lastUsedFirst(list, 'c')), 'cab');
assert.equal(ids(lastUsedFirst(list, 'a')), 'abc');
assert.equal(ids(lastUsedFirst(list, 'gone')), 'abc');
assert.equal(ids(lastUsedFirst(list, undefined)), 'abc');
assert.equal(ids(list), 'abc'); // not changed in place

assert.deepEqual(quickActions([null, null]).map((a) => a.link), ['jellypod://play?random=album']);
const chosen = quickActions([null, { kind: 'playlist', id: 'p 1', name: 'Mix' }]);
assert.deepEqual(chosen[1], { title: 'Mix', icon: 'music.note.list', link: 'jellypod://play?playlistId=p%201' });
assert.equal(quickActions([{ kind: 'album', id: 'x', name: 'A' }])[1].link, 'jellypod://play?albumId=x');
console.log('picks: ok');
