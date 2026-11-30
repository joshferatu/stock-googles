import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 120_000,
  expect: { timeout: 25_000 },
  retries: process.env.CI ? 1 : 0,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // The PWA service worker would bypass page.route() and make mocks flaky.
    serviceWorkers: "block",
  },
  webServer: {
    // A production build removes on-demand compilation from the test timings.
    command: "npm run build && npm run start -- --port 3100",
    url: "http://127.0.0.1:3100/login/google",
    reuseExistingServer: false,
    timeout: 300_000,
    env: {
      AUTH_SECRET: "test-secret",
      GOOGLE_AUTH_MOCK: "1",
      GOOGLE_ALLOWED_DOMAIN: "gmail.com",
      // Password auth runs against the in-process store so the suite stays DB-free.
      AUTH_DB_MOCK: "1",
      AUTH_MOCK_ADMIN_EMAIL: "admin@gmail.com",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
  projects: [
    {
      name: "desktop",
      testIgnore: /mobile\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile",
      testMatch: /mobile\.spec\.ts/,
      use: { ...devices["Pixel 7"] },
    },
  ],
});
