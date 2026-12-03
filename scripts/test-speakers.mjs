import assert from 'node:assert/strict';
import { sortSpeakers } from '../src/core/speakerOrder.ts';

const speaker = (id, playback_state = 'idle') => ({ player_id: id, name: id, playback_state });
const sorted = sortSpeakers([speaker('d'), speaker('c'), speaker('b'), speaker('a'), speaker('z', 'playing')], ['c', 'b']);
assert.deepEqual(sorted.map((s) => s.player_id), ['z', 'c', 'b', 'a', 'd']);
console.log('speakers ok');

const { readSpeaker, speakerPosition } = await import('../src/core/speakerState.ts');
const state = readSpeaker(
  { playback_state: 'playing', volume_level: 40, current_media: { title: 'Song', artist: 'A', duration: 100, image_url: '/relative' } },
  { state: 'playing', shuffle_enabled: true, repeat_mode: 'all', elapsed_time: 10, elapsed_time_last_updated: 995 },
  1_000_000,
);
assert.equal(state.title, 'Song');
assert.equal(state.volume, 0.4);
assert.equal(state.image, null);
assert.deepEqual([state.shuffle, state.repeat], [true, 'all']);
assert.equal(speakerPosition(state, 1_000_000), 15);
assert.equal(speakerPosition(state, 1_002_000), 17);
assert.equal(speakerPosition(state, 2_000_000), 100);
const idle = readSpeaker({ playback_state: 'idle' }, null, 0);
assert.equal(idle.title, null);
assert.equal(speakerPosition(idle, 5000), 0);
console.log('speaker state ok');
