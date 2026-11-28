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

// スクリーンショットはアニメーションが終わった状態で撮る（reducedMotion: "reduce"）
const REDUCED_MOTION_CONTEXT = {
  reducedMotion: "reduce" as const,
  viewport: { width: 390, height: 844 },
};

test.beforeAll(() => {
  fs.mkdirSync(SS_DIR, { recursive: true });
});

// オンボーディング（intro→team→name）済みの状態を localStorage に仕込む。
// これで goto("/") がホームに着く（ルーターは未参加だと intro へ送るため）。
const ME_SEED = {
  selfId: "e2e-self",
  members: [{ member_id: "e2e-self", team: "A", display_name: "テスト", joined_at: "2026-01-01T00:00:00Z" }],
};
async function seedMember(page: import("@playwright/test").Page): Promise<void> {
  await page.addInitScript((data) => {
    localStorage.setItem("drone-territory-me", JSON.stringify(data));
  }, ME_SEED);
}

test("ホーム画面が表示される（ライトモード）", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "light",
    ...REDUCED_MOTION_CONTEXT,
  });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });
  // ステータスバーとボタンが存在する
  await expect(page.locator(".register-btn")).toBeVisible();
  await expect(page.locator(".stats-btn")).toBeVisible();
  await page.screenshot({ path: `${SS_DIR}/home_light.png` });
  await ctx.close();
});

test("ホーム画面が表示される（ダークモード）", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "dark",
    ...REDUCED_MOTION_CONTEXT,
  });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });
  await page.screenshot({ path: `${SS_DIR}/home_dark.png` });
  await ctx.close();
});

test("登録シート：ファイル選択 → 確認 → 完了 の通しテスト", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "light",
    ...REDUCED_MOTION_CONTEXT,
  });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // ① ファイル選択フェーズ
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-sheet", { timeout: 5_000 });

  // ファイルを選択（hidden input に直接セット）
  const fileInput = page.locator("input.file-input");
  await fileInput.setInputFiles(FIXTURE);

  // ② 確認フェーズ
  await page.waitForSelector(".confirm-body", { timeout: 10_000 });

  // 飛行時間表示が出ている（reducedMotion のためカウントアップせず最終値が即座に出る）
  const duration = page.locator(".confirm-log-duration");
  await expect(duration).toBeVisible();
  // synthetic_normal.gpx は 120 秒（2:00）
  await expect(duration).toHaveText("2:00");

  await page.screenshot({ path: `${SS_DIR}/register_confirm_light.png` });

  // ③ 登録ボタンを押す（confirm フェーズの登録ボタン）
  const registerBtn = page.locator(".register-sheet .register-btn");
  await expect(registerBtn).not.toBeDisabled();
  await registerBtn.click();

  // ④ 完了フェーズ
  await page.waitForSelector(".done-body", { timeout: 10_000 });
  await page.screenshot({ path: `${SS_DIR}/register_done_light.png` });

  // +Npt が表示されている
  const pts = page.locator(".done-plus");
  await expect(pts).toBeVisible();

  // 陣地を取りに行くボタンを押してホームに戻る
  await page.locator(".go-claim-btn").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });
  await ctx.close();
});

test("ダークモードでの登録確認画面", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "dark",
    ...REDUCED_MOTION_CONTEXT,
  });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-sheet", { timeout: 5_000 });

  const fileInput = page.locator("input.file-input");
  await fileInput.setInputFiles(FIXTURE);
  await page.waitForSelector(".confirm-body", { timeout: 10_000 });

  // 飛行時間が 2:00 と出ていること
  const duration = page.locator(".confirm-log-duration");
  await expect(duration).toHaveText("2:00");

  await page.screenshot({ path: `${SS_DIR}/register_confirm_dark.png` });
  await ctx.close();
});

test("マスのシート：取れるマスをタップ →「このマスを取る」→ マスの色とポイントが変わる", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "light",
    ...REDUCED_MOTION_CONTEXT,
  });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // ログを登録してポイントを得る
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-sheet", { timeout: 5_000 });
  const fileInput = page.locator("input.file-input");
  await fileInput.setInputFiles(FIXTURE);
  await page.waitForSelector(".confirm-body", { timeout: 10_000 });
  await page.locator(".register-sheet .register-btn").click();
  await page.waitForSelector(".done-body", { timeout: 10_000 });
  await page.locator(".go-claim-btn").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });

  // 登録後のポイントを取得
  const ptsABefore = await page.locator(".score-a .score-pts").textContent();

  // MapLibre が cells-fill レイヤーを追加するまで待つ
  await page.waitForFunction(() => {
    return document.querySelector(".board-wrap canvas") !== null;
  }, { timeout: 10_000 });
  // テストフック（DEV モード・LocalStore で home.ts が登録）が使えるまで待つ
  await page.waitForFunction(() => typeof (window as Window & { __testClickCell?: (key: string) => void }).__testClickCell === "function", { timeout: 5_000 });

  const boardWrap = page.locator(".board-wrap");
  const box = await boardWrap.boundingBox();
  if (!box) throw new Error("board-wrap が見つかりません");

  // Team A の基地（"5,0", "6,0"）に隣接する "5,1"（hall の空きマス）をクリック
  // テストフックを使って MapLibre のフィーチャークリックをバイパスする
  await page.evaluate(() => { (window as unknown as { __testClickCell: (key: string) => void }).__testClickCell("5,1"); });
  await page.waitForTimeout(400);

  // セルシートが開いて取れるマスのボタンが表示されていること
  const claimBtn = page.locator(".claim-btn:not([disabled])");
  await expect(claimBtn).toBeVisible({ timeout: 3_000 });

  const btnText = await claimBtn.textContent() ?? "";
  // 「このマスを取る N pt」または「奪う N pt」のボタン
  expect(btnText).toMatch(/このマスを取る|奪う/);
  expect(btnText).toMatch(/pt/);

  // 取れるマスを選んだ状態のスクリーンショット（「このマスを取る 5 pt」）
  await page.screenshot({ path: `${SS_DIR}/cell_claim_before.png` });

  // マスを取る
  await claimBtn.click();
  await page.waitForTimeout(600);

  // セルシートが閉じて戦況のポイントが減っていること
  await page.waitForSelector(".home-screen", { timeout: 5_000 });
  const ptsAAfter = await page.locator(".score-a .score-pts").textContent();
  expect(Number(ptsAAfter)).toBeLessThan(Number(ptsABefore));

  await page.screenshot({ path: `${SS_DIR}/cell_claim_after.png` });

  // セルシートあり状態のスクリーンショット（取得後）
  await page.evaluate(() => { (window as unknown as { __testClickCell: (key: string) => void }).__testClickCell("5,2"); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SS_DIR}/cell_sheet_light.png` });

  await ctx.close();
});

test("サンプルのボタンから登録できる", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "light",
    ...REDUCED_MOTION_CONTEXT,
  });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // 登録シートを開く
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-sheet", { timeout: 5_000 });

  // デモモードでは「サンプルのログで試す」ボタンが表示される
  const sampleBtn = page.locator(".btn-sample");
  await expect(sampleBtn).toBeVisible();

  // サンプルボタンを押すと確認フェーズへ進む
  await sampleBtn.click();
  await page.waitForSelector(".confirm-body", { timeout: 10_000 });

  // 飛行時間が 2:00（120 秒）と表示されていること
  await expect(page.locator(".confirm-log-duration")).toHaveText("2:00");

  // 登録する
  const registerBtn = page.locator(".register-sheet .register-btn");
  await expect(registerBtn).not.toBeDisabled();
  await registerBtn.click();

  // 完了フェーズ
  await page.waitForSelector(".done-body", { timeout: 10_000 });
  await expect(page.locator(".done-plus")).toBeVisible();

  // ホームに戻る
  await page.locator(".go-claim-btn").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });
  await ctx.close();
});

test("取れるマスを選んだ状態のシート（ダークモード）", async ({ browser }) => {
  const ctx = await browser.newContext({
    colorScheme: "dark",
    ...REDUCED_MOTION_CONTEXT,
  });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // ログを登録してポイントを得る
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-sheet", { timeout: 5_000 });
  await page.locator("input.file-input").setInputFiles(FIXTURE);
  await page.waitForSelector(".confirm-body", { timeout: 10_000 });
  await page.locator(".register-sheet .register-btn").click();
  await page.waitForSelector(".done-body", { timeout: 10_000 });
  await page.locator(".go-claim-btn").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });

  await page.waitForFunction(() => typeof (window as Window & { __testClickCell?: (key: string) => void }).__testClickCell === "function", { timeout: 5_000 });

  // ログ登録後は 5,1 は取れるはず（Team A の基地に隣接）
  await page.evaluate(() => { (window as unknown as { __testClickCell: (key: string) => void }).__testClickCell("5,1"); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SS_DIR}/cell_sheet_dark.png` });
  await ctx.close();
});
