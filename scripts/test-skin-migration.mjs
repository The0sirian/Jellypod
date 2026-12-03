import assert from 'node:assert/strict';
import { migrate } from '../src/skins/ipod/migrate.ts';

assert.deepEqual(migrate(null), {});
assert.deepEqual(migrate({ bodyColor: '#111111', clicker: 'sound', uiTheme: 'dark', coverFlowTheme: 'light', offlineMode: true }),
  { bodyColor: '#111111', clicker: 'sound', uiTheme: 'dark', nowPlayingTheme: 'dark', coverFlowTheme: 'light' });
assert.equal(migrate({ haptics: false }).clicker, 'off');
assert.equal(migrate({ theme: 'silver' }).bodyColor, '#dedee2');
console.log('migration ok');
