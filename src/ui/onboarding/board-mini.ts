// 現況シート用の、小さな盤面のマス目。
// B が作っている盤面の部品（grid-board.ts / MapLibre）は使わず、見るだけの軽い絵として
// ここで小さく描く。地図ライブラリは使わない（CLAUDE.md・指示どおり）。
// マスの行・列・持ち主は getBoardSummary の結果（summary.grid）をそのまま使う。
import { el } from "./dom";
import { b9f } from "../../boards/b9f";
import type { BoardSummary } from "../../game/summary";

/** 現況の grid から、チーム色で塗った小さなマス目を作る。 */
export function buildMiniBoard(summary: BoardSummary): HTMLElement {
  const cols = b9f.totalCols;
  const rows = b9f.totalRows;

  const board = el("div", { class: "ob-mini-board", "aria-hidden": "true" });
  board.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  board.style.gridTemplateRows = `repeat(${rows}, 1fr)`;

  for (const cell of summary.grid) {
    const owner = cell.owner; // "A" | "B" | null
    const classes = ["ob-mini-cell"];
    if (owner === "A") classes.push("is-a");
    else if (owner === "B") classes.push("is-b");
    if (cell.isBase) classes.push("is-base");
    const div = el("div", { class: classes.join(" ") });
    // CSS グリッドは 1 始まり。行・列は盤面データの値をそのまま置く。
    div.style.gridColumn = String(cell.col + 1);
    div.style.gridRow = String(cell.row + 1);
    board.append(div);
  }
  return board;
}
