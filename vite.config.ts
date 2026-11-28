import { defineConfig } from "vitest/config";

export default defineConfig({
  // 未設定なら "/" で動く。GitHub Pages では VITE_BASE_PATH を設定する（architecture.md 13章）
  base: process.env.VITE_BASE_PATH || "/",
  // maplibre-gl は内部で Web Worker を使うため、Vite の事前バンドルから除外する
  optimizeDeps: {
    exclude: ["maplibre-gl"],
  },
  server: {
    // ".trycloudflare.com" は cloudflared クイックトンネル経由のアクセスを許可する
    // ドット始まりは "trycloudflare.com" 本体とすべてのサブドメインにマッチする（Vite 8 の仕様）
    allowedHosts: [".trycloudflare.com"],
  },
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    exclude: ["tests/e2e/**"],
  },
});
