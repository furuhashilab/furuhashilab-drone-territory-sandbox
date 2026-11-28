// ルール設定の型と初期値（architecture.md 8.1）
// 未決定の値は「設定値」にしてある（16章）。決まったら値を変えるだけで済む。
import { MISSILE_COST, SHIELD_COST } from "../config/settings";

export type RoomBonusMode = "once_per_team_room" | "none" | "every_time";

export type Rules = {
  version: string;
  pointsPerMinute: number;    // 1
  dailyCapMinutes: number;    // 30
  startPoints: number;        // 25
  costNeutral: number;        // 5
  costSteal: number;          // 10
  roomBonus: number;          // 15
  roomBonusMode: RoomBonusMode;
  roomCompletionIgnoresBases: boolean;
  adjacency: 4 | 8;
  // アイテムの値段。値そのものは src/config/settings.ts（叩き台）が持ち、ここで取り込む。
  // engine・precheck・画面は season.rules.missileCost / shieldCost だけを見る。
  missileCost: number;        // 20（相手マスを中立に戻す／シールドを削る）
  shieldCost: number;         // 20（自分のマスを守る）
};

// v0.3 の B棟9階版の初期値（docs/game-rules.md v0.3、architecture.md 16章）
export const DEFAULT_RULES: Rules = {
  version: "v0.3-b9f",
  pointsPerMinute: 1,
  dailyCapMinutes: 30,
  startPoints: 25,
  costNeutral: 5,
  costSteal: 10,
  roomBonus: 15,
  roomBonusMode: "once_per_team_room",
  roomCompletionIgnoresBases: false,
  adjacency: 4,
  missileCost: MISSILE_COST,
  shieldCost: SHIELD_COST,
};
