// 現況の集計（src/game/summary.ts）のテスト
import { beforeEach, describe, expect, it } from "vitest";
import { getBoardSummary } from "../src/game/summary";
import type { GameState } from "../src/game/engine";
import { allCells } from "../src/game/board-layout";
import { addMember, reset } from "../src/store/me";

beforeEach(() => reset());

// cellCount / cells だけ指定した最小の GameState を作る
function makeState(cellCount: Record<string, number>, cells: GameState["cells"] = {}): GameState {
  return {
    cells,
    points: {},
    cellCount,
    capturedRooms: {},
    history: [],
    invalidMoves: [],
    memberStats: {},
    perLog: {},
  };
}

describe("getBoardSummary", () => {
  it("各チームのマス数を state.cellCount から取る", () => {
    const s = getBoardSummary(makeState({ A: 3, B: 1 }), { now: new Date("2026-11-01T00:00:00Z") });
    expect(s.cells).toEqual({ A: 3, B: 1 });
  });

  it("マス数が多い方がリード、その差も出す", () => {
    const s = getBoardSummary(makeState({ A: 3, B: 1 }), { now: new Date("2026-11-01T00:00:00Z") });
    expect(s.lead).toBe("A");
    expect(s.leadDiff).toBe(2);
  });

  it("同数なら引き分け（差 0）", () => {
    const s = getBoardSummary(makeState({ A: 2, B: 2 }), { now: new Date("2026-11-01T00:00:00Z") });
    expect(s.lead).toBe("draw");
    expect(s.leadDiff).toBe(0);
  });

  it("B が多ければ B がリード", () => {
    const s = getBoardSummary(makeState({ A: 1, B: 4 }), { now: new Date("2026-11-01T00:00:00Z") });
    expect(s.lead).toBe("B");
    expect(s.leadDiff).toBe(3);
  });

  it("各チームの人数を listMembers から取る", () => {
    addMember("A", "a1");
    addMember("A", "a2");
    addMember("B", "b1");
    const s = getBoardSummary(makeState({ A: 0, B: 0 }), { now: new Date("2026-11-01T00:00:00Z") });
    expect(s.members).toEqual({ A: 2, B: 1 });
  });

  it("シーズン残り日数：終了後は 0", () => {
    const s = getBoardSummary(makeState({ A: 0, B: 0 }), { now: new Date("2027-01-01T00:00:00Z") });
    expect(s.seasonDaysLeft).toBe(0);
  });

  it("グリッドは全マス分あり、基地には isBase が付く", () => {
    const s = getBoardSummary(makeState({ A: 0, B: 0 }), { now: new Date("2026-11-01T00:00:00Z") });
    expect(s.grid.length).toBe(allCells().length);
    const base = s.grid.find((c) => c.id === "5,0");
    expect(base?.isBase).toBe(true);
  });

  it("owner はそのまま A / B / null（なし）で返す", () => {
    const cells: GameState["cells"] = {
      "5,0": { owner: "A", taken_by: null, taken_at: null },
      "5,21": { owner: "B", taken_by: null, taken_at: null },
    };
    const s = getBoardSummary(makeState({ A: 1, B: 1 }, cells), { now: new Date("2026-11-01T00:00:00Z") });
    expect(s.grid.find((c) => c.id === "5,0")?.owner).toBe("A");
    expect(s.grid.find((c) => c.id === "5,21")?.owner).toBe("B");
    expect(s.grid.find((c) => c.id === "0,0")?.owner).toBeNull();
  });
});
