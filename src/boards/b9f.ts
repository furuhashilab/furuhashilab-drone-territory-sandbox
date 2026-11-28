// B棟9階の盤面データ
// 値は poc/maplibre-game/index.html の PoC からそのまま写した。
// 外形座標は OpenStreetMap way 361859629 より（© OpenStreetMap contributors / ODbL）。
// 間取り・向きは仮レイアウト（12/1 のチーム決定会で確定予定）。
import type { Board } from "./types";

export const b9f: Board = {
  id: "b9f",
  totalCols: 22,
  totalRows: 11,
  rooms: [
    { id: "lab1",    label: "研究室A",    col: 0,  row: 0, cols: 6, rows: 5 },
    { id: "lab2",    label: "研究室B",    col: 6,  row: 0, cols: 6, rows: 5 },
    { id: "lab3",    label: "研究室C",    col: 12, row: 0, cols: 6, rows: 5 },
    { id: "meeting", label: "会議室",     col: 18, row: 0, cols: 4, rows: 5 },
    { id: "hall",    label: "廊下",       col: 0,  row: 5, cols: 22, rows: 2 },
    { id: "server",  label: "サーバー室", col: 0,  row: 7, cols: 4, rows: 4 },
    { id: "drone",   label: "ドローン室", col: 4,  row: 7, cols: 8, rows: 4 },
    { id: "lounge",  label: "ラウンジ",   col: 12, row: 7, cols: 6, rows: 4 },
    { id: "storage", label: "倉庫",       col: 18, row: 7, cols: 4, rows: 4 },
  ],
  bases: {
    A: ["5,0", "6,0"],
    B: ["5,21", "6,21"],
  },
  footprint: {
    north: [139.4029451, 35.5665866],
    east:  [139.4031858, 35.5663429],
    west:  [139.4027488, 35.5664583],
  },
};
