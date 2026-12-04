import { defineConfig } from "@playwright/test";

const existing = process.env.SIGNALBRIEF_TEST_URL;
const baseURL = existing ?? "http://127.0.0.1:8787";
const channel = process.env.PLAYWRIGHT_CHANNEL;
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  timeout: 45_000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL,
    channel: channel || undefined,
  },
  projects: channel ? [{ name: channel }] : [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  webServer: existing ? undefined : {
    command: "npm run dev",
    url: baseURL,
    timeout: 25_000,
    reuseExistingServer: false,
  },
});
