// ルーターの純粋な判定（起動時の行き先・ハッシュ解析）のテスト
import { beforeEach, describe, expect, it } from "vitest";
import { decideStartScreen, parseHash } from "../src/ui/router-core";
import { getMe, joinTeam, setDisplayName, reset } from "../src/store/me";

beforeEach(() => reset());

describe("起動時の行き先", () => {
  it("メンバー情報が無ければ intro", () => {
    expect(decideStartScreen(getMe())).toBe("intro");
  });

  it("チームだけ決めて名前がまだなら name", () => {
    joinTeam("A");
    expect(decideStartScreen(getMe())).toBe("name");
  });

  it("名前まで決まっていれば home", () => {
    joinTeam("A");
    setDisplayName("じぶん");
    expect(decideStartScreen(getMe())).toBe("home");
  });
});

describe("ハッシュ解析", () => {
  it("正しい画面 ID を取り出す", () => {
    expect(parseHash("#/home")).toBe("home");
    expect(parseHash("#/stats-me")).toBe("stats-me");
    expect(parseHash("#/intro")).toBe("intro");
  });

  it("空・不正なハッシュは null", () => {
    expect(parseHash("")).toBeNull();
    expect(parseHash("#/")).toBeNull();
    expect(parseHash("#/nope")).toBeNull();
  });
});
