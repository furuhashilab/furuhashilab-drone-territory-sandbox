// 登録・操作の前の判定（architecture.md 8.4）
// エンジンと同じ規則を使う（規則を二重に書かない）。
import type { Board, CellKey } from "../boards/types";
import { cellExists } from "../boards/types";
import type { Rules } from "./rules";
import type { LogEvent, MoveEvent, Season, Team, GameState, MemberJoin, MissileCheck, ShieldCheck } from "./engine";
import { replay, neighbors, jstDate, calcEarnedPoints, calcCellCost, calcRemainingCapMinutes, calcTeamMultiplier, headcountsForLog, isBeforeJoin, shieldOf, checkMissile, checkShield } from "./engine";
import type { FlightRecord } from "../flightlog/types";

// ログ登録の事前チェック結果
export type LogPrecheck = {
  canRegister: boolean;
  reason?: "duplicate" | "overlap" | "outside_season" | "before_join" | "invalid_duration";
  duplicateInfo?: { registered_at: string; user_id: string };
  overlapInfo?: { started_at: string; ended_at: string };
  earnedPoints: number;        // 入るポイント（0 の場合もある）
  countedMinutes: number;      // 数えた分数
  dailyCapApplied: boolean;    // 上限で削られた
  remainingCapMinutes: number; // 今日の残り枠
  outsideSeason: boolean;
  beforeJoin: boolean;         // チームに参加する前の飛行（参加日の0時JSTより前）→ 0pt
  multiplierNum: number;       // 人数補正の分子（表示用。engine と同じ値）
  multiplierDen: number;       // 人数補正の分母
};

// マス取得の事前チェック結果
export type CellPrecheck = {
  canClaim: boolean;
  // shielded＝シールドがあるので普通には奪えない（ミサイルでのみ傷を付けられる）
  reason?: "not_found" | "base" | "own" | "shielded" | "not_adjacent" | "insufficient_points";
  owner: string | null;
  takenBy: string | null;
  takenAt: string | null;
  cost: number;
  shortfall: number; // 不足ポイント（0 なら取れる）
};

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
  members: MemberJoin[] = [],
): LogPrecheck {
  const { started_at, ended_at, duration_sec, file_sha256 } = record;

  // 人数補正は engine と同じ数え方（headcountsForLog）を使う。人数の数え方を二重に書かない。
  // 飛んだ時刻（started_at）の人数で数え、登録する本人は必ず含める。
  // created_at はまだ無い（登録前）ので started_at で代用する。既定は "flight_time" なので
  // この代用は使われない（"registration" に切り替えたときだけの概算で、確定値は登録後の replay が出す）。
  const previewLog = { started_at, created_at: started_at, user_id: userId, team_id: teamId };
  const headcounts = headcountsForLog(previewLog, teams, members, rules.multiplierBasis);
  const [multiplierNum, multiplierDen] = calcTeamMultiplier(headcounts, teamId);

  // チームに参加する前の飛行か（参加日の0時JSTより前）。engine と同じ isBeforeJoin を使う。
  // 設定（rules.countPreJoinFlights）で「参加前も数える」に戻せる。
  const beforeJoin = !rules.countPreJoinFlights && isBeforeJoin(started_at, userId, members);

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
      beforeJoin: false,
      multiplierNum,
      multiplierDen,
    };
  }

  // 時間帯の重なりチェック（同じ user_id で、無効でないログ）
  const myLogs = activeLogs.filter((l) => l.user_id === userId);
  const overlap = myLogs.find((l) => {
    // [started_at, ended_at) が1秒でも重なるか（端がちょうど同じなら可）
    return Date.parse(started_at) < Date.parse(l.ended_at) &&
           Date.parse(ended_at) > Date.parse(l.started_at);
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
      beforeJoin: false,
      multiplierNum,
      multiplierDen,
    };
  }

  // シーズン期間外（タイムゾーンが混在しても正確に比較するため Date.parse を使う）
  const outsideSeason =
    Date.parse(started_at) < Date.parse(season.starts_at) ||
    Date.parse(started_at) >= Date.parse(season.ends_at);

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
      beforeJoin,
      multiplierNum,
      multiplierDen,
    };
  }

  // シーズン期間外・参加前は登録をブロックする（理由を invalids に出す）。
  // engine 側では「保険」として 0pt のまま記録を残す（replay）ので、ここで弾いても
  // 盤面のポイントは二重に増えない。期間外→参加前の順で理由を1つ返す。
  if (outsideSeason) {
    return {
      canRegister: false,
      reason: "outside_season",
      earnedPoints: 0,
      countedMinutes: 0,
      dailyCapApplied: false,
      remainingCapMinutes: 0,
      outsideSeason,
      beforeJoin,
      multiplierNum,
      multiplierDen,
    };
  }
  if (beforeJoin) {
    return {
      canRegister: false,
      reason: "before_join",
      earnedPoints: 0,
      countedMinutes: 0,
      dailyCapApplied: false,
      remainingCapMinutes: 0,
      outsideSeason,
      beforeJoin,
      multiplierNum,
      multiplierDen,
    };
  }

  // 今日の残り枠を計算（engine.ts と同じ累積方式で計算するため calcRemainingCapMinutes を使う）
  const today = jstDate(started_at);
  const myLogsToday = myLogs
    .filter((l) => jstDate(l.started_at) === today)
    .sort((a, b) => {
      // created_at 順にソートして engine と同じ順序で処理する
      const ta = Date.parse(a.created_at), tb = Date.parse(b.created_at);
      if (ta !== tb) return ta - tb;
      return a.id < b.id ? -1 : 1;
    });
  const remainingCapMinutes = calcRemainingCapMinutes(myLogsToday, rules);

  // ここまで来たら期間内・参加後なので、飛行時間と上限だけで数える。
  const flightMinutes = Math.floor(duration_sec / 60);
  const countedMinutes = Math.min(flightMinutes, remainingCapMinutes);
  const dailyCapApplied = flightMinutes > remainingCapMinutes;

  const earnedPoints = calcEarnedPoints(countedMinutes, rules, multiplierNum, multiplierDen);

  void currentState; // 将来のチェックに使う

  return {
    canRegister: true,
    earnedPoints,
    countedMinutes,
    dailyCapApplied,
    remainingCapMinutes,
    outsideSeason,
    beforeJoin,
    multiplierNum,
    multiplierDen,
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

  // シールドのある相手マスは普通には奪えない（engine の claim 判定と同じ）。
  // 傷を付けられるのはミサイルだけ（precheckMissile を使う）。
  if (shieldOf(cell) !== "none") {
    return {
      canClaim: false,
      reason: "shielded",
      owner,
      takenBy: cell?.taken_by ?? null,
      takenAt: cell?.taken_at ?? null,
      cost: calcCellCost(owner, rules),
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

  const cost = calcCellCost(owner, rules);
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

/**
 * ミサイルの事前チェック。判定は engine の checkMissile に任せ、ここは現在の GameState を
 * 渡して呼ぶだけ（ルールの二重化をしない）。画面はこの結果でボタンと確認文言を作る。
 */
export function precheckMissile(
  board: Board,
  rules: Rules,
  key: CellKey,
  teamId: string,
  state: GameState,
): MissileCheck {
  return checkMissile(board, rules, key, teamId, state.cells, state.points[teamId] ?? 0);
}

/** シールドの事前チェック。判定は engine の checkShield に任せる。 */
export function precheckShield(
  board: Board,
  rules: Rules,
  key: CellKey,
  teamId: string,
  state: GameState,
): ShieldCheck {
  return checkShield(board, rules, key, teamId, state.cells, state.points[teamId] ?? 0);
}

// precheck 用に現在の GameState を計算する便利関数
export function computeState(
  board: Board,
  season: Season,
  teams: Team[],
  logs: LogEvent[],
  moves: MoveEvent[],
  members: MemberJoin[] = [],
): GameState {
  return replay(board, season, teams, logs, moves, members);
}
