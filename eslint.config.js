import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'node_modules/', 'sim/out/'] },
  js.configs.recommended,
  {
    files: [
      'src/**/*.js',
      'scripts/export-entry.js',
      'test/fixtures/**/*.js',
      'test/fixtures/mock-claude.js',
      'sim/mock-client.js',
    ],
    languageOptions: { sourceType: 'module', globals: { ...globals.browser } },
  },
  {
    files: ['**/*.mjs', 'eslint.config.js', 'api/**/*.js', 'test/unit/**/*.js', 'test/e2e/**/*.js'],
    // Node scripts that drive a browser also contain code that runs in the page (page.evaluate).
    languageOptions: { sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
  },
  {
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
    },
  },
];
