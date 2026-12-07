import { defineConfig } from 'vitest/config';

/** Chromium + WebKit walk. Run on mcr.microsoft.com/playwright:v1.48.2-jammy. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/lib/allTradesViewport.playwright.test.ts'],
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
