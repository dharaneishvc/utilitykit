import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'test-results/', 'playwright-report/', 'coverage/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.browser } },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      eqeqeq: ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-properties': ['error',
        { property: 'innerHTML', message: 'Use h()/textContent; never inject HTML.' },
        { property: 'outerHTML', message: 'Use h()/textContent; never inject HTML.' }],
      'no-restricted-globals': ['error',
        { name: 'localStorage', message: 'Use site/src/ui/store.js (validated, on-device only).' },
        { name: 'sessionStorage', message: 'Use site/src/ui/store.js (validated, on-device only).' },
        { name: 'fetch', message: 'Tools must be fully static (no network).' }],
      'no-restricted-syntax': ['error',
        { selector: 'Literal[regex.pattern=/\\(\\?<[=!]/]', message: 'A lookbehind regex literal fails to parse before Safari 16.4 and breaks its whole module; capture the prefix or use new RegExp().' }],
    },
  },
  { files: ['site/src/boot.js'], rules: { 'no-restricted-globals': ['error', { name: 'fetch', message: 'Tools must be fully static (no network).' }] } },
  { files: ['site/sw.js'], languageOptions: { globals: { ...globals.serviceworker } }, rules: { 'no-restricted-globals': 'off' } },
  { files: ['scripts/**', 'tests/**', '*.config.js'], languageOptions: { globals: { ...globals.node } } },
  { files: ['tests/e2e/**'], rules: { 'no-restricted-globals': 'off' } },
];
