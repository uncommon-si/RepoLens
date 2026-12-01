import { FlatCompat } from '@eslint/eslintrc';
import js from '@eslint/js';

const compat = new FlatCompat({
  baseDirectory: import.meta.dirname,
  recommendedConfig: js.configs.recommended,
});

const eslintConfig = [
  js.configs.recommended,
  ...compat.extends('next/core-web-vitals', 'prettier'),
  {
    rules: {
      // Style is Prettier's job; keep ESLint for real problems.
      'no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          ignoreRestSiblings: true, // allow the omit-by-destructuring idiom: const { a, b, ...rest } = x
        },
      ],
    },
  },
  {
    ignores: ['.next/**', 'node_modules/**', 'out/**', 'coverage/**'],
  },
];

export default eslintConfig;
