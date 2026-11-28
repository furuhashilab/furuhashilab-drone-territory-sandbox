// ゲームエンジン（architecture.md 8.2）
// 純粋な関数だけ。画面にも保存先にも依存しない。
// replay(board, season, teams, logs, moves) → GameState
// 同じ入力からは必ず同じ結果になること。
import type { Board, CellKey } from "../boards/types";
import { cellExists, cellRoom, roomCells } from "../boards/types";
import type { Rules } from "./rules";

// ログ登録イベント（flight_logs テーブルの1行に対応）
export type LogEvent = {
  id: string;
  user_id: string;
  team_id: string;
  file_sha256: string;
  started_at: string;  // ISO 8601
  ended_at: string;    // ISO 8601
  duration_sec: number;
  created_at: string;  // サーバーの時刻（順序の基準）
  voided_at?: string;  // あれば無効
};

// 陣取り操作イベント（moves テーブルの1行に対応）
export type MoveEvent = {
  id: string;
  user_id: string;
  team_id: string;
  cell_key: CellKey;
  created_at: string;  // サーバーの時刻（順序の基準）
};

// シーズン（seasons テーブルの1行）
export type Season = {
  id: number;
  name: string;
  starts_at: string;
  ends_at: string;
  board_id: string;
  rules: Rules;
};

// チーム（teams テーブルの1行）
// 人数補正は固定値ではなく、ログ時点の人数から毎回計算する（calcTeamMultiplier）。
// そのため multiplier の固定値は持たない。
export type Team = {
  id: string;
  name: string;
  color: string;
};

// 人数補正の計算に使う最小限のメンバー情報（team_id と参加時刻だけ）。
// 参加時刻は「そのログを登録した時点で何人いたか」を数えるのに使う。
export type MemberJoin = {
  team_id: string;
  joined_at: string; // ISO 8601
};

// マスの状態
export type CellState = {
  owner: string | null;    // チームID または null（空きマス）
  taken_by: string | null; // 最後に取ったユーザーID
  taken_at: string | null; // 最後に取った時刻
};

// ポイント履歴の1件
// 画面（戦績：ポイント履歴）はこの1件から文言とアイコンを作る。
// ルール計算はすべて replay の中で終わらせ、画面側で点数を計算し直さない。
export type PointHistoryEntry = {
  user_id: string;     // 出来事を起こした人（初期マスは "" ＝人なし）
  team_id: string;
  when: string;        // created_at（初期マスはシーズン開始時刻）
  reason: "log" | "claim" | "room_bonus" | "base"; // base＝初期マス（開始ポイント）
  delta: number;       // 増減（正または負）
  note: string;        // 説明
  // --- 表示用の追加情報（省略可。履歴画面が文言・アイコンに使う） ---
  cellKey?: CellKey;   // claim：取った／奪ったマス
  roomLabel?: string;  // claim / room_bonus：部屋名
  stolen?: boolean;    // claim：相手のマスを奪ったか（空きマス取得なら false）
  victimTeam?: string; // claim(stolen)：奪った相手チームの ID
  minutes?: number;    // log：ポイントに数えた分数
};

// 無効になった操作の記録
export type InvalidMove = {
  move_id: string;
  reason: string;
};

// ゲームの状態（replay の返り値）
export type GameState = {
  cells: Record<CellKey, CellState>;
  points: Record<string, number>;    // チームID → ポイント
  cellCount: Record<string, number>; // チームID → マス数
  capturedRooms: Record<string, string | null>; // 部屋ID → 制圧したチームID（null=未制圧）
  history: PointHistoryEntry[];
  invalidMoves: InvalidMove[];
  // 人ごとの集計
  memberStats: Record<string, {
    countedMinutes: number;
    earnedPoints: number;
    claimedCells: number;
  }>;
  // ログ1件ごとの結果（戦績：自分の「最近のフライト」で上限表示に使う）。
  // キーは LogEvent.id。上限や倍率の判定はここ（engine）だけで行う。
  perLog: Record<string, {
    countedMinutes: number; // ポイントに数えた分数
    earnedPoints: number;   // そのログで入ったポイント
    capped: boolean;        // 1日の上限で飛行時間の一部が数えられなかったか
  }>;
};

// 日本時間の日付文字列（"YYYY-MM-DD"）を返す
export function jstDate(isoStr: string): string {
  const d = new Date(isoStr);
  // JST = UTC+9
  const jst = new Date(d.getTime() + 9 * 3600 * 1000);
  return jst.toISOString().slice(0, 10);
}

// 隣接するマスのキー一覧を返す（adjacency=4 or 8）
export function neighbors(board: Board, key: CellKey, adjacency: 4 | 8): CellKey[] {
  const [r, c] = key.split(",").map(Number);
  const deltas: [number, number][] =
    adjacency === 4
      ? [[-1, 0], [1, 0], [0, -1], [0, 1]]
      : [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  return deltas
    .map(([dr, dc]) => `${r + dr},${c + dc}` as CellKey)
    .filter((k) => cellExists(board, k));
}

// 部屋の制圧チェック：指定チームが部屋全体を持っているか
// roomCompletionIgnoresBases=true のときは基地を除いた全マスで判定
function checkRoomCapture(
  board: Board,
  rules: Rules,
  cells: Record<CellKey, CellState>,
  roomId: string,
  teamId: string,
): boolean {
  const allKeys = roomCells(board, roomId);
  const checkKeys = rules.roomCompletionIgnoresBases
    ? allKeys.filter((k) => !Object.values(board.bases).flat().includes(k))
    : allKeys;
  return checkKeys.length > 0 && checkKeys.every((k) => cells[k]?.owner === teamId);
}

/** 1件のログが稼ぐポイントを計算する。ログ1件ごとに切り捨て（architecture.md 8.2 ③） */
export function calcEarnedPoints(countedMinutes: number, rules: Rules, num: number, den: number): number {
  return Math.floor(countedMinutes * rules.pointsPerMinute * num / den);
}

/**
 * 人数差を埋める倍率を分数 [分子, 分母] で返す。engine 内の唯一の倍率源。
 * 倍率 = 多い方のチームの人数 / 自分のチームの人数。
 * - 同数なら 1（max === own）。
 * - 自分のチームが 0 人なら 1（ゼロ除算回避）。相手が 0 人でも、自分が多い側になるので 1。
 * 少ない人数のチームほど 1 件あたりのポイントが増え、人数差を埋める。
 * 端数の扱いは calcEarnedPoints 側（ログ1件ごとに切り捨て）に任せるため、
 * ここでは約分せずに分数のまま返す。
 */
export function calcTeamMultiplier(headcounts: Record<string, number>, teamId: string): [number, number] {
  const own = headcounts[teamId] ?? 0;
  if (own === 0) return [1, 1];
  const counts = Object.values(headcounts);
  const max = counts.length > 0 ? Math.max(...counts) : own;
  return [max, own];
}

/** マスを取るコストを返す（空きマスは costNeutral、相手マスは costSteal） */
export function calcCellCost(owner: string | null, rules: Rules): number {
  return owner === null ? rules.costNeutral : rules.costSteal;
}

/**
 * 今あるポイントで、空きマスをあと何マス取れるか（登録完了画面の「マス N つ分」用）。
 * これは取得の規則（コスト）を使う目安なので、画面で割り算を書かずにここに置く。
 */
export function maxNeutralClaims(points: number, rules: Rules): number {
  if (rules.costNeutral <= 0) return 0;
  return Math.max(0, Math.floor(points / rules.costNeutral));
}

/**
 * 今日の残り枠（分）を計算する。
 * logsToday: 同じユーザー・同じ日（JST）・無効でないログを created_at 順に並べたもの。
 * engine.ts の replay と同じ累積方式で計算する。
 */
export function calcRemainingCapMinutes(logsToday: LogEvent[], rules: Rules): number {
  let used = 0;
  for (const l of logsToday) {
    const rawSec = Number.isFinite(l.duration_sec) && l.duration_sec > 0 ? l.duration_sec : 0;
    const mins = Math.floor(rawSec / 60);
    used += Math.min(mins, Math.max(0, rules.dailyCapMinutes - used));
  }
  return Math.max(0, rules.dailyCapMinutes - used);
}

/**
 * 全イベントを時刻順に再生して盤面・ポイント・履歴を計算する。
 * architecture.md 8.2 の手順どおり。
 */
export function replay(
  board: Board,
  season: Season,
  teams: Team[],
  logs: LogEvent[],
  moves: MoveEvent[],
  members: MemberJoin[] = [],
): GameState {
  const rules = season.rules;

  // 初期状態
  const cells: Record<CellKey, CellState> = {};
  const points: Record<string, number> = {};
  const cellCount: Record<string, number> = {};
  const history: PointHistoryEntry[] = [];
  const invalidMoves: InvalidMove[] = [];
  // 部屋ごとに「チームが初めて制圧したかどうか」を記録
  const roomBonusAwarded: Record<string, Set<string>> = {};
  const capturedRooms: Record<string, string | null> = {};
  const memberStats: Record<string, { countedMinutes: number; earnedPoints: number; claimedCells: number }> = {};
  const perLog: Record<string, { countedMinutes: number; earnedPoints: number; capped: boolean }> = {};

  // 全マスを初期化
  for (const room of board.rooms) {
    for (let r = room.row; r < room.row + room.rows; r++) {
      for (let c = room.col; c < room.col + room.cols; c++) {
        const k: CellKey = `${r},${c}`;
        cells[k] = { owner: null, taken_by: null, taken_at: null };
      }
    }
    roomBonusAwarded[room.id] = new Set();
    capturedRooms[room.id] = null;
  }

  // 基地の初期所有権と開始ポイント
  for (const team of teams) {
    points[team.id] = rules.startPoints;
    cellCount[team.id] = 0;
    const baseCells = board.bases[team.id] ?? [];
    for (const k of baseCells) {
      cells[k] = { owner: team.id, taken_by: null, taken_at: null };
    }
    // 開始ポイントも履歴の1件にする（初期マス）。
    // こうすると「履歴の増減の合計 ＝ 今の残高」が成り立つ（戦績：ポイント履歴のテスト）。
    if (rules.startPoints !== 0) {
      history.push({
        user_id: "",
        team_id: team.id,
        when: season.starts_at,
        reason: "base",
        delta: rules.startPoints,
        note: "開始ポイント",
      });
    }
  }

  // セルカウントを更新する関数
  const updateCellCount = () => {
    for (const team of teams) cellCount[team.id] = 0;
    for (const state of Object.values(cells)) {
      if (state.owner) cellCount[state.owner] = (cellCount[state.owner] ?? 0) + 1;
    }
  };
  updateCellCount();

  // 人ごとの「その日の数えた分数」（キー：user_id + "_" + JST日付）
  const dailyMinutes: Record<string, number> = {};

  // ログ・操作を created_at 順に並べる（同時刻なら id 順）
  type LogTagged = { kind: "log"; event: LogEvent };
  type MoveTagged = { kind: "move"; event: MoveEvent };
  const tagged: (LogTagged | MoveTagged)[] = [
    ...logs.map((e) => ({ kind: "log" as const, event: e })),
    ...moves.map((e) => ({ kind: "move" as const, event: e })),
  ];
  tagged.sort((a, b) => {
    const ta = Date.parse(a.event.created_at), tb = Date.parse(b.event.created_at);
    if (ta !== tb) return ta - tb;
    return a.event.id < b.event.id ? -1 : 1;
  });

  // そのログを登録した時点（created_at）の各チームの人数を数える。
  // joined_at がその時刻以前のメンバーだけを数えるので、あとで人が増えても
  // 過去のログの人数（＝倍率）は変わらない。
  const headcountsAt = (isoTime: string): Record<string, number> => {
    const t = Date.parse(isoTime);
    const hc: Record<string, number> = {};
    for (const team of teams) hc[team.id] = 0;
    for (const m of members) {
      if (Date.parse(m.joined_at) <= t) hc[m.team_id] = (hc[m.team_id] ?? 0) + 1;
    }
    return hc;
  };

  for (const item of tagged) {
    if (item.kind === "log") {
      const log = item.event;

      // 無効化済みは飛ばす
      if (log.voided_at) continue;

      // シーズン期間外
      let countedMinutes = 0;
      let outsideSeason = false;
      if (Date.parse(log.started_at) < Date.parse(season.starts_at) ||
          Date.parse(log.started_at) >= Date.parse(season.ends_at)) {
        outsideSeason = true;
      }

      // 上限で飛行時間の一部が数えられなかったか（期間内のときだけ意味を持つ）
      let capped = false;
      if (!outsideSeason) {
        // 負・NaN は 0 分（ポイントが減らないようにする）
        const rawSec = Number.isFinite(log.duration_sec) && log.duration_sec > 0 ? log.duration_sec : 0;
        const flightMinutes = Math.floor(rawSec / 60);
        const dayKey = `${log.user_id}_${jstDate(log.started_at)}`;
        const usedToday = dailyMinutes[dayKey] ?? 0;
        const remainingCap = rules.dailyCapMinutes - usedToday;
        countedMinutes = Math.min(flightMinutes, Math.max(0, remainingCap));
        dailyMinutes[dayKey] = usedToday + countedMinutes;
        capped = flightMinutes > countedMinutes;
      }

      const [num, den] = calcTeamMultiplier(headcountsAt(log.created_at), log.team_id);
      const earned = calcEarnedPoints(countedMinutes, rules, num, den);
      points[log.team_id] = (points[log.team_id] ?? 0) + earned;

      if (!memberStats[log.user_id]) {
        memberStats[log.user_id] = { countedMinutes: 0, earnedPoints: 0, claimedCells: 0 };
      }
      memberStats[log.user_id].countedMinutes += countedMinutes;
      memberStats[log.user_id].earnedPoints += earned;
      perLog[log.id] = { countedMinutes, earnedPoints: earned, capped };

      history.push({
        user_id: log.user_id,
        team_id: log.team_id,
        when: log.created_at,
        reason: "log",
        delta: earned,
        minutes: countedMinutes,
        note: outsideSeason
          ? `シーズン期間外（${log.started_at}）`
          : `${countedMinutes}分 × ${rules.pointsPerMinute}pt × ${num}/${den}`,
      });

    } else {
      const move = item.event;
      const key = move.cell_key;

      // シーズン期間外
      if (Date.parse(move.created_at) < Date.parse(season.starts_at) ||
          Date.parse(move.created_at) >= Date.parse(season.ends_at)) {
        invalidMoves.push({ move_id: move.id, reason: "シーズン期間外" });
        continue;
      }

      // マスが存在しない
      if (!cellExists(board, key)) {
        invalidMoves.push({ move_id: move.id, reason: `マスが存在しません（${key}）` });
        continue;
      }

      // 基地は奪えない
      const isBase = Object.values(board.bases).flat().includes(key);
      if (isBase) {
        invalidMoves.push({ move_id: move.id, reason: `基地は奪えません（${key}）` });
        continue;
      }

      const cell = cells[key];

      // 自チームのマスはすでに自分のもの
      if (cell.owner === move.team_id) {
        invalidMoves.push({ move_id: move.id, reason: `自チームのマスです（${key}）` });
        continue;
      }

      // 隣接チェック
      const adj = neighbors(board, key, rules.adjacency);
      const hasAdjacentOwn = adj.some((k) => cells[k]?.owner === move.team_id);
      if (!hasAdjacentOwn) {
        invalidMoves.push({ move_id: move.id, reason: `自チームの陣地に隣接していません（${key}）` });
        continue;
      }

      // コスト（空きマスか相手マスかで変わる）。奪取かどうかは取る前の所有者で決まる。
      const prevOwner = cell.owner; // null＝空きマス、相手チーム ID＝奪取
      const cost = calcCellCost(prevOwner, rules);
      const teamPoints = points[move.team_id] ?? 0;
      if (teamPoints < cost) {
        invalidMoves.push({ move_id: move.id, reason: `ポイント不足（必要 ${cost}pt、残り ${teamPoints}pt）` });
        continue;
      }

      // 操作を適用
      points[move.team_id] = teamPoints - cost;
      cells[key] = { owner: move.team_id, taken_by: move.user_id, taken_at: move.created_at };
      updateCellCount();

      if (!memberStats[move.user_id]) {
        memberStats[move.user_id] = { countedMinutes: 0, earnedPoints: 0, claimedCells: 0 };
      }
      memberStats[move.user_id].claimedCells += 1;

      // 部屋の制圧チェック
      const room = cellRoom(board, key);
      const stolen = prevOwner !== null && prevOwner !== move.team_id;

      history.push({
        user_id: move.user_id,
        team_id: move.team_id,
        when: move.created_at,
        reason: "claim",
        delta: -cost,
        cellKey: key,
        roomLabel: room?.label,
        stolen,
        victimTeam: stolen ? prevOwner : undefined,
        note: `${key} を取得（${cost}pt）`,
      });
      if (room) {
        const wasCapturing = checkRoomCapture(board, rules, cells, room.id, move.team_id);
        if (wasCapturing) {
          capturedRooms[room.id] = move.team_id;
          const alreadyAwarded = roomBonusAwarded[room.id]?.has(move.team_id) ?? false;
          // once_per_team_room: 初めて制圧したときだけボーナス
          const giveBonus =
            rules.roomBonusMode === "once_per_team_room" && !alreadyAwarded
              ? true
              : rules.roomBonusMode === "every_time";

          if (giveBonus) {
            roomBonusAwarded[room.id]?.add(move.team_id);
            points[move.team_id] = (points[move.team_id] ?? 0) + rules.roomBonus;
            memberStats[move.user_id].earnedPoints += rules.roomBonus;
            history.push({
              user_id: move.user_id,
              team_id: move.team_id,
              when: move.created_at,
              reason: "room_bonus",
              delta: rules.roomBonus,
              roomLabel: room.label,
              note: `${room.label} 制圧ボーナス`,
            });
          }
        } else {
          // 制圧が解除された（相手に奪い返された）場合
          if (capturedRooms[room.id] === move.team_id) {
            // 自分が奪い返した場合はそのまま（前の所有者の制圧も解除される）
          }
          // 前の所有者の部屋制圧を解除
          for (const [rid, owner] of Object.entries(capturedRooms)) {
            if (rid === room.id && owner !== null && owner !== move.team_id) {
              capturedRooms[rid] = null;
            }
          }
        }
      }
    }
  }

  // 最終的な部屋の制圧状況を再計算
  for (const room of board.rooms) {
    let captured: string | null = null;
    for (const team of teams) {
      if (checkRoomCapture(board, rules, cells, room.id, team.id)) {
        captured = team.id;
        break;
      }
    }
    capturedRooms[room.id] = captured;
  }

  updateCellCount();

  return { cells, points, cellCount, capturedRooms, history, invalidMoves, memberStats, perLog };
}
