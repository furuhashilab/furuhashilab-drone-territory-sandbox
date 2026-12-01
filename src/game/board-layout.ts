// マスの並び（行と列）。盤面 b9f の部屋定義から導出する。
//
// b9f は部屋ごとに行・列（row/col/rows/cols）を持っているので、
// 緯度経度から計算し直す必要はない。ここでは「元の行と列をそのまま使う」。
// （デモ 12/4 までは地図を使わず、この並びだけでマス目を描く。
//  B の盤面と A の現況シートの小さなマス目の両方がこれを使う。）
//
// 緯度経度はこのファイルに入れない（CLAUDE.md：飛行座標を入れない）。
// マスの ID と隣接は engine 側と同じ "行,列" 文字列のまま。ここでは変えない。
import { b9f } from "../boards/b9f";
import { roomCells } from "../boards/types";
import type { CellKey } from "../boards/types";

export type CellLayout = {
  id: CellKey; // "行,列"
  row: number;
  col: number;
  room: string; // 部屋 ID
};

// 盤面に実在するマスだけを列挙する（部屋の中のマス）。
function build(): Record<CellKey, CellLayout> {
  const layout: Record<CellKey, CellLayout> = {};
  for (const room of b9f.rooms) {
    for (const key of roomCells(b9f, room.id)) {
      const [row, col] = key.split(",").map(Number);
      layout[key] = { id: key, row, col, room: room.id };
    }
  }
  return layout;
}

// マス ID → 並び情報（固定データ）。
export const BOARD_LAYOUT: Record<CellKey, CellLayout> = build();

// チーム ID → 基地（初期マス）のマス ID 一覧。
export const BASES_BY_TEAM: Record<string, CellKey[]> = b9f.bases;

const BASE_KEYS = new Set<CellKey>(Object.values(b9f.bases).flat());

/** すべてのマスの並びを配列で返す（描画用）。 */
export function allCells(): CellLayout[] {
  return Object.values(BOARD_LAYOUT);
}

/** 部屋の表示名を引く。 */
export function roomName(roomId: string): string {
  return b9f.rooms.find((r) => r.id === roomId)?.label ?? roomId;
}

/** そのマスが基地（初期マス）かどうか。 */
export function isBase(key: CellKey): boolean {
  return BASE_KEYS.has(key);
}
