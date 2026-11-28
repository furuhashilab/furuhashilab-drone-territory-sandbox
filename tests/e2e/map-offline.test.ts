// 外部通信なし・タイル失敗でも盤面が維持されることのテスト
// 修正の核心（外部スタイルへの依存をなくし、setStyle を排除）が正しく動くことを確認する。
import { test, expect } from "@playwright/test";
import * as path from "path";
import * as fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIXTURE = path.resolve(__dirname, "../fixtures/synthetic_normal.gpx");
const SS_DIR = path.resolve(__dirname, "screenshots");

const REDUCED_MOTION_CONTEXT = {
  reducedMotion: "reduce" as const,
  viewport: { width: 390, height: 844 },
};

test.beforeAll(() => {
  fs.mkdirSync(SS_DIR, { recursive: true });
});

// オンボーディング済みの状態を localStorage に仕込む（goto("/") がホームに着くように）
const ME_SEED = {
  selfId: "e2e-self",
  members: [{ member_id: "e2e-self", team: "A", display_name: "テスト", joined_at: "2026-01-01T00:00:00Z" }],
};
async function seedMember(page: import("@playwright/test").Page): Promise<void> {
  await page.addInitScript((data) => {
    localStorage.setItem("drone-territory-me", JSON.stringify(data));
  }, ME_SEED);
}

// localhost 以外へのリクエストをすべてブロックするルート設定
async function blockExternalRequests(page: import("@playwright/test").Page): Promise<void> {
  await page.route("**", (route) => {
    const url = route.request().url();
    if (url.startsWith("http://localhost") || url.startsWith("http://127.0.0.1")) {
      return route.continue();
    }
    return route.abort();
  });
}

test("外部への通信をすべて失敗させてもマスが描かれマスを取れること（ライトモード）", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "light",
    ...REDUCED_MOTION_CONTEXT,
  });
  const page = await ctx.newPage();
  await seedMember(page);

  // localhost 以外をすべてブロック（GSI タイルも含む）
  await blockExternalRequests(page);

  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 15_000 });

  // MapLibre の canvas が表示されていること（盤面が出ている）
  await expect(page.locator(".board-wrap canvas")).toBeVisible({ timeout: 10_000 });

  // 外部通信なしの状態でホーム画面のスクリーンショット
  await page.screenshot({ path: `${SS_DIR}/home_light_offline.png` });

  // ログを登録してマスを取る（外部通信なしでも動くこと）
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-sheet", { timeout: 5_000 });
  const fileInput = page.locator("input.file-input");
  await fileInput.setInputFiles(FIXTURE);
  await page.waitForSelector(".confirm-body", { timeout: 10_000 });
  await page.locator(".register-sheet .register-btn").click();
  await page.waitForSelector(".done-body", { timeout: 10_000 });
  await page.locator(".go-claim-btn").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });

  // testClickCell フックが使えるまで待つ
  await page.waitForFunction(
    () => typeof (window as Window & { __testClickCell?: (key: string) => void }).__testClickCell === "function",
    { timeout: 5_000 },
  );

  // 取れるマス（Team A 基地に隣接する 5,1）をクリック
  await page.evaluate(() => {
    (window as unknown as { __testClickCell: (key: string) => void }).__testClickCell("5,1");
  });
  await page.waitForTimeout(400);

  // セルシートが開いてマスを取るボタンが表示されること
  const claimBtn = page.locator(".claim-btn:not([disabled])");
  await expect(claimBtn).toBeVisible({ timeout: 3_000 });

  await ctx.close();
});

test("外部への通信をすべて失敗させてもマスが描かれること（ダークモード）", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "dark",
    ...REDUCED_MOTION_CONTEXT,
  });
  const page = await ctx.newPage();
  await seedMember(page);
  await blockExternalRequests(page);

  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 15_000 });
  await expect(page.locator(".board-wrap canvas")).toBeVisible({ timeout: 10_000 });

  // ダークモード・外部通信なしのスクリーンショット
  await page.screenshot({ path: `${SS_DIR}/home_dark_offline.png` });

  await ctx.close();
});

test("背景地図のタイルが失敗しても盤面が消えないこと", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "light",
    ...REDUCED_MOTION_CONTEXT,
  });
  const page = await ctx.newPage();
  await seedMember(page);

  // GSI タイルだけをブロック（他は通す）
  await page.route("https://cyberjapandata.gsi.go.jp/**", (route) => route.abort());

  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 15_000 });

  // タイルが失敗しても canvas は表示されたまま
  await expect(page.locator(".board-wrap canvas")).toBeVisible({ timeout: 10_000 });

  // ログを登録してマスも取れること
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-sheet", { timeout: 5_000 });
  await page.locator("input.file-input").setInputFiles(FIXTURE);
  await page.waitForSelector(".confirm-body", { timeout: 10_000 });
  await page.locator(".register-sheet .register-btn").click();
  await page.waitForSelector(".done-body", { timeout: 10_000 });
  await page.locator(".go-claim-btn").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });

  await page.waitForFunction(
    () => typeof (window as Window & { __testClickCell?: (key: string) => void }).__testClickCell === "function",
    { timeout: 5_000 },
  );
  await page.evaluate(() => {
    (window as unknown as { __testClickCell: (key: string) => void }).__testClickCell("5,1");
  });
  await page.waitForTimeout(400);

  // 盤面のクリックが使えること（盤面が消えていないこと）
  await expect(page.locator(".claim-btn:not([disabled])")).toBeVisible({ timeout: 3_000 });

  await ctx.close();
});

// WebKit + iPhone 15 設定でのホーム画面スクリーンショット（webkit-iphone15 プロジェクトで自動的に実行される）
test("WebKit - ホーム画面（ライトモード）", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "light",
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 15_000 });
  await expect(page.locator(".board-wrap canvas")).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: `${SS_DIR}/home_light_webkit.png` });
  await ctx.close();
});

test("WebKit - ホーム画面（ダークモード）", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 15_000 });
  await expect(page.locator(".board-wrap canvas")).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: `${SS_DIR}/home_dark_webkit.png` });
  await ctx.close();
});

test("WebKit - 外部通信をブロックしてもホーム画面が表示されること", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "light",
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  await seedMember(page);
  await blockExternalRequests(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 15_000 });
  await expect(page.locator(".board-wrap canvas")).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: `${SS_DIR}/home_light_webkit_offline.png` });
  await ctx.close();
});
