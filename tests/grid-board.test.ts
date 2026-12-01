// @vitest-environment happy-dom
// マス目盤面（GridBoard）の単体テスト。地図ライブラリや外部通信を使わないこと・
// 全マスが描かれること・取れるマスと基地が分かることを確かめる。
import { beforeEach, describe, expect, it } from "vitest";
import { GridBoard } from "../src/ui/grid-board";
import { replay } from "../src/game/engine";
import type { Team } from "../src/game/engine";
import { DEFAULT_RULES } from "../src/game/rules";
import { b9f } from "../src/boards/b9f";
import { allCells } from "../src/game/board-layout";
import { reset } from "../src/store/me";

const TEAMS: Team[] = [
  { id: "A", name: "Team A", color: "#378ADD" },
  { id: "B", name: "Team B", color: "#D85A30" },
];

const SEASON = {
  id: 1, name: "t", starts_at: "2026-01-01T00:00:00Z", ends_at: "2027-12-31T00:00:00Z",
  board_id: "b9f", rules: DEFAULT_RULES,
};

beforeEach(() => reset());

function makeBoard(): GridBoard {
  return new GridBoard(b9f, TEAMS, DEFAULT_RULES, { onCellClick: () => {}, onEmptyClick: () => {} });
}

describe("GridBoard", () => {
  it("全マスが描かれる", () => {
    const board = makeBoard();
    const cells = board.element.querySelectorAll(".grid-cell");
    expect(cells.length).toBe(allCells().length);
  });

  it("部屋ごとに1つずつ、読める大きさ（12px 以上）の部屋名が出る", () => {
    const board = makeBoard();
    const labels = board.element.querySelectorAll(".grid-room-label");
    expect(labels.length).toBe(b9f.rooms.length);
    for (const l of labels) {
      expect((l.textContent ?? "").length).toBeGreaterThan(0);
      const size = parseFloat((l as HTMLElement).style.fontSize);
      expect(size).toBeGreaterThanOrEqual(12);
    }
  });

  it("基地のマスには印がつく", () => {
    const board = makeBoard();
    const baseA = board.element.querySelector('.grid-cell[data-key="5,0"]');
    expect(baseA?.classList.contains("is-base")).toBe(true);
    expect(baseA?.querySelector(".grid-base-mark")).toBeTruthy();
  });

  it("取れるマスには claimable が付く（基地に隣接する空きマス）", () => {
    const state = replay(b9f, SEASON, TEAMS, [], []);
    const board = makeBoard();
    board.update(state, "A");
    // A は開始ポイント 25pt を持つので、基地 5,0 の隣 5,1 は取れる
    const cell = board.element.querySelector('.grid-cell[data-key="5,1"]');
    expect(cell?.classList.contains("claimable")).toBe(true);
    // 遠い空きマスは取れない
    const far = board.element.querySelector('.grid-cell[data-key="0,0"]');
    expect(far?.classList.contains("claimable")).toBe(false);
  });

  it("マスの大きさは 24px 以上で並ぶ", () => {
    const board = makeBoard();
    const cell = board.element.querySelector('.grid-cell[data-key="5,1"]') as HTMLElement;
    // happy-dom では実寸が 0 なので最小の 24px で並ぶ
    expect(parseFloat(cell.style.width)).toBeGreaterThanOrEqual(24);
  });
});
