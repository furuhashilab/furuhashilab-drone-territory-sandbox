// マスの並び（src/game/board-layout.ts）のテスト
import { describe, expect, it } from "vitest";
import { BOARD_LAYOUT, allCells, isBase, roomName, BASES_BY_TEAM } from "../src/game/board-layout";
import { neighbors } from "../src/game/engine";
import { b9f } from "../src/boards/b9f";

describe("board-layout", () => {
  it("すべてのマスに行と列がある（ID と一致する）", () => {
    for (const cell of allCells()) {
      expect(Number.isInteger(cell.row)).toBe(true);
      expect(Number.isInteger(cell.col)).toBe(true);
      expect(cell.id).toBe(`${cell.row},${cell.col}`);
      expect(cell.room).toBeTruthy();
    }
  });

  it("同じ位置に2つのマスがない", () => {
    const positions = allCells().map((c) => `${c.row},${c.col}`);
    expect(new Set(positions).size).toBe(positions.length);
  });

  it("隣どうしのマスは、行と列でも隣になっている（差は片方の軸だけ1）", () => {
    for (const cell of allCells()) {
      for (const nb of neighbors(b9f, cell.id, 4)) {
        const n = BOARD_LAYOUT[nb];
        expect(n).toBeDefined();
        const dr = Math.abs(n.row - cell.row);
        const dc = Math.abs(n.col - cell.col);
        // 上下左右のどれか：片方の軸が1、もう片方が0
        expect(dr + dc).toBe(1);
      }
    }
  });

  it("基地（初期マス）を引ける", () => {
    expect(isBase("5,0")).toBe(true);
    expect(isBase("5,21")).toBe(true);
    expect(isBase("0,0")).toBe(false);
    expect(BASES_BY_TEAM.A).toContain("5,0");
    expect(BASES_BY_TEAM.B).toContain("5,21");
  });

  it("部屋の名前を引ける", () => {
    expect(roomName("hall")).toBe("廊下");
    expect(BOARD_LAYOUT["0,0"].room).toBe("lab1");
  });
});
