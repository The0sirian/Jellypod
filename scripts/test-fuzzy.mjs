import assert from 'node:assert';
import { fuzzyFind } from '../src/core/fuzzy.ts';

const names = ['Chromatica', 'Beyoncé', 'The Beatles', 'Rumours', 'Air', 'Random Access Memories'];
const find = (term) => fuzzyFind(names, (n) => n, term, 10);
assert.deepEqual(find('cromatica'), ['Chromatica'], 'missing letter');
assert.deepEqual(find('beyonse'), ['Beyoncé'], 'wrong letter, accent');
assert.deepEqual(find('beatels'), ['The Beatles'], 'swapped letters');
assert.deepEqual(find('rumors'), ['Rumours']);
assert.deepEqual(find('acces memory'), ['Random Access Memories'], 'several words');
assert.deepEqual(find('chrom'), ['Chromatica'], 'still typing');
assert.deepEqual(find('xyz'), []);
assert.deepEqual(find('aor'), [], 'short words must be right');
assert.deepEqual(fuzzyFind(['De Gelaarsde Kat'], (n) => n, 'gelaarzde kar', 5), ['De Gelaarsde Kat']);
console.log('fuzzy: ok');
