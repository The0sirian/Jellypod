import assert from 'node:assert/strict';
import { sortSpeakers } from '../src/core/speakerOrder.ts';

const speaker = (id, playback_state = 'idle') => ({ player_id: id, name: id, playback_state });
const sorted = sortSpeakers([speaker('d'), speaker('c'), speaker('b'), speaker('a'), speaker('z', 'playing')], ['c', 'b']);
assert.deepEqual(sorted.map((s) => s.player_id), ['z', 'c', 'b', 'a', 'd']);
console.log('speakers ok');
