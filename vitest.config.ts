import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { projects: [
  { test: { name: 'unit', include: ['packages/*/test/**/*.test.ts', 'apps/api/test/**/*.unit.test.ts'], exclude: ['**/*.e2e.test.ts'] } },
  { test: { name: 'e2e', include: ['**/*.e2e.test.ts'], exclude: ['**/node_modules/**', 'data/**'], testTimeout: 900_000, hookTimeout: 180_000, fileParallelism: false } },
] } });
