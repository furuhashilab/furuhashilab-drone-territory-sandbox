// 現況の集計（読み取り専用）。
// A の現況シートの小さなマス目と、B の盤面の両方がこれを使う。
//
// ルールは engine.ts にあるものを呼ぶだけにする。
// 点数やコスト、マス数の計算をここで書き直さない（ルールの二重化はしない）。
import type { GameState, ShieldState } from "./engine";
import { shieldOf } from "./engine";
import { BOARD_LAYOUT, isBase } from "./board-layout";
import { listMembers } from "../store/me";
import type { TeamId } from "../store/me";
import { SEASON_ENDS_AT } from "../config/settings";

export type CellSummary = {
  id: string;
  row: number;
  col: number;
  room: string;
  owner: TeamId | null; // null = なし（空きマス）
  isBase: boolean;
  shield: ShieldState;  // none / full / cracked（盾の印に使う）
};

export type BoardSummary = {
  cells: { A: number; B: number }; // 各チームのマス数
  lead: TeamId | "draw"; // リードしているチーム（同数なら引き分け）
  leadDiff: number; // マス差（引き分けなら 0）
  members: { A: number; B: number }; // 各チームの人数
  seasonDaysLeft: number; // シーズン残り日数（今日を含めない切り上げ）
  grid: CellSummary[]; // マスごとの状態
};

/**
 * 現在の盤面から現況をまとめる。
 * マス数は engine が計算した state.cellCount をそのまま使う（数え直さない）。
 * now はテストのために差し込めるようにしてある（既定は現在時刻）。
 */
export function getBoardSummary(state: GameState, opts: { now?: Date } = {}): BoardSummary {
  const cellsA = state.cellCount.A ?? 0;
  const cellsB = state.cellCount.B ?? 0;
  const leadDiff = Math.abs(cellsA - cellsB);
  const lead: TeamId | "draw" = cellsA === cellsB ? "draw" : cellsA > cellsB ? "A" : "B";

  const members = { A: listMembers("A").length, B: listMembers("B").length };

  const now = opts.now ?? new Date();
  const end = new Date(SEASON_ENDS_AT);
  const msLeft = end.getTime() - now.getTime();
  const seasonDaysLeft = Math.max(0, Math.ceil(msLeft / (24 * 60 * 60 * 1000)));

  const grid: CellSummary[] = Object.values(BOARD_LAYOUT).map((c) => {
    const owner = (state.cells[c.id]?.owner ?? null) as TeamId | null;
    return { id: c.id, row: c.row, col: c.col, room: c.room, owner, isBase: isBase(c.id), shield: shieldOf(state.cells[c.id]) };
  });

  return {
    cells: { A: cellsA, B: cellsB },
    lead,
    leadDiff,
    members,
    seasonDaysLeft,
    grid,
  };
}
