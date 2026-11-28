// 登録・操作の前の判定（architecture.md 8.4）
// エンジンと同じ規則を使う（規則を二重に書かない）。
import type { Board, CellKey } from "../boards/types";
import { cellExists } from "../boards/types";
import type { Rules } from "./rules";
import type { LogEvent, MoveEvent, Season, Team, GameState } from "./engine";
import { replay } from "./engine";
import type { FlightRecord } from "../flightlog/types";

// ログ登録の事前チェック結果
export type LogPrecheck = {
  canRegister: boolean;
  reason?: "duplicate" | "overlap" | "outside_season" | "invalid_duration";
  duplicateInfo?: { registered_at: string; user_id: string };
  overlapInfo?: { started_at: string; ended_at: string };
  earnedPoints: number;        // 入るポイント（0 の場合もある）
  countedMinutes: number;      // 数えた分数
  dailyCapApplied: boolean;    // 上限で削られた
  remainingCapMinutes: number; // 今日の残り枠
  outsideSeason: boolean;
};

// マス取得の事前チェック結果
export type CellPrecheck = {
  canClaim: boolean;
  reason?: "not_found" | "base" | "own" | "not_adjacent" | "insufficient_points";
  owner: string | null;
  takenBy: string | null;
  takenAt: string | null;
  cost: number;
  shortfall: number; // 不足ポイント（0 なら取れる）
};

// 日本時間の日付文字列（"YYYY-MM-DD"）
function jstDate(isoStr: string): string {
  const d = new Date(isoStr);
  const jst = new Date(d.getTime() + 9 * 3600 * 1000);
  return jst.toISOString().slice(0, 10);
}

// 隣接するマスのキー一覧
function neighbors(board: Board, key: CellKey, adjacency: 4 | 8): CellKey[] {
  const [r, c] = key.split(",").map(Number);
  const deltas: [number, number][] =
    adjacency === 4
      ? [[-1, 0], [1, 0], [0, -1], [0, 1]]
      : [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  return deltas
    .map(([dr, dc]) => `${r + dr},${c + dc}` as CellKey)
    .filter((k) => cellExists(board, k));
}

/** ログ登録の事前チェック */
export function precheckLog(
  record: FlightRecord,
  userId: string,
  teamId: string,
  season: Season,
  teams: Team[],
  existingLogs: LogEvent[],
  currentState: GameState,
  rules: Rules,
): LogPrecheck {
  const { started_at, ended_at, duration_sec, file_sha256 } = record;

  // 無効化されていないログの中で重複チェック
  const activeLogs = existingLogs.filter((l) => !l.voided_at);

  // 同じファイルの登録済みチェック
  const dup = activeLogs.find((l) => l.file_sha256 === file_sha256);
  if (dup) {
    return {
      canRegister: false,
      reason: "duplicate",
      duplicateInfo: { registered_at: dup.created_at, user_id: dup.user_id },
      earnedPoints: 0,
      countedMinutes: 0,
      dailyCapApplied: false,
      remainingCapMinutes: 0,
      outsideSeason: false,
    };
  }

  // 時間帯の重なりチェック（同じ user_id で、無効でないログ）
  const myLogs = activeLogs.filter((l) => l.user_id === userId);
  const overlap = myLogs.find((l) => {
    // [started_at, ended_at) が1秒でも重なるか（端がちょうど同じなら可）
    return started_at < l.ended_at && ended_at > l.started_at;
  });
  if (overlap) {
    return {
      canRegister: false,
      reason: "overlap",
      overlapInfo: { started_at: overlap.started_at, ended_at: overlap.ended_at },
      earnedPoints: 0,
      countedMinutes: 0,
      dailyCapApplied: false,
      remainingCapMinutes: 0,
      outsideSeason: false,
    };
  }

  // シーズン期間外
  const outsideSeason =
    started_at < season.starts_at || started_at >= season.ends_at;

  // 飛行時間 0 以下
  if (duration_sec <= 0) {
    return {
      canRegister: false,
      reason: "invalid_duration",
      earnedPoints: 0,
      countedMinutes: 0,
      dailyCapApplied: false,
      remainingCapMinutes: 0,
      outsideSeason,
    };
  }

  // 今日の残り枠を計算
  const today = jstDate(started_at);
  const usedToday = myLogs
    .filter((l) => jstDate(l.started_at) === today)
    .reduce((acc, l) => acc + Math.min(Math.floor(l.duration_sec / 60), rules.dailyCapMinutes), 0);
  const remainingCapMinutes = Math.max(0, rules.dailyCapMinutes - usedToday);

  const flightMinutes = Math.floor(duration_sec / 60);
  const countedMinutes = outsideSeason ? 0 : Math.min(flightMinutes, remainingCapMinutes);
  const dailyCapApplied = !outsideSeason && flightMinutes > remainingCapMinutes;

  const team = teams.find((t) => t.id === teamId);
  const [num, den] = team ? [team.multiplier_num, team.multiplier_den] : [1, 1];
  const earnedPoints = Math.floor(countedMinutes * rules.pointsPerMinute * num / den);

  void currentState; // 将来のチェックに使う

  return {
    canRegister: true,
    earnedPoints,
    countedMinutes,
    dailyCapApplied,
    remainingCapMinutes,
    outsideSeason,
  };
}

/** マス取得の事前チェック */
export function precheckCell(
  board: Board,
  rules: Rules,
  key: CellKey,
  teamId: string,
  state: GameState,
): CellPrecheck {
  // マスが存在しない
  if (!cellExists(board, key)) {
    return {
      canClaim: false,
      reason: "not_found",
      owner: null,
      takenBy: null,
      takenAt: null,
      cost: 0,
      shortfall: 0,
    };
  }

  // 基地
  const isBase = Object.values(board.bases).flat().includes(key);
  if (isBase) {
    const cell = state.cells[key];
    return {
      canClaim: false,
      reason: "base",
      owner: cell?.owner ?? null,
      takenBy: cell?.taken_by ?? null,
      takenAt: cell?.taken_at ?? null,
      cost: 0,
      shortfall: 0,
    };
  }

  const cell = state.cells[key];
  const owner = cell?.owner ?? null;

  // 自チームのマス
  if (owner === teamId) {
    return {
      canClaim: false,
      reason: "own",
      owner,
      takenBy: cell?.taken_by ?? null,
      takenAt: cell?.taken_at ?? null,
      cost: 0,
      shortfall: 0,
    };
  }

  // 隣接チェック
  const adj = neighbors(board, key, rules.adjacency);
  const hasAdjacentOwn = adj.some((k) => state.cells[k]?.owner === teamId);
  if (!hasAdjacentOwn) {
    return {
      canClaim: false,
      reason: "not_adjacent",
      owner,
      takenBy: cell?.taken_by ?? null,
      takenAt: cell?.taken_at ?? null,
      cost: 0,
      shortfall: 0,
    };
  }

  const cost = owner === null ? rules.costNeutral : rules.costSteal;
  const teamPoints = state.points[teamId] ?? 0;
  const shortfall = Math.max(0, cost - teamPoints);

  return {
    canClaim: shortfall === 0,
    reason: shortfall > 0 ? "insufficient_points" : undefined,
    owner,
    takenBy: cell?.taken_by ?? null,
    takenAt: cell?.taken_at ?? null,
    cost,
    shortfall,
  };
}

// precheck 用に現在の GameState を計算する便利関数
export function computeState(
  board: Board,
  season: Season,
  teams: Team[],
  logs: LogEvent[],
  moves: MoveEvent[],
): GameState {
  return replay(board, season, teams, logs, moves);
}
