import { defineConfig, devices } from "@playwright/test";

// Another application may already own the default port on a developer machine.
const port = Number(process.env.SUPPORT_E2E_PORT || 3227);
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "artifacts/e2e-results.json" }]],
  use: {
    baseURL: origin,
    // The specs read the Vietnamese wording; visitors get English unless they switch.
    storageState: {
      cookies: [{ name: "vng-lang", value: "vi", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }],
      origins: [{ origin, localStorage: [] }],
    },
    trace: "retain-on-failure",
    // Set to "chrome" to use an installed Chrome instead of the bundled browser.
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command:
      `node node_modules/next/dist/bin/next ${process.env.SUPPORT_E2E_PRODUCTION === "true" ? "start" : "dev"} --hostname 127.0.0.1 --port ${port}`,
    url: `${origin}/api/support/health`,
    reuseExistingServer: false,
    env: {
      // Same pinned date as the unit tests: an expiring help article must not change a journey overnight.
      NODE_OPTIONS: "--import=./tests/helpers/server-clock.mjs",
      AI_PROVIDER: "mock",
      AI_TEST_MAX_ATTEMPTS: "0",
      SUPPORT_STORAGE: "memory-demo",
      SUPPORT_ACCESS_MODE: "public-demo",
      SUPPORT_VERIFY_FAULTS: "true",
      MONGODB_URI: "",
      IDENTITY_MONGODB_URI: "",
      IDENTITY_MONGODB_DB: "",
      OPENAI_API_KEY: "",
    },
    timeout: 120_000,
  },
});
