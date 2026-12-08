import assert from 'node:assert/strict';
import { searchAlbums } from '../src/core/searchAlbums.ts';

const albums = [
  { id: '1', name: 'Blue Moon', artist: 'Ann' },
  { id: '2', name: 'Rivers', artist: 'The Blues' },
  { id: '3', name: 'Mixed', artist: 'Various' },
  { id: '4', name: 'Other', artist: 'Bob' },
];
const tracks = [{ name: 'So Blue', artist: 'Cat', albumId: '3' }, { name: 'Red', artist: 'Bob', albumId: '4' }];
const find = (typed) => searchAlbums(albums, tracks, typed, (s) => s.toLowerCase(), () => [albums[3]]).map((a) => a.id);

assert.deepEqual(find('blue'), ['1', '2', '3']); // name first, then artist and song
assert.deepEqual(find('cat'), ['3']); // an artist on one song of a compilation
assert.deepEqual(find('zzz'), ['4']); // nothing contains it: close spellings
console.log('ok');
