export default [
  { ignores: ['**/.next/**', '**/dist/**', '**/coverage/**', '**/node_modules/**'] },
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
    files: ['api/**/*.js', 'website/**/*.js', 'app/vite.config.js'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly', URL: 'readonly', Headers: 'readonly', Request: 'readonly', fetch: 'readonly' } },
  },
  {
    files: ['app/src/**/*.{js,jsx}'],
    languageOptions: { globals: { document: 'readonly', location: 'readonly', fetch: 'readonly', AbortController: 'readonly', FormData: 'readonly' } },
  },
];
