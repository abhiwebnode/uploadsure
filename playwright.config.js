// Playwright config. Locally it uses your installed Chrome (no browser
// download); CI sets PW_CHANNEL="" and installs Chromium instead.
import { defineConfig } from "@playwright/test";

const channel = process.env.PW_CHANNEL ?? "chrome";

export default defineConfig({
  testDir: "tests",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:8123",
    ...(channel ? { channel } : {}),
    acceptDownloads: true,
    serviceWorkers: "allow",
  },
  webServer: {
    command: "node tools/serve.mjs",
    url: "http://127.0.0.1:8123/index.html",
    reuseExistingServer: !process.env.CI,
  },
});
