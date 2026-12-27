import { defineConfig, devices } from "@playwright/test";
import { syncServerEnv } from "./tests/e2e/syncAuth";

const nPort = 3210;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${nPort}`,
    trace: "off",
    // The Christmas popup counts as shown, as does the recap invitation, so the suite also passes on
    // 25 December and around New Year (their specs reset it).
    storageState: { cookies: [], origins: [{ origin: `http://localhost:${nPort}`, localStorage: [{ name: "timeroni.christmas", value: "9999" }, { name: "timeroni.recap2026", value: "1" }] }] },
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-safari", use: { ...devices["iPhone 15"] } },
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${nPort}`,
    url: `http://localhost:${nPort}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    // With E2E_DATABASE_URL the server gets a database and auth settings, so sync.spec runs too.
    env: { ...(process.env as Record<string, string>), ...(syncServerEnv() ?? {}) },
  },
});
