import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['**/node_modules/**', 'apps/api/drizzle/**', '**/.data/**', '**/coverage/**', '.claude/**', '.planning/**'],
  },
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts', '**/*.mts', '**/*.mjs'],
    rules: {
      // Money must stay decimal: parseFloat is banned everywhere.
      'no-restricted-globals': [
        'error',
        { name: 'parseFloat', message: 'Money and VAT use decimal.js and decimal strings, never parseFloat.' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Number', property: 'parseFloat', message: 'Money and VAT use decimal.js and decimal strings, never parseFloat.' },
      ],
    },
  },
);
