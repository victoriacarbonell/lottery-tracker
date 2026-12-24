// Rules that catch real mistakes, and limits that keep the code easy to read. No plugins or
// presets, so there is nothing to install: `npm run lint` fetches ESLint itself. How the code
// is laid out is up to Prettier (`npm run format`).
const names = (list) => Object.fromEntries(list.split(' ').map((name) => [name, 'readonly']));

const shared = names(
  'console crypto fetch setTimeout clearTimeout setInterval clearInterval URL Response TextEncoder TextDecoder structuredClone performance atob btoa',
);
const browser = names(
  'window document navigator location history localStorage sessionStorage indexedDB matchMedia addEventListener removeEventListener ' +
    'scrollTo requestAnimationFrame isSecureContext Image Blob File CryptoKey BroadcastChannel IDBObjectStore DOMException Touch TouchEvent',
);

export default [
  {
    languageOptions: { ecmaVersion: 2025, sourceType: 'module', globals: shared },
    linterOptions: { reportUnusedDisableDirectives: true },
    rules: {
      'array-callback-return': 'error',
      'consistent-return': 'off', // `return toast(…)` is used on purpose to leave early
      'constructor-super': 'error',
      'default-case-last': 'error',
      eqeqeq: 'error',
      'for-direction': 'error',
      'getter-return': 'error',
      'no-async-promise-executor': 'error',
      'no-class-assign': 'error',
      'no-compare-neg-zero': 'error',
      'no-cond-assign': ['error', 'except-parens'],
      'no-const-assign': 'error',
      'no-constant-condition': 'error',
      'no-debugger': 'error',
      'no-dupe-args': 'error',
      'no-dupe-else-if': 'error',
      'no-dupe-keys': 'error',
      'no-duplicate-case': 'error',
      'no-duplicate-imports': 'error',
      'no-empty': 'error',
      'no-eval': 'error',
      'no-fallthrough': 'error',
      'no-func-assign': 'error',
      'no-implied-eval': 'error',
      'no-import-assign': 'error',
      'no-irregular-whitespace': 'error',
      'no-loss-of-precision': 'error',
      'no-redeclare': 'error',
      'no-self-assign': 'error',
      'no-self-compare': 'error',
      'no-shadow': ['error', { builtinGlobals: false, allow: ['parts', 'name', 'message'] }],
      'no-sparse-arrays': 'error',
      'no-undef': 'error',
      'no-unreachable': 'error',
      'no-unsafe-finally': 'error',
      'no-unsafe-negation': 'error',
      'no-unused-vars': ['error', { ignoreRestSiblings: true, args: 'after-used' }],
      'no-useless-catch': 'error',
      'no-var': 'error',
      'prefer-const': ['error', { destructuring: 'all' }],
      'use-isnan': 'error',
      'valid-typeof': 'error',
    },
  },
  { files: ['js/**', 'tests/e2e/**'], languageOptions: { globals: browser } },
  {
    // The app itself: short, simple functions and small modules.
    files: ['js/**', 'sw.js'],
    rules: {
      complexity: ['error', 10],
      'max-depth': ['error', 3],
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 50, skipBlankLines: true, skipComments: true }],
      'max-nested-callbacks': ['error', 3],
      'max-params': ['error', 4],
      'no-multi-assign': 'error',
      'no-nested-ternary': 'error',
      'no-param-reassign': 'error',
      'no-return-assign': ['error', 'always'],
      'no-unused-expressions': 'error',
    },
  },
  { files: ['js/boot.js', 'js/analytics.js'], languageOptions: { sourceType: 'script' } },
  { files: ['sw.js'], languageOptions: { sourceType: 'script', globals: names('self caches location') } },
  { files: ['tests/**'], languageOptions: { globals: names('Buffer') }, rules: { 'no-shadow': 'off' } },
];
