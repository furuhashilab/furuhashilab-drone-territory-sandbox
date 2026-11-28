// E2E: メニュー画面（#/menu）。
// ≡ → メニュー → 戻るで home に戻る／デモのやり直し／名前変更が履歴に反映、を確かめる。
// PR 添付用のスクリーンショットも撮る。
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as path from "path";
import * as fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SS_DIR = path.resolve(__dirname, "screenshots");
const FIXTURE = path.resolve(__dirname, "../fixtures/synthetic_normal.gpx");

const CONTEXT = {
  reducedMotion: "reduce" as const,
  viewport: { width: 390, height: 844 },
};

const STORAGE_KEY = "drone-territory-me";

// 名前つきの自分を1人だけ仕込む（名前が決まっているので起動直後は home）。
async function seedMember(page: Page, name = "テスト"): Promise<void> {
  await page.addInitScript(
    ([key, data]) => localStorage.setItem(key as string, data as string),
    [
      STORAGE_KEY,
      JSON.stringify({
        selfId: "e2e-self",
        members: [{ member_id: "e2e-self", team: "A", display_name: name, joined_at: "2026-01-01T00:00:00Z" }],
      }),
    ] as const,
  );
}

test.beforeAll(() => fs.mkdirSync(SS_DIR, { recursive: true }));

test("≡ → メニュー → 閉じるで home に戻る", async ({ browser }) => {
  const ctx = await browser.newContext(CONTEXT);
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // ≡ でメニュー画面へ
  await page.locator(".menu-btn").click();
  await expect(page.locator('[data-screen="menu"]')).toBeVisible();
  await expect(page.locator(".sheet-title")).toHaveText("メニュー");
  await page.screenshot({ path: `${SS_DIR}/menu.png` });

  // 閉じるボタンで1つ前（home）に戻る
  await page.locator(".menu-close").click();
  await expect(page.locator(".home-screen")).toBeVisible();
  await expect(page.locator('[data-screen="menu"]')).toHaveCount(0);

  await ctx.close();
});

test("戻るジェスチャー（ブラウザの戻る）でも home に戻る", async ({ browser }) => {
  const ctx = await browser.newContext(CONTEXT);
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  await page.locator(".menu-btn").click();
  await expect(page.locator('[data-screen="menu"]')).toBeVisible();

  await page.goBack();
  await expect(page.locator(".home-screen")).toBeVisible();

  await ctx.close();
});

test("「最初からにする」をキャンセルすると何も消えない", async ({ browser }) => {
  const ctx = await browser.newContext(CONTEXT);
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  await page.locator(".menu-btn").click();
  await expect(page.locator('[data-screen="menu"]')).toBeVisible();

  // 確認を出す → キャンセル
  await page.locator(".reset-btn").click();
  await expect(page.locator(".reset-confirm")).toBeVisible();
  await page.locator(".reset-cancel").click();
  await expect(page.locator(".reset-confirm")).toBeHidden();

  // メンバー情報は残っている（selfId が消えていない）
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  const parsed = raw ? (JSON.parse(raw) as { selfId: string | null }) : { selfId: null };
  expect(parsed.selfId).toBe("e2e-self");

  await ctx.close();
});

test("「最初からにする」を実行すると intro から始まる", async ({ browser }) => {
  const ctx = await browser.newContext(CONTEXT);
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  await page.locator(".menu-btn").click();
  await expect(page.locator('[data-screen="menu"]')).toBeVisible();

  await page.locator(".reset-btn").click();
  await page.locator(".reset-ok").click();

  // intro に戻り、メンバー情報も消えている
  await expect(page.locator('[data-screen="intro"]')).toBeVisible({ timeout: 10_000 });
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  const parsed = raw ? (JSON.parse(raw) as { selfId: string | null }) : { selfId: null };
  expect(parsed.selfId).toBeNull();

  await ctx.close();
});

test("名前を変えると、ポイント履歴の名前も変わる（チームは変えない）", async ({ browser }) => {
  const ctx = await browser.newContext(CONTEXT);
  const page = await ctx.newPage();
  await seedMember(page, "テスト");
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });

  // ログを1本登録して履歴に「テスト」の行を作る
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-screen", { timeout: 5_000 });
  await page.locator("input.file-input").setInputFiles(FIXTURE);
  await page.waitForSelector(".reg-rich-body", { timeout: 10_000 });
  await page.locator(".reg-register-btn").click();
  await page.waitForSelector(".reg-go-home", { timeout: 10_000 });
  await page.locator(".reg-go-home").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });

  // メニュー → 名前を変える
  await page.locator(".menu-btn").click();
  await expect(page.locator('[data-screen="menu"]')).toBeVisible();
  await page.locator(".name-edit-btn").click();

  // 変更用の name 画面：いまの名前が入っていて、チーム表示は A のまま
  await expect(page.locator('[data-screen="name"]')).toBeVisible();
  await expect(page.locator(".ob-input")).toHaveValue("テスト");
  await expect(page.locator(".ob-team-pill-text")).toContainText("Team A");
  await page.screenshot({ path: `${SS_DIR}/menu_name_edit.png` });

  // 名前を変えて保存 → 1つ前（メニュー）に戻る
  await page.locator(".ob-input").fill("ソラ");
  await page.getByRole("button", { name: "この名前にする" }).click();
  await expect(page.locator('[data-screen="menu"]')).toBeVisible();

  // メニューを閉じて home の自分の名前が変わっている
  await page.locator(".menu-close").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });
  await expect(page.locator(".me-name")).toHaveText("ソラ");

  // ポイント履歴の飛行の行も「ソラ」になっている（nameOf 経由で過去の行も変わる）
  await page.locator(".stats-btn").click();
  await page.waitForSelector(".stats-screen", { timeout: 5_000 });
  await page.locator('.stats-tab[data-screen="stats-history"]').click();
  await page.waitForSelector(".history-list", { timeout: 5_000 });
  await expect(page.locator(".history-who").first()).toContainText("ソラ");
  await expect(page.locator(".history-list")).not.toContainText("テスト");

  await ctx.close();
});
