import assert from 'node:assert/strict';
import { queueEdit } from '../src/sync/editQueue.ts';

const run = (...edits) => edits.reduce(queueEdit, []);

// The last favourite change wins; ignore is its own thing.
assert.deepEqual(
  run({ kind: 'favorite', id: 'a', on: true }, { kind: 'ignore', id: 'a', on: true }, { kind: 'favorite', id: 'a', on: false }),
  [{ kind: 'ignore', id: 'a', on: true }, { kind: 'favorite', id: 'a', on: false }],
);
// Added and taken out again offline: nothing to send.
assert.deepEqual(run({ kind: 'add', playlistId: 'p', trackId: 't' }, { kind: 'remove', playlistId: 'p', trackId: 't' }), []);
// Changes to a playlist made offline end up in its creation.
assert.deepEqual(
  run(
    { kind: 'create', playlistId: 'local-1', name: 'x', trackIds: ['t'] },
    { kind: 'add', playlistId: 'local-1', trackId: 'u' },
    { kind: 'remove', playlistId: 'local-1', trackId: 't' },
  ),
  [{ kind: 'create', playlistId: 'local-1', name: 'x', trackIds: ['u'] }],
);
console.log('edit queue ok');
