import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:5173",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  },
  projects: [
    { name: "chromium-390px", use: { browserName: "chromium" } },
    // WebKit + iPhone 15 の実機相当設定（ui-design.md 6章の確認項目）
    {
      name: "webkit-iphone15",
      use: {
        ...devices["iPhone 15"],
      },
    },
  ],
  webServer: {
    command: "npm run dev -- --port 5173 --bypass-lock",
    url: "http://localhost:5173",
    reuseExistingServer: true,
    timeout: 15_000,
  },
});
