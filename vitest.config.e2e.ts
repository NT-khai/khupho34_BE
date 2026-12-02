import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    env: {
      JWT_ACCESS_SECRET: 'access-secret-for-e2e-tests-only',
      JWT_REFRESH_SECRET: 'refresh-secret-for-e2e-tests-only',
    },
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
  },
});
