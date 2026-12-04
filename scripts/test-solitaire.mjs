import assert from 'node:assert';
import { deal, draw, move, sendHome, won } from '../src/core/solitaire.ts';

const t = deal(() => 0.5);
const all = [...t.stock, ...t.columns.flatMap((c) => c.cards)];
assert.equal(new Set(all).size, 52);
assert.equal(t.stock.length, 24);
let d = draw(t);
assert.equal(d.waste.length, 1);
for (let i = 0; i < 24; i++) d = draw(d);
assert.equal(d.stock.length, 24, 'the waste goes back');
assert.deepEqual(d.stock, t.stock);

const columns = (...cols) => Array.from({ length: 7 }, (_, n) => cols[n] ?? { cards: [], hidden: 0 });
const table = (...cols) => ({ stock: [], waste: [], homes: [[], [], [], []], columns: columns(...cols) });
// Spades are 0-12, hearts 13-25: a red queen (24) goes on a black king (12).
const a = table({ cards: [5, 24], hidden: 1 }, { cards: [12], hidden: 0 });
const moved = move(a, { kind: 'column', i: 0 }, { kind: 'column', i: 1 });
assert.deepEqual(moved.columns[1].cards, [12, 24]);
assert.deepEqual(moved.columns[0], { cards: [5], hidden: 0 }, 'uncovered card turns up');
assert.equal(move(a, { kind: 'column', i: 0 }, { kind: 'column', i: 2 }), null, 'only a king fills a gap');
assert.deepEqual(sendHome(table({ cards: [13], hidden: 0 }), { kind: 'column', i: 0 }).homes[1], [13]);
assert.equal(sendHome(table({ cards: [14], hidden: 0 }), { kind: 'column', i: 0 }), null);
assert.ok(!won(t));
console.log('solitaire: ok');
