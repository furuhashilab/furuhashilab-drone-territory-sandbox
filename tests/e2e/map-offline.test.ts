// マス目盤面（地図なし）のテスト。
// 外部通信を全部止めても盤面が描かれマスが取れること、マスが 24px 以上で全体が収まること、
// 部屋名が重ならないことを確かめる。地図ライブラリ（canvas）は使わない。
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

async function blockExternalRequests(page: Page): Promise<void> {
  await page.route("**", (route) => {
    const url = route.request().url();
    if (url.startsWith("http://localhost") || url.startsWith("http://127.0.0.1")) return route.continue();
    return route.abort();
  });
}

// ログを登録してホームに戻る（登録画面経由）
async function registerAndReturn(page: Page): Promise<void> {
  await page.locator(".register-btn").click();
  await page.waitForSelector(".register-screen", { timeout: 5_000 });
  await page.locator("input.file-input").setInputFiles(FIXTURE);
  await page.waitForSelector(".reg-rich-body", { timeout: 10_000 });
  await page.locator(".reg-register-btn").click();
  await page.waitForSelector(".reg-go-home", { timeout: 10_000 });
  await page.locator(".reg-go-home").click();
  await page.waitForSelector(".home-screen", { timeout: 5_000 });
}

test("外部通信を全部止めても、マスが描かれて1つ取れる（ライトモード）", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light", ...REDUCED_MOTION_CONTEXT });
  const page = await ctx.newPage();
  await seedMember(page);
  await blockExternalRequests(page);

  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 15_000 });

  // マス目盤面が描かれている（canvas ではなく DOM のマス）
  await expect(page.locator(".grid-board-inner")).toBeVisible({ timeout: 10_000 });
  expect(await page.locator(".grid-cell").count()).toBeGreaterThan(0);

  await page.screenshot({ path: `${SS_DIR}/home_light_offline.png` });

  await registerAndReturn(page);

  // テストフックで取れるマス（5,1）をクリック
  await page.waitForFunction(
    () => typeof (window as Window & { __testClickCell?: (key: string) => void }).__testClickCell === "function",
    { timeout: 5_000 },
  );
  await page.evaluate(() => (window as unknown as { __testClickCell: (key: string) => void }).__testClickCell("5,1"));
  await page.waitForTimeout(400);

  const claimBtn = page.locator(".claim-btn:not([disabled])");
  await expect(claimBtn).toBeVisible({ timeout: 3_000 });

  await ctx.close();
});

test("外部通信を全部止めても盤面が描かれる（ダークモード）", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "dark", ...REDUCED_MOTION_CONTEXT });
  const page = await ctx.newPage();
  await seedMember(page);
  await blockExternalRequests(page);

  await page.goto("/");
  await page.waitForSelector(".home-screen", { timeout: 15_000 });
  await expect(page.locator(".grid-board-inner")).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: `${SS_DIR}/home_dark_offline.png` });
  await ctx.close();
});

test("iPhone 縦：盤面全体が画面に収まり、マスが 24px 以上", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light", ...REDUCED_MOTION_CONTEXT });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".grid-board-inner", { timeout: 15_000 });

  const cell = await page.locator(".grid-cell").first().boundingBox();
  expect(cell!.width).toBeGreaterThanOrEqual(24);

  // 盤面全体が画面の幅・高さに収まっている（収まるときはスクロールしない）
  const board = await page.locator(".grid-board").boundingBox();
  const inner = await page.locator(".grid-board-inner").boundingBox();
  expect(inner!.width).toBeLessThanOrEqual(board!.width + 1);
  expect(inner!.height).toBeLessThanOrEqual(board!.height + 1);

  await ctx.close();
});

test("PC 幅（1280px）：盤面全体が収まり、マスが 24px 以上", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light", reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".grid-board-inner", { timeout: 15_000 });

  const cell = await page.locator(".grid-cell").first().boundingBox();
  expect(cell!.width).toBeGreaterThanOrEqual(24);

  const board = await page.locator(".grid-board").boundingBox();
  const inner = await page.locator(".grid-board-inner").boundingBox();
  expect(inner!.width).toBeLessThanOrEqual(board!.width + 1);
  expect(inner!.height).toBeLessThanOrEqual(board!.height + 1);

  await page.screenshot({ path: `${SS_DIR}/home_pc_light.png` });
  await ctx.close();
});

test("部屋名が重ならない", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light", ...REDUCED_MOTION_CONTEXT });
  const page = await ctx.newPage();
  await seedMember(page);
  await page.goto("/");
  await page.waitForSelector(".grid-room-label", { timeout: 15_000 });

  const boxes = await page.locator(".grid-room-label").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
  expect(boxes.length).toBeGreaterThan(1);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      expect(overlap, `部屋名 ${i} と ${j} が重なっている`).toBe(false);
    }
  }
  await ctx.close();
});
