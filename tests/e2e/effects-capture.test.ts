// 演出（ミサイル・シールド）の「途中のコマ」を PR 用に撮る。
// 開発フック __fxMissile / __fxShield で演出だけを再生し、進行中にスクリーンショットを撮る。
// 盤面やポイントは変えない（演出の確認用）。assert は置かない＝アプリが落ちない限り失敗しない。
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as path from "path";
import * as fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SS_DIR = path.resolve(__dirname, "screenshots");

// 演出の見た目を安定して撮るため Chromium だけで撮る。
test.skip(({ browserName }) => browserName !== "chromium", "演出のコマ撮りは Chromium のみ");

test.beforeAll(() => {
  fs.mkdirSync(SS_DIR, { recursive: true });
});

const ME_SEED = {
  selfId: "e2e-self",
  members: [{ member_id: "e2e-self", team: "A", display_name: "テスト", joined_at: "2026-01-01T00:00:00Z" }],
};
// 相手（B）が 5,11 を持ち、自分（A）が 5,10 を持つ状態にして、演出に色を付ける。
const GAME_SEED = {
  logs: [{ id: "lg-a", user_id: "e2e-self", team_id: "A", file_sha256: "fx", started_at: "2026-01-02T00:00:00Z", ended_at: "2026-01-02T00:30:00Z", duration_sec: 1800, created_at: "2026-01-02T00:00:00Z" }],
  moves: [
    { id: "s-b", user_id: "b-seed", team_id: "B", cell_key: "5,20", action: "claim", created_at: "2026-01-02T01:00:00Z" },
    { id: "s-a", user_id: "e2e-self", team_id: "A", cell_key: "5,1", action: "claim", created_at: "2026-01-02T02:00:00Z" },
  ],
};

async function openHome(page: Page): Promise<void> {
  await page.addInitScript((data) => {
    localStorage.setItem("drone-territory-me", JSON.stringify(data.me));
    localStorage.setItem("drone-territory-local", JSON.stringify(data.game));
  }, { me: ME_SEED, game: GAME_SEED });
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });
  await page.waitForFunction(() => typeof (window as Window & { __fxMissile?: unknown }).__fxMissile === "function", { timeout: 5_000 });
}

test("ミサイルの演出：弾道と着弾のコマ", async ({ browser }) => {
  // 演出を出すため reduced-motion はオフ。
  const ctx = await browser.newContext({ colorScheme: "light", reducedMotion: "no-preference", viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await openHome(page);

  // 演出を開始（await しないで、進行中に撮る）。基地から 5,20 へ。
  await page.evaluate(() => (window as unknown as { __fxMissile: (k: string, o?: string) => Promise<void> }).__fxMissile("5,20", "neutralized"));
  await page.waitForTimeout(260); // 弾道
  await page.screenshot({ path: `${SS_DIR}/fx_missile_fly.png` });
  await page.waitForTimeout(520); // 着弾
  await page.screenshot({ path: `${SS_DIR}/fx_missile_impact.png` });

  await ctx.close();
});

test("シールドの演出：ドームが立ち上がるコマ", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light", reducedMotion: "no-preference", viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await openHome(page);

  await page.evaluate(() => (window as unknown as { __fxShield: (k: string) => Promise<void> }).__fxShield("5,1"));
  await page.waitForTimeout(360);
  await page.screenshot({ path: `${SS_DIR}/fx_shield_rise.png` });

  await ctx.close();
});
