// E2E: 紹介ページ → チームを選ぶ → 名前を決める → ホーム の通しテスト。
// PR 添付用のスクリーンショット（intro / team / 現況シート / 確認シート / name）も撮る。
import { test, expect } from "@playwright/test";
import type { Page, BrowserContext } from "@playwright/test";
import * as path from "path";
import * as fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SS_DIR = path.resolve(__dirname, "screenshots");

// スクリーンショットはアニメーションが終わった状態で撮る。
const BASE_CONTEXT = {
  colorScheme: "dark" as const,
  reducedMotion: "reduce" as const,
  viewport: { width: 390, height: 844 },
};

const STORAGE_KEY = "drone-territory-me";

type SeedMember = { member_id: string; team: "A" | "B"; display_name: string; joined_at: string };

/** me.ts の localStorage を仕込む（members と selfId）。 */
async function seed(page: Page, members: SeedMember[], selfId: string | null): Promise<void> {
  await page.addInitScript(
    ([key, data]) => localStorage.setItem(key as string, data as string),
    [STORAGE_KEY, JSON.stringify({ selfId, members })] as const,
  );
}

function member(id: string, team: "A" | "B", name: string): SeedMember {
  return { member_id: id, team, display_name: name, joined_at: "2026-01-01T00:00:00Z" };
}

test.beforeAll(() => fs.mkdirSync(SS_DIR, { recursive: true }));

async function newCtx(browser: import("@playwright/test").Browser): Promise<BrowserContext> {
  return browser.newContext(BASE_CONTEXT);
}

test("intro → team → name → home までボタンでたどれる", async ({ browser }) => {
  const ctx = await newCtx(browser);
  const page = await ctx.newPage();
  await page.goto("/");

  // intro
  await expect(page.locator('[data-screen="intro"]')).toBeVisible();
  await page.screenshot({ path: `${SS_DIR}/onboarding_intro.png`, fullPage: true });
  await page.getByRole("button", { name: "はじめる", exact: true }).click();

  // team
  await expect(page.locator('[data-screen="team"]')).toBeVisible();
  await page.locator(".ob-team-card.a").click();
  await page.screenshot({ path: `${SS_DIR}/onboarding_team.png` });

  // 現況シートのスクリーンショット（開く動き＝画面内に出るのを待ってから撮る）
  await page.locator(".ob-status-bar").click();
  await expect(page.locator(".ob-status-sheet")).toBeInViewport();
  await page.screenshot({ path: `${SS_DIR}/onboarding_status.png` });
  await page.getByRole("button", { name: "チーム選びに戻る" }).click();

  // 参加 → 確認シート
  await page.getByRole("button", { name: "Team A で参加する", exact: true }).click();
  await expect(page.locator(".ob-confirm-sheet")).toBeInViewport();
  await page.screenshot({ path: `${SS_DIR}/onboarding_confirm.png` });
  await page.getByRole("button", { name: "参加する", exact: true }).click();

  // name
  await expect(page.locator('[data-screen="name"]')).toBeVisible();
  await page.locator(".ob-input").fill("ソラ");
  await page.screenshot({ path: `${SS_DIR}/onboarding_name.png` });
  await page.getByRole("button", { name: "この名前ではじめる" }).click();

  // home
  await expect(page.locator(".home-screen")).toBeVisible({ timeout: 10_000 });
  await ctx.close();
});

test("2回目に開くと home が開く", async ({ browser }) => {
  const ctx = await newCtx(browser);
  const page = await ctx.newPage();
  await seed(page, [member("self", "A", "テスト")], "self");
  await page.goto("/");
  await expect(page.locator(".home-screen")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-screen="intro"]')).toHaveCount(0);
  await ctx.close();
});

test("確認シートで「戻って選び直す」を押すとチームが保存されない", async ({ browser }) => {
  const ctx = await newCtx(browser);
  const page = await ctx.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "はじめる", exact: true }).click();
  await expect(page.locator('[data-screen="team"]')).toBeVisible();
  await page.locator(".ob-team-card.a").click();
  await page.getByRole("button", { name: "Team A で参加する", exact: true }).click();
  await page.getByRole("button", { name: "戻って選び直す" }).click();

  // まだ team 画面にいて、参加は保存されていない
  await expect(page.locator('[data-screen="team"]')).toBeVisible();
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  const parsed = raw ? (JSON.parse(raw) as { selfId: string | null }) : { selfId: null };
  expect(parsed.selfId).toBeNull();
  await ctx.close();
});

test("名前が空では進めない", async ({ browser }) => {
  const ctx = await newCtx(browser);
  const page = await ctx.newPage();
  // チームだけ決めた状態（名前未設定）で name に入る
  await seed(page, [member("self", "A", "")], "self");
  await page.goto("/#/name");
  await expect(page.locator('[data-screen="name"]')).toBeVisible();

  const submit = page.getByRole("button", { name: "この名前ではじめる" });
  // 空のときはボタンが無効化（ob-btn--disabled＝pointer-events:none）され、押せない＝進めない
  await expect(submit).toHaveClass(/ob-btn--disabled/);
  await expect(page.locator('[data-screen="name"]')).toBeVisible();
  await ctx.close();
});

test("同じチームに同じ名前があると進めない", async ({ browser }) => {
  const ctx = await newCtx(browser);
  const page = await ctx.newPage();
  // 既に A に「ソラ」がいる。自分も A に参加済みで名前未設定。
  await seed(page, [member("other", "A", "ソラ"), member("self", "A", "")], "self");
  await page.goto("/#/name");
  await expect(page.locator('[data-screen="name"]')).toBeVisible();

  await page.locator(".ob-input").fill("ソラ");
  await page.getByRole("button", { name: "この名前ではじめる" }).click();
  await expect(page.locator(".ob-field-hint.error")).toHaveText("同じ名前の人がいます");
  await expect(page.locator('[data-screen="name"]')).toBeVisible(); // 進まない
  await ctx.close();
});

test("3人対4人で少ない方に ×4/3 を出し、満員は選べない", async ({ browser }) => {
  const ctx = await newCtx(browser);
  const page = await ctx.newPage();
  await seed(
    page,
    [
      member("a1", "A", "a1"),
      member("a2", "A", "a2"),
      member("a3", "A", "a3"),
      member("b1", "B", "b1"),
      member("b2", "B", "b2"),
      member("b3", "B", "b3"),
      member("b4", "B", "b4"),
    ],
    null,
  );
  await page.goto("/#/team");
  await expect(page.locator('[data-screen="team"]')).toBeVisible();

  // 少ない A に倍率、満員の B は「満員」
  await expect(page.locator(".ob-team-card.a .ob-team-card-meta")).toContainText("×4/3");
  await expect(page.locator(".ob-team-card.b .ob-team-card-meta")).toContainText("満員");
  await ctx.close();
});

test("同人数のときは倍率を出さない", async ({ browser }) => {
  const ctx = await newCtx(browser);
  const page = await ctx.newPage();
  await seed(
    page,
    [member("a1", "A", "a1"), member("a2", "A", "a2"), member("b1", "B", "b1"), member("b2", "B", "b2")],
    null,
  );
  await page.goto("/#/team");
  await expect(page.locator('[data-screen="team"]')).toBeVisible();
  await expect(page.locator(".ob-team-card.a .ob-team-card-meta")).not.toContainText("×");
  await expect(page.locator(".ob-team-card.b .ob-team-card-meta")).not.toContainText("×");
  await ctx.close();
});
