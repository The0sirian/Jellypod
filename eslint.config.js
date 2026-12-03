// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // The app works without knowing which skin draws it.
    files: ['src/{core,api,auth,db,downloads,player,sync,lyrics,shortcuts,appSettings}/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['**/skins/**'] }] },
  },
]);
