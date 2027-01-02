import { defineConfig, devices } from '@playwright/test';

// PW_SLOW_MO=<ms> slows every browser action down so a person can follow a --headed run.
const slowMo = Number(process.env.PW_SLOW_MO) || 0;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45000,
  expect: {
    timeout: 10000,
  },
  reporter: 'list',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:5173',
    trace: 'retain-on-failure',
    launchOptions: { slowMo },
    // PW_CHANNEL=chrome uses the Chrome that is installed, with an empty profile
    channel: process.env.PW_CHANNEL || undefined,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
