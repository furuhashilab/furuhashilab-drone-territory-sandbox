// 盤面の型定義
export type Room = {
  id: string;
  label: string;
  col: number;  // 左端の列（0始まり）
  row: number;  // 上端の行（0始まり）
  cols: number; // 幅
  rows: number; // 高さ
};

// マスのキー形式は "行,列"（例："5,0"）
export type CellKey = string;

export type Board = {
  id: string;
  totalCols: number;
  totalRows: number;
  rooms: Room[];
  // チームID → 基地のマスキー一覧
  bases: Record<string, CellKey[]>;
  // 地図表示用の地理座標（OpenStreetMap way 361859629 より）
  footprint: {
    north: [number, number]; // [lng, lat]
    east: [number, number];
    west: [number, number];
  };
};

/** マスが盤面に存在するか確認する */
export function cellExists(board: Board, key: CellKey): boolean {
  const [r, c] = key.split(",").map(Number);
  return board.rooms.some(
    (room) =>
      r >= room.row && r < room.row + room.rows &&
      c >= room.col && c < room.col + room.cols,
  );
}

/** マスが所属する部屋を返す（存在しない場合は null） */
export function cellRoom(board: Board, key: CellKey): Room | null {
  const [r, c] = key.split(",").map(Number);
  return board.rooms.find(
    (room) =>
      r >= room.row && r < room.row + room.rows &&
      c >= room.col && c < room.col + room.cols,
  ) ?? null;
}

/** ある部屋に属する全てのマスキーを返す */
export function roomCells(board: Board, roomId: string): CellKey[] {
  const room = board.rooms.find((r) => r.id === roomId);
  if (!room) return [];
  const keys: CellKey[] = [];
  for (let r = room.row; r < room.row + room.rows; r++) {
    for (let c = room.col; c < room.col + room.cols; c++) {
      keys.push(`${r},${c}`);
    }
  }
  return keys;
}

/** マスのキーを生成する */
export function cellKey(row: number, col: number): CellKey {
  return `${row},${col}`;
}
