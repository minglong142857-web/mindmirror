import { defineConfig } from '@playwright/test';

const port = 3211;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  use: {
    baseURL,
    channel: process.env.MINDMIRROR_CHROME === '1' ? 'chrome' : undefined,
  },
  webServer: {
    command: `npm run dev -- --webpack --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    env: { MINDMIRROR_DIST_DIR: '.next-e2e' },
  },
});
