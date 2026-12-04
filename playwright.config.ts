import { defineConfig } from "@playwright/test";

const existing = process.env.SIGNALBRIEF_TEST_URL;
const baseURL = existing ?? "http://127.0.0.1:8787";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  timeout: 45_000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: existing ? undefined : {
    command: "npm run dev",
    url: baseURL,
    timeout: 25_000,
    reuseExistingServer: false,
  },
});
