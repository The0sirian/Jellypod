import assert from 'node:assert';
import { clashes, newPuzzle, solutions, solved } from '../src/core/sudoku.ts';

const p = newPuzzle();
assert.equal(solutions([...p.given]), 1, 'one way to finish');
assert.ok(p.given.filter((v) => !v).length >= 35);
assert.ok(p.given.every((_, i) => !clashes(p.given, i)));
assert.ok(!solved(p.grid));
const full = newPuzzle(Math.random, 0).grid;
assert.ok(solved(full));
assert.ok(clashes([full[1], ...full.slice(1)], 0));
console.log('sudoku: ok');
