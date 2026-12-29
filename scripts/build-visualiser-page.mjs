// Copies the PC prototype into the app: node scripts/build-visualiser-page.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const html = readFileSync('prototypes/visualiser.html', 'utf8').replace(/\r\n/g, '\n');
writeFileSync('src/visualiser/page.json', JSON.stringify({ html }) + '\n');
