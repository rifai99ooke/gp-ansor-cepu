import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.FOLIO_TEST_URL || "http://localhost:3100";

export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  timeout: 60_000,
  expect: { timeout: 12_000 },
  workers: 1,
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    channel: process.env.FOLIO_TEST_CHROME === "1" ? "chrome" : undefined,
    trace: "retain-on-failure",
  },
  webServer: process.env.FOLIO_TEST_URL
    ? undefined
    : {
        command: "pnpm start --hostname localhost --port 3100",
        url: baseURL + "/about",
        timeout: 30_000,
      },
});
