import { defineConfig } from "vitest/config";

export default defineConfig({
  // 未設定なら "/" で動く。GitHub Pages では VITE_BASE_PATH を設定する（architecture.md 13章）
  base: process.env.VITE_BASE_PATH || "/",
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
  },
});
