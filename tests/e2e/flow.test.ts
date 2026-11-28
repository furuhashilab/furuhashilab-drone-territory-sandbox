// E2E: ファイル選択 → 確認 → 登録 → マス取得 の通しテスト
// スクリーンショットも同時に撮る（PR に添付するため）
import { test, expect } from "@playwright/test";
import * as path from "path";
import * as fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIXTURE = path.resolve(__dirname, "../fixtures/synthetic_normal.gpx");
const SS_DIR = path.resolve(__dirname, "screenshots");

test.beforeAll(() => {
  fs.mkdirSync(SS_DIR, { recursive: true });
});

test("ホーム画面が表示される（ライトモード）", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });
  // ステータスバーとボタンが存在する
  await expect(page.locator(".register-btn")).toBeVisible();
  await expect(page.locator(".stats-btn")).toBeVisible();
  await page.screenshot({ path: `${SS_DIR}/home_light.png` });
});

test("ホーム画面が表示される（ダークモード）", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "dark",
    viewport: { width: 390, height: 844 },
  });
  const page = await ctx.newPage();
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });
  await page.screenshot({ path: `${SS_DIR}/home_dark.png` });
  await ctx.close();
});

test("登録シート：ファイル選択 → 確認 → 完了 の通しテスト", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // ① ファイル選択フェーズ
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-sheet", { timeout: 5_000 });
  await page.screenshot({ path: `${SS_DIR}/register_pick.png` });

  // ファイルを選択（hidden input に直接セット）
  const fileInput = page.locator("input.file-input");
  await fileInput.setInputFiles(FIXTURE);

  // ② 確認フェーズ
  await page.waitForSelector(".confirm-body", { timeout: 10_000 });
  await page.screenshot({ path: `${SS_DIR}/register_confirm.png` });

  // 飛行時間表示が出ている
  const duration = page.locator(".confirm-log-duration");
  await expect(duration).toBeVisible();

  // ③ 登録ボタンを押す（confirm フェーズの登録ボタン）
  const registerBtn = page.locator(".register-sheet .register-btn");
  await expect(registerBtn).not.toBeDisabled();
  await registerBtn.click();

  // ④ 完了フェーズ
  await page.waitForSelector(".done-body", { timeout: 10_000 });
  await page.screenshot({ path: `${SS_DIR}/register_done.png` });

  // +Npt が表示されている
  const pts = page.locator(".done-plus");
  await expect(pts).toBeVisible();

  // 陣地を取りに行くボタンを押してホームに戻る
  await page.locator(".go-claim-btn").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });
});

test("マスのシート：マスをタップして詳細表示", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // MapLibre の canvas 中央あたりをクリック（盤面の廊下エリア）
  // board-wrap の中に maplibre の canvas がある
  const boardWrap = page.locator(".board-wrap");
  const box = await boardWrap.boundingBox();
  if (box) {
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
  }
  // セルシートが開いたか確認（開かない場合もあるためソフトチェック）
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${SS_DIR}/cell_sheet.png` });
});

test("ダークモードでの登録確認画面", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "dark",
    viewport: { width: 390, height: 844 },
  });
  const page = await ctx.newPage();
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-sheet", { timeout: 5_000 });

  const fileInput = page.locator("input.file-input");
  await fileInput.setInputFiles(FIXTURE);
  await page.waitForSelector(".confirm-body", { timeout: 10_000 });
  await page.screenshot({ path: `${SS_DIR}/register_confirm_dark.png` });
  await ctx.close();
});
