import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/',
      '**/dist/',
      '**/dist-gate/',
      '.claude/',
      'legacy/',
      'review/',
      'docs/',
      'fixtures/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    ...reactHooks.configs.flat['recommended-latest'],
  },
  {
    files: ['tools/**/*.ts', '**/*.config.{ts,js}', '**/test/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  prettier,
);
