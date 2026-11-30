// E2E: ファイル選択の不具合に対する画面の確かめ（Chromium と WebKit iPhone 15 の両方で実行）。
// 実際の飛行ログは使わず、合成の DJI ログ（make-dji-log）と、でたらめの小さなファイルで確かめる。
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { makeLog } from "../make-dji-log";

const ME_SEED = {
  selfId: "e2e-self",
  members: [{ member_id: "e2e-self", team: "A", display_name: "テスト", joined_at: "2026-01-01T00:00:00Z" }],
};

async function openRegister(page: Page): Promise<void> {
  await page.addInitScript((data) => {
    localStorage.setItem("drone-territory-me", JSON.stringify(data));
  }, ME_SEED);
  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 10_000 });
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-screen", { timeout: 5_000 });
}

// 合成 DJI ログ（version 14）を Playwright に渡せる形で作る。
function djiLog(name: string, opts: { startIso: string; productCode?: number; aircraftName?: string }) {
  const buf = makeLog({ version: 14, distanceRaw: 0.05, maxHeight: 5, ...opts });
  return { name, mimeType: "text/plain", buffer: Buffer.from(buf) };
}

// 末尾に数字が付いた管理用ファイルのまね（でたらめの小さなバイト列。シリアルらしい文字は入れない）。
function junkFile(name: string) {
  const junk = new Uint8Array(275);
  for (let i = 0; i < junk.length; i++) junk[i] = (i * 7) & 0xff;
  return { name, mimeType: "text/plain", buffer: Buffer.from(junk) };
}

test("飛行ログでないファイル → 分かりやすいエラーが出る（黙って終わらない）", async ({ page }) => {
  await openRegister(page);
  await page.locator("input.file-input").setInputFiles(junkFile("FlightRecord_2026-06-21_[09-13-35].txt_1601005"));
  const err = page.locator(".parse-error");
  await expect(err).toBeVisible({ timeout: 8_000 });
  await expect(err).toContainText("このファイルは飛行ログではありません");
  await expect(err).toContainText("].txt");
  // ファイル名は出るが、rich 画面には進まない
  await expect(err).toContainText("txt_1601005");
  await expect(page.locator(".reg-rich-body")).toHaveCount(0);
});

test("知らない機種コード（165）でも機体名で登録できる", async ({ page }) => {
  await openRegister(page);
  await page.locator("input.file-input").setInputFiles(
    djiLog("FlightRecord_lito.txt", { startIso: "2026-06-20T05:00:00.000Z", productCode: 165, aircraftName: "DJI Lito X1" }),
  );
  await page.waitForSelector(".reg-rich-body", { timeout: 10_000 });
  await expect(page.locator(".reg-header-text")).toContainText("DJI Lito X1");
  const btn = page.locator(".reg-register-btn");
  await expect(btn).toHaveText("登録する");
  await expect(btn).toBeEnabled();
});

test("複数選択で1本だけ不正 → 読めたログは候補、不正は『とばしました』に出る", async ({ page }) => {
  await openRegister(page);
  await page.locator("input.file-input").setInputFiles([
    djiLog("FlightRecord_ok.txt", { startIso: "2026-06-20T06:00:00.000Z" }),
    junkFile("FlightRecord_2026-06-21_[09-13-35].txt_1601005"),
  ]);
  await page.waitForSelector(".reg-rich-body", { timeout: 10_000 });
  // 読めたログは登録候補になる
  await expect(page.locator(".reg-register-btn")).toHaveText("登録する");
  // 読めなかった1本は一覧に出る
  const skipped = page.locator(".reg-skipped");
  await expect(skipped).toBeVisible();
  await expect(skipped).toContainText("1件は飛行ログではないため、とばしました");
  await expect(skipped).toContainText("txt_1601005");
});
