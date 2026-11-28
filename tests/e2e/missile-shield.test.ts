// E2E: ミサイルとシールドの操作ができ、盤面の印が変わること。
// Chromium と WebKit（iPhone 15）の両方で動く（playwright.config.ts の2プロジェクト）。
// prefers-reduced-motion でも結果が正しく出ることを確かめる（演出は出さず、結果だけ即座に）。
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as path from "path";
import * as fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SS_DIR = path.resolve(__dirname, "screenshots");

test.beforeAll(() => {
  fs.mkdirSync(SS_DIR, { recursive: true });
});

// 自分（Team A）のメンバー情報。
const ME_SEED = {
  selfId: "e2e-self",
  members: [{ member_id: "e2e-self", team: "A", display_name: "テスト", joined_at: "2026-01-01T00:00:00Z" }],
};
// 相手（Team B）が基地のとなり 5,20 を取った状態を、ゲームの保存に仕込む。
// これで Team A から相手のマスにミサイルを撃てる。
const GAME_SEED = {
  logs: [],
  moves: [{ id: "seed-b", user_id: "b-seed", team_id: "B", cell_key: "5,20", action: "claim", created_at: "2026-01-02T00:00:00Z" }],
};

async function seed(page: Page, withEnemy: boolean): Promise<void> {
  await page.addInitScript((data) => {
    localStorage.setItem("drone-territory-me", JSON.stringify(data.me));
    if (data.game) localStorage.setItem("drone-territory-local", JSON.stringify(data.game));
  }, { me: ME_SEED, game: withEnemy ? GAME_SEED : null });
}

async function clickCell(page: Page, key: string): Promise<void> {
  await page.waitForFunction(
    () => typeof (window as Window & { __testClickCell?: (k: string) => void }).__testClickCell === "function",
    { timeout: 5_000 },
  );
  await page.evaluate((k) => (window as unknown as { __testClickCell: (k: string) => void }).__testClickCell(k), key);
}

test("シールド：自分のマスにシールドを張ると、盤面に盾の印が出る", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light", reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await seed(page, false);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // A の基地のとなり 5,1 を取る（開始 25pt → 20pt）。
  await clickCell(page, "5,1");
  const claimBtn = page.locator(".claim-btn:not([disabled])");
  await expect(claimBtn).toBeVisible({ timeout: 3_000 });
  await claimBtn.click();
  await page.waitForTimeout(400);

  // 5,1 は自分のマス → 「シールドを張る」。
  await clickCell(page, "5,1");
  const shieldBtn = page.locator(".shield-btn:not([disabled])");
  await expect(shieldBtn).toBeVisible({ timeout: 3_000 });
  await page.waitForSelector(".cell-sheet.open", { timeout: 3_000 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${SS_DIR}/ms_sheet_own.png` });
  await shieldBtn.click();
  // 確認 → 張る
  const ok = page.locator(".cs-confirm-ok");
  await expect(ok).toBeVisible({ timeout: 3_000 });
  await ok.click();
  await page.waitForTimeout(600);

  // 盤面の 5,1 に盾の印が出る。
  await expect(page.locator('.grid-cell[data-key="5,1"] .grid-shield')).toBeVisible({ timeout: 3_000 });
  // ポイントは 20 - 20 = 0。
  await expect(page.locator(".score-a .score-pts")).toHaveText("0");
  await page.screenshot({ path: `${SS_DIR}/ms_shield_mark.png` });

  await ctx.close();
});

test("ミサイル：相手のマスを撃つと中立に戻り、ポイントが減る", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light", reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await seed(page, true);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  const ptsBefore = Number(await page.locator(".score-a .score-pts").textContent());

  // 相手（B）のマス 5,20 を押す → 「ミサイル」。
  await clickCell(page, "5,20");
  const missileBtn = page.locator(".missile-btn:not([disabled])");
  await expect(missileBtn).toBeVisible({ timeout: 3_000 });
  await page.waitForSelector(".cell-sheet.open", { timeout: 3_000 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${SS_DIR}/ms_sheet_enemy.png` });
  await missileBtn.click();
  const ok = page.locator(".cs-confirm-ok");
  await expect(ok).toBeVisible({ timeout: 3_000 });
  await ok.click();
  await page.waitForTimeout(700);

  // A のポイントは 20pt 減る。
  const ptsAfter = Number(await page.locator(".score-a .score-pts").textContent());
  expect(ptsAfter).toBe(ptsBefore - 20);

  // 5,20 を押し直すと、中立（空きマス）になっている。
  await clickCell(page, "5,20");
  await expect(page.locator(".cell-status")).toContainText("空きマス", { timeout: 3_000 });

  await ctx.close();
});

test("デモ用：相手チームの動きを入れてから、ミサイルで中立に戻せる", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light", reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await seed(page, false); // 相手は仕込まない。メニューのボタンで入れる。
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // メニュー → 「デモ用：相手チームの動きを入れる」。
  await page.locator(".menu-btn").click();
  await page.waitForSelector(".menu-screen", { timeout: 5_000 });
  const demoBtn = page.locator(".demo-opponent-btn:not([disabled])");
  await expect(demoBtn).toBeVisible({ timeout: 3_000 });
  await demoBtn.click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });

  // 相手（B）のマスが増えている（0 → 5）。
  await expect(page.locator(".score-b .score-cells")).toHaveText("5", { timeout: 3_000 });

  // 2回目は「追加済み」で押せない（増えすぎない）。
  await page.locator(".menu-btn").click();
  await page.waitForSelector(".menu-screen", { timeout: 5_000 });
  await expect(page.locator(".demo-opponent-btn")).toBeDisabled();
  await page.goBack();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });

  // 相手のマス 5,20 にミサイル → 中立に戻る。
  await clickCell(page, "5,20");
  const missileBtn = page.locator(".missile-btn:not([disabled])");
  await expect(missileBtn).toBeVisible({ timeout: 3_000 });
  await missileBtn.click();
  await page.locator(".cs-confirm-ok").click();
  await page.waitForTimeout(700);

  // 相手のマスが 1 つ減って、5,20 は空きマスになる。
  await expect(page.locator(".score-b .score-cells")).toHaveText("4", { timeout: 3_000 });
  await clickCell(page, "5,20");
  await expect(page.locator(".cell-status")).toContainText("空きマス", { timeout: 3_000 });

  await ctx.close();
});
