import { defineConfig, devices } from "@playwright/test";

const PORT = 3410;
const ownServer = `http://localhost:${PORT}`;
const baseURL = process.env.E2E_BASE_URL ?? ownServer;
const [username, ...password] = (process.env.BASIC_AUTH ?? "").split(":");

/** Runs against the same server that is deployed: the standalone production build. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    httpCredentials: username ? { username, password: password.join(":") } : undefined,
    locale: "en-US",
    timezoneId: "Asia/Ho_Chi_Minh",
    actionTimeout: 10_000,
    trace: "retain-on-failure",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "node tests/e2e/server.ts",
        env: { PORT: String(PORT), APP_URL: ownServer },
        url: `${ownServer}/api/ready`,
        reuseExistingServer: false,
      },
});
