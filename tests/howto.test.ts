// @vitest-environment happy-dom
// 遊び方（howto）画面のテスト。
// - カードに rules の数字が出ること（rules を変えると表示も変わること）
// - ルーターの遷移：盤面 → howto → 戻る、メニュー → howto → 戻る
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as howto from "../src/ui/screens/howto";
import * as menu from "../src/ui/screens/menu";
import { buildHowtoCards } from "../src/ui/screens/howto";
import { HomeScreen } from "../src/ui/home";
import { LocalStore } from "../src/store/local";
import { b9f } from "../src/boards/b9f";
import { DEFAULT_RULES } from "../src/game/rules";
import type { Rules } from "../src/game/rules";
import { reset, joinTeam, setDisplayName } from "../src/store/me";

beforeEach(() => {
  reset();
  localStorage.clear();
  document.body.innerHTML = "";
});

describe("遊び方カード（数字は rules から）", () => {
  it("rules の数字が出る", () => {
    const cards = buildHowtoCards(DEFAULT_RULES);
    const text = cards.textContent ?? "";
    expect(text).toContain(`${DEFAULT_RULES.pointsPerMinute}`);
    expect(text).toContain(`${DEFAULT_RULES.dailyCapMinutes}`);
    expect(text).toContain(`${DEFAULT_RULES.costNeutral}`);
    expect(text).toContain(`${DEFAULT_RULES.costSteal}`);
    expect(text).toContain(`${DEFAULT_RULES.roomBonus}`);
    expect(text).toContain(`${DEFAULT_RULES.shieldCost}`);
    expect(text).toContain(`${DEFAULT_RULES.missileCost}`);
  });

  it("rules を変えると表示も変わる", () => {
    // 値をすべて別の数にして、画面の数字が追従することを確かめる（画面に直書きしていない保証）。
    const custom: Rules = {
      ...DEFAULT_RULES,
      pointsPerMinute: 3,
      dailyCapMinutes: 45,
      costNeutral: 7,
      costSteal: 13,
      roomBonus: 21,
      shieldCost: 33,
      missileCost: 29,
    };
    const text = buildHowtoCards(custom).textContent ?? "";
    expect(text).toContain("3");
    expect(text).toContain("45");
    expect(text).toContain("13");
    expect(text).toContain("21");
    expect(text).toContain("33");
    expect(text).toContain("29");
    // 既定値は出ない（例：相手マス 10pt は使っていない）
    expect(text).not.toContain("10pt");
  });

  it("盾の見本は、無傷・ひび・なしの3つ", () => {
    const cards = buildHowtoCards(DEFAULT_RULES);
    expect(cards.querySelectorAll(".howto-shield-item").length).toBe(3);
    // 無傷は盾あり、ひびは cracked、なしは盾なし
    expect(cards.querySelectorAll(".grid-shield").length).toBe(2);
    expect(cards.querySelectorAll(".grid-shield.cracked").length).toBe(1);
  });
});

describe("メニュー → howto → 戻る", () => {
  it("メニューの「遊び方」で howto へ、howto の✕で1つ前へ戻る", async () => {
    joinTeam("A");
    setDisplayName("ぼく");
    const navigate = vi.fn();
    const back = vi.fn();
    const ctx = { navigate, back };

    const root = document.createElement("div");
    document.body.appendChild(root);

    // メニューの一番上の「遊び方」を押すと howto へ
    await menu.mount(root, ctx);
    const entry = root.querySelector(".howto-entry") as HTMLButtonElement;
    expect(entry).toBeTruthy();
    entry.click();
    expect(navigate).toHaveBeenCalledWith("howto");
    menu.unmount();

    // howto の✕で1つ前（メニュー）へ戻る
    await howto.mount(root, ctx);
    const close = root.querySelector(".howto-close") as HTMLButtonElement;
    close.click();
    expect(back).toHaveBeenCalled();
    howto.unmount();
  });

  it("メニューから「現在のルールの表」と遊び方の地の文は消えている", async () => {
    joinTeam("A");
    setDisplayName("ぼく");
    const root = document.createElement("div");
    document.body.appendChild(root);
    await menu.mount(root, { navigate: () => {}, back: () => {} });
    expect(root.querySelector(".rules-table")).toBeNull();
    expect(root.textContent).not.toContain("現在のルール");
    // DJI ログの場所とデモは残る
    expect(root.textContent).toContain("DJI Fly");
    expect(root.textContent).toContain("この端末のデモ");
    menu.unmount();
  });
});

describe("盤面 → howto → 戻る", () => {
  it("盤面の帯の「? 遊び方」で howto を開ける", async () => {
    joinTeam("A");
    setDisplayName("ぼく");
    const store = new LocalStore();
    const me = await store.me();
    const { season, teams, members } = await store.loadSeason();
    const openHowto = vi.fn();
    const home = new HomeScreen(store, b9f, season, teams, members, me!, season.rules, {
      openRegister: () => {},
      openStats: () => {},
      openMenu: () => {},
      openHowto,
    });
    const btn = home.element.querySelector(".howto-btn") as HTMLButtonElement;
    expect(btn).toBeTruthy();
    btn.click();
    expect(openHowto).toHaveBeenCalled();
    home.destroy();
  });
});
