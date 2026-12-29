// node scripts/test-visualiser.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { html } = JSON.parse(readFileSync('src/visualiser/page.json', 'utf8'));
const source = html.match(/^function spectrum[\s\S]*?^}/m)[0];
const spectrum = new Function(`${source}; return spectrum;`)();

// A tone that fits 100 times in the window peaks in bin 100; silence reads as nothing.
const out = new Uint8Array(512);
spectrum(Float32Array.from({ length: 1024 }, (_, i) => .02 * Math.sin(2 * Math.PI * 100 * i / 1024)), new Float32Array(512), out);
assert.equal(out.indexOf(Math.max(...out)), 100);
assert.equal(out[300], 0);
spectrum(new Float32Array(1024), new Float32Array(512), out);
assert.equal(Math.max(...out), 0);
assert.ok(html.includes('window.jellypod = {'));
console.log('visualiser ok');
