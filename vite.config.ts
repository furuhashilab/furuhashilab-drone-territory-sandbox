import { defineConfig } from "vitest/config";

export default defineConfig({
  // 未設定なら "/" で動く。GitHub Pages では VITE_BASE_PATH を設定する（architecture.md 13章）
  base: process.env.VITE_BASE_PATH || "/",
  // maplibre-gl は内部で Web Worker を使うため、Vite の事前バンドルから除外する
  optimizeDeps: {
    exclude: ["maplibre-gl"],
  },
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    exclude: ["tests/e2e/**"],
  },
});
