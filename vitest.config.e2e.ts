import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    env: { JWT_SECRET: 'khupho-e2e-test-key-not-for-runtime' },
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
  },
});
