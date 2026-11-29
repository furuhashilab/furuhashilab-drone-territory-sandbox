// E2E: 盤面 → 登録（確認→完了）→ 戦績 の通しテスト。
// PR 添付用のスクリーンショットも撮る（アニメーションが終わった状態で撮る）。
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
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

const ME_SEED = {
  selfId: "e2e-self",
  members: [{ member_id: "e2e-self", team: "A", display_name: "テスト", joined_at: "2026-01-01T00:00:00Z" }],
};
async function seedMember(page: Page): Promise<void> {
  await page.addInitScript((data) => {
    localStorage.setItem("drone-territory-me", JSON.stringify(data));
  }, ME_SEED);
}

test("ホーム画面（ライト／ダーク）", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    const ctx = await browser.newContext({ colorScheme: scheme, ...REDUCED_MOTION_CONTEXT });
    const page = await ctx.newPage();
    await seedMember(page);
    await page.goto("/");
    await page.waitForSelector(".home-screen", { timeout: 10_000 });
    await expect(page.locator(".register-btn")).toBeVisible();
    await expect(page.locator(".stats-btn")).toBeVisible();
    await expect(page.locator(".grid-board-inner")).toBeVisible();
    await page.screenshot({ path: `${SS_DIR}/home_${scheme}.png` });
    await ctx.close();
  }
});

test("登録：ファイル選択 → 確認 → 完了（数字が engine と一致）", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light", ...REDUCED_MOTION_CONTEXT });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // 登録画面へ
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-screen", { timeout: 5_000 });

  // ファイルを選ぶ（synthetic_normal.gpx = 120秒）
  await page.locator("input.file-input").setInputFiles(FIXTURE);
  await page.waitForSelector(".reg-rich-body", { timeout: 10_000 });

  // 今回の飛行時間は 2:00
  await expect(page.locator(".reg-duration")).toHaveText("2:00");
  // 登録前のスクリーンショット
  await page.screenshot({ path: `${SS_DIR}/register_before.png` });

  // 120秒 = 2分 × 1pt（倍率1）= +2pt が engine の結果
  await expect(page.locator(".reg-earned")).toContainText("+2");

  // 登録する → 完了
  await page.locator(".reg-register-btn").click();
  await page.waitForSelector(".reg-done-label", { timeout: 10_000 });
  await expect(page.locator(".reg-earned")).toContainText("+2");
  await page.screenshot({ path: `${SS_DIR}/register_after.png` });

  // ホームに戻る
  await page.locator(".reg-go-home").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });

  // 戦況のポイントが増えている（開始 25 + 2 = 27）
  await expect(page.locator(".score-a .score-pts")).toHaveText("27");

  await ctx.close();
});

test("先週以前のログは登録画面の「今週」を増やさない（通算は増える）", async ({ browser }) => {
  // synthetic_normal.gpx は 2026-06-20（＝今週ではない過去）。120秒＝2分。
  // reg-progress は上から [今週, 通算]。<b class="num"> が「登録後」の値。
  const ctx = await browser.newContext({ colorScheme: "light", ...REDUCED_MOTION_CONTEXT });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-screen", { timeout: 5_000 });
  await page.locator("input.file-input").setInputFiles(FIXTURE);
  await page.waitForSelector(".reg-rich-body", { timeout: 10_000 });

  // 今週は 0分 のまま、通算は 2分 に増える
  await expect(page.locator(".reg-progress").nth(0).locator("b.num")).toHaveText("0分");
  await expect(page.locator(".reg-progress").nth(1).locator("b.num")).toHaveText("2分");

  await ctx.close();
});

test("今週のログは登録画面の「今週」を増やす", async ({ browser }) => {
  // 「サンプルのログで試す」は今の時刻で作る＝今週。120秒＝2分。
  const ctx = await browser.newContext({ colorScheme: "light", ...REDUCED_MOTION_CONTEXT });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-screen", { timeout: 5_000 });
  await page.locator(".btn-sample").click();
  await page.waitForSelector(".reg-rich-body", { timeout: 10_000 });

  // 今週・通算ともに 2分 に増える
  await expect(page.locator(".reg-progress").nth(0).locator("b.num")).toHaveText("2分");
  await expect(page.locator(".reg-progress").nth(1).locator("b.num")).toHaveText("2分");

  await ctx.close();
});

test("マス取得：取れるマスをタップ → 取る → ポイントが減る", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light", ...REDUCED_MOTION_CONTEXT });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // ログを登録してポイントを得る
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-screen", { timeout: 5_000 });
  await page.locator("input.file-input").setInputFiles(FIXTURE);
  await page.waitForSelector(".reg-rich-body", { timeout: 10_000 });
  await page.locator(".reg-register-btn").click();
  await page.waitForSelector(".reg-go-home", { timeout: 10_000 });
  await page.locator(".reg-go-home").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });

  const ptsBefore = Number(await page.locator(".score-a .score-pts").textContent());

  await page.waitForFunction(
    () => typeof (window as Window & { __testClickCell?: (key: string) => void }).__testClickCell === "function",
    { timeout: 5_000 },
  );
  await page.evaluate(() => (window as unknown as { __testClickCell: (key: string) => void }).__testClickCell("5,1"));
  await page.waitForTimeout(400);

  const claimBtn = page.locator(".claim-btn:not([disabled])");
  await expect(claimBtn).toBeVisible({ timeout: 3_000 });
  await claimBtn.click();
  await page.waitForTimeout(600);

  const ptsAfter = Number(await page.locator(".score-a .score-pts").textContent());
  expect(ptsAfter).toBeLessThan(ptsBefore);

  await ctx.close();
});

test("戦績の3タブのスクリーンショット", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light", ...REDUCED_MOTION_CONTEXT });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // 登録してから戦績を見ると中身が入る
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-screen", { timeout: 5_000 });
  await page.locator("input.file-input").setInputFiles(FIXTURE);
  await page.waitForSelector(".reg-rich-body", { timeout: 10_000 });
  await page.locator(".reg-register-btn").click();
  await page.waitForSelector(".reg-go-home", { timeout: 10_000 });
  await page.locator(".reg-go-home").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });

  // 戦績（自分）
  await page.locator(".stats-btn").click();
  await page.waitForSelector(".stats-screen", { timeout: 5_000 });
  await expect(page.locator(".stats-tab.active")).toHaveText("自分");
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SS_DIR}/stats_me.png` });

  // チーム
  await page.locator('.stats-tab[data-screen="stats-team"]').click();
  await page.waitForSelector('.stats-tab.active:has-text("チーム")', { timeout: 5_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SS_DIR}/stats_team.png` });

  // ポイント履歴
  await page.locator('.stats-tab[data-screen="stats-history"]').click();
  await page.waitForSelector('.stats-tab.active:has-text("ポイント履歴")', { timeout: 5_000 });
  await expect(page.locator(".history-list")).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SS_DIR}/stats_history.png` });

  await ctx.close();
});

test("サンプルのログで登録できる（デモ）", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light", ...REDUCED_MOTION_CONTEXT });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-screen", { timeout: 5_000 });
  const sampleBtn = page.locator(".btn-sample");
  await expect(sampleBtn).toBeVisible();
  await sampleBtn.click();
  await page.waitForSelector(".reg-rich-body", { timeout: 10_000 });
  await expect(page.locator(".reg-duration")).toHaveText("2:00");
  await page.locator(".reg-register-btn").click();
  await page.waitForSelector(".reg-go-home", { timeout: 10_000 });
  await page.locator(".reg-go-home").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });
  await ctx.close();
});
