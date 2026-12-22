import { defineConfig } from '@playwright/test';

/** Browser tests of the play screen (`npm run test:ui`): the real game, served by the dev server. */
export default defineConfig({
  testDir: 'tests/ui',
  fullyParallel: true,
  workers: 3,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  timeout: 20000,
  outputDir: 'node_modules/.cache/ui-tests',
  use: { baseURL: 'http://localhost:5199', viewport: { width: 1000, height: 720 } },
  webServer: { command: 'npx vite --port 5199 --strictPort', url: 'http://localhost:5199', reuseExistingServer: !process.env.CI },
});
