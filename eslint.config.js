export default [
  { ignores: ['challenge/**', '**/.next/**', '**/dist/**', '**/coverage/**', '**/node_modules/**'] },
  {
    files: ['**/*.{js,mjs,jsx}'],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: {
      'no-debugger': 'error',
      'no-undef': 'error',
      'no-unreachable': 'error',
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z]' }],
      eqeqeq: 'error',
    },
  },
  {
    files: ['apps/api/**/*.js', 'apps/website/**/*.js', 'apps/app/vite.config.js'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly', URL: 'readonly', URLSearchParams: 'readonly', Headers: 'readonly', Request: 'readonly', fetch: 'readonly', AbortSignal: 'readonly' } },
  },
  {
    files: ['apps/worker/**/*.{js,mjs}'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly', URL: 'readonly', fetch: 'readonly', AbortSignal: 'readonly', AbortController: 'readonly', setInterval: 'readonly', clearInterval: 'readonly' } },
  },
  {
    files: ['apps/app/src/**/*.{js,jsx}'],
    languageOptions: { globals: { document: 'readonly', location: 'readonly', fetch: 'readonly', AbortController: 'readonly', FormData: 'readonly', URL: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly' } },
  },
];
