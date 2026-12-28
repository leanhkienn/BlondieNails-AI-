import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      'node_modules/**/*',
      '.gmp_cache/**/*',
      '.playwright-cli/**/*',
      '**/*.js',
      '**/*.ts',
      '**/*.mjs',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
