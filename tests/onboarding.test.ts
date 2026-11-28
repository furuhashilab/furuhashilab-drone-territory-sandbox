// オンボーディングの「言葉づかい」を決める純粋関数のテスト。
// 現況の言葉（リード／同点／まだ動きなし）と、人数倍率の表示を確かめる。
import { beforeEach, describe, expect, it } from "vitest";
import {
  statusHeadline,
  statusDetail,
  teamMultiplierLabel,
  headcountsOf,
  initialOf,
} from "../src/ui/onboarding/model";
import { getBoardSummary } from "../src/game/summary";
import type { GameState } from "../src/game/engine";
import type { BoardSummary } from "../src/game/summary";
import { addMember, reset } from "../src/store/me";

// 最小限の BoardSummary を組み立てる（grid は言葉の判定に使わないので空でよい）。
function summary(partial: Partial<BoardSummary>): BoardSummary {
  return {
    cells: { A: 0, B: 0 },
    lead: "draw",
    leadDiff: 0,
    members: { A: 0, B: 0 },
    seasonDaysLeft: 4,
    grid: [],
    ...partial,
  };
}

// getBoardSummary に渡す最小の GameState（cellCount だけ使う）。
function makeState(cellCount: Record<string, number>): GameState {
  return {
    cells: {},
    points: {},
    cellCount,
    capturedRooms: {},
    history: [],
    invalidMoves: [],
    memberStats: {},
    // #54 で GameState に追加された必須フィールド。この言葉テストは cellCount しか
    // 使わないため空でよい（追従マージで両方の変更を残すために足す）。
    perLog: {},
  };
}

beforeEach(() => reset());

describe("現況の言葉", () => {
  it("誰もいなければ「まだ動きはありません」", () => {
    const s = summary({ members: { A: 0, B: 0 }, cells: { A: 2, B: 2 }, lead: "draw" });
    expect(statusHeadline(s)).toBe("まだ動きはありません");
    expect(statusDetail(s)).toBe("まだ動きはありません");
  });

  it("人がいて同数なら「いまは同点」", () => {
    const s = summary({ members: { A: 2, B: 2 }, cells: { A: 5, B: 5 }, lead: "draw" });
    expect(statusHeadline(s)).toBe("いまは同点");
    expect(statusDetail(s)).toBe("いまは同点");
  });

  it("リードしているチームを出す", () => {
    const s = summary({ members: { A: 2, B: 1 }, cells: { A: 8, B: 5 }, lead: "A", leadDiff: 3 });
    expect(statusHeadline(s)).toBe("Team A がリード");
    expect(statusDetail(s)).toBe("Team A が 3マス リード");
  });
});

describe("人数倍率の表示", () => {
  it("3人対4人なら少ない方に ×4/3、多い方は出さない", () => {
    const hc = { A: 3, B: 4 };
    expect(teamMultiplierLabel(hc, "A")).toBe("×4/3");
    expect(teamMultiplierLabel(hc, "B")).toBeNull();
  });

  it("同人数なら出さない", () => {
    const hc = { A: 3, B: 3 };
    expect(teamMultiplierLabel(hc, "A")).toBeNull();
    expect(teamMultiplierLabel(hc, "B")).toBeNull();
  });
});

describe("現況の言葉が getBoardSummary の結果と合う", () => {
  it("人数と倍率が listMembers と一致する", () => {
    addMember("A", "a1");
    addMember("A", "a2");
    addMember("A", "a3");
    addMember("B", "b1");
    addMember("B", "b2");
    addMember("B", "b3");
    addMember("B", "b4");
    const s = getBoardSummary(makeState({ A: 8, B: 5 }), { now: new Date("2026-12-27T00:00:00+09:00") });
    expect(s.members).toEqual({ A: 3, B: 4 });
    expect(statusHeadline(s)).toBe("Team A がリード");
    // 少ない A に倍率、多い B は出さない
    expect(teamMultiplierLabel(headcountsOf(s), "A")).toBe("×4/3");
    expect(teamMultiplierLabel(headcountsOf(s), "B")).toBeNull();
  });
});

describe("頭文字", () => {
  it("1文字目を取る。空なら ?", () => {
    expect(initialOf("ソラ")).toBe("ソ");
    expect(initialOf("  ")).toBe("?");
    expect(initialOf("")).toBe("?");
  });
});
