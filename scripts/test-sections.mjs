import assert from 'node:assert/strict';
import { sections } from '../src/skins/music/sections.ts';

assert.deepEqual(sections(['Abba', 'Air', 'Beck'], (s) => s[0]), [{ title: 'A', data: ['Abba', 'Air'] }, { title: 'B', data: ['Beck'] }]);
assert.deepEqual(sections([], (s) => s), []);
console.log('ok');
