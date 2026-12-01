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

// 陣取り操作の種類。
// - claim ：マスを取る／奪う（従来の操作）。隣接が必要。
// - missile：相手のマスを撃つ。隣接は不要。中立に戻す／シールドを削る。
// - shield ：自分のマスを守る。普通の奪取を防ぐ（ミサイルでのみ壊れる）。
export type MoveAction = "claim" | "missile" | "shield";

// 陣取り操作イベント（moves テーブルの1行に対応）
export type MoveEvent = {
  id: string;
  user_id: string;
  team_id: string;
  cell_key: CellKey;
  // 省略時は "claim"（従来のマス取得）。古い保存データとの互換のため任意にしてある。
  action?: MoveAction;
  // デモ用に自動で置いた操作（相手チームの動きの再現）。履歴にその旨を残す。
  demo?: boolean;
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

// 人数補正の計算に使う最小限のメンバー情報。
// 参加時刻は「そのログを飛んだ時点で何人いたか」を数えるのに使う（headcountsForLog）。
// id は、そのログの登録者（LogEvent.user_id）が自分自身かを見分けるのに使う（本人判定・参加前判定）。
// id を省けると渡し忘れに気づけず判定が黙って無効になるため、必須にしている。
// store の Member 型も id・team_id・joined_at を持つので、そのまま渡せる。
export type MemberJoin = {
  id: string;         // メンバーの ID（LogEvent.user_id と対応）。本人判定に使う
  team_id: string;
  joined_at: string;  // ISO 8601
};

// シールドの状態。
// - none    ：シールドなし
// - full    ：無傷（ミサイル1発でひびが入る）
// - cracked ：ひび（ミサイルもう1発で壊れ、マスは相手のまま none に戻る）
// 時間では消えない。壊されるまで残る（docs/requirements-v1.0.md U-20）。
export type ShieldState = "none" | "full" | "cracked";

// マスの状態
export type CellState = {
  owner: string | null;    // チームID または null（空きマス）
  taken_by: string | null; // 最後に取ったユーザーID
  taken_at: string | null; // 最後に取った時刻
  // シールドの状態。省略時は none（最小構成の GameState を作るテスト等との互換のため任意）。
  shield?: ShieldState;
};

// ポイント履歴の1件
// 画面（戦績：ポイント履歴）はこの1件から文言とアイコンを作る。
// ルール計算はすべて replay の中で終わらせ、画面側で点数を計算し直さない。
// ミサイルが当たったときの結果。
// - neutralized  ：シールドなし → マスが中立に戻った
// - cracked      ：シールド無傷 → ひびが入った（マスは相手のまま）
// - broke_shield ：シールドひび → シールドが壊れた（マスは相手のまま、none に戻る）
export type MissileOutcome = "neutralized" | "cracked" | "broke_shield";

export type PointHistoryEntry = {
  user_id: string;     // 出来事を起こした人（初期マス・撃たれた側は "" ＝人なし）
  team_id: string;
  when: string;        // created_at（初期マスはシーズン開始時刻）
  // base＝初期マス（開始ポイント）。missile＝撃った側、missile_hit＝撃たれた側（増減なし）。
  reason: "log" | "claim" | "room_bonus" | "base" | "missile" | "shield" | "missile_hit";
  delta: number;       // 増減（正または負。missile_hit は 0）
  note: string;        // 説明
  // --- 表示用の追加情報（省略可。履歴画面が文言・アイコンに使う） ---
  cellKey?: CellKey;   // claim / missile / shield：対象のマス
  roomLabel?: string;  // claim / room_bonus / missile / shield：部屋名
  stolen?: boolean;    // claim：相手のマスを奪ったか（空きマス取得なら false）
  victimTeam?: string; // claim(stolen) / missile：対象（奪った・撃った相手）チームの ID
  byTeam?: string;     // missile_hit：撃ってきた相手チームの ID
  missileResult?: MissileOutcome; // missile / missile_hit：当たった結果
  minutes?: number;    // log：ポイントに数えた分数
  demo?: boolean;      // claim：デモ用に自動で置いた操作（履歴で「デモ用」と分かるように）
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

// 倍率の人数を数える基準。engine 内の唯一の「いつの時点の人数か」の定義。
// - "flight_time"：飛んだ時刻（started_at）の人数。あとで人が増減しても過去ログの倍率は動かない。
// - "registration"：登録時刻（created_at）の人数（以前の方式。設定で戻せるよう残す）。
export type MultiplierBasis = "flight_time" | "registration";

/**
 * あるログの倍率に使う、各チームの人数を数える。calcTeamMultiplier とセットで使う唯一の人数源。
 * precheck もこの関数を呼ぶ（人数の数え方を二重に書かない）。
 * - basis="flight_time" なら飛んだ時刻（started_at）、"registration" なら登録時刻（created_at）
 *   の時点で参加済み（joined_at <= その時刻）の人を数える。
 * - ただし登録した本人（log.user_id）は必ず自分のチームに1人として数える。
 *   参加日の、参加時刻より前に飛んだログでも本人の1人は入れる（MemberJoin.id で本人を見分ける）。
 *   members に本人（id 一致）が無いときは本人を足さず、純粋にその時点の人数だけで数える。
 */
export function headcountsForLog(
  log: { started_at: string; created_at: string; user_id: string; team_id: string },
  teams: Team[],
  members: MemberJoin[],
  basis: MultiplierBasis,
): Record<string, number> {
  const atMs = Date.parse(basis === "registration" ? log.created_at : log.started_at);
  const hc: Record<string, number> = {};
  for (const team of teams) hc[team.id] = 0;

  let selfFound = false;  // members に本人（id 一致）がいたか
  let selfCounted = false; // 本人がその時点ですでに数に入っているか
  for (const m of members) {
    const joinedByThen = Date.parse(m.joined_at) <= atMs;
    if (joinedByThen) hc[m.team_id] = (hc[m.team_id] ?? 0) + 1;
    if (m.id === log.user_id) {
      selfFound = true;
      if (joinedByThen) selfCounted = true;
    }
  }
  // 本人がまだ数に入っていない（参加時刻より前に飛んだ）ときは、本人を1人足す。
  if (selfFound && !selfCounted) hc[log.team_id] = (hc[log.team_id] ?? 0) + 1;
  return hc;
}

/**
 * その飛行が、登録者の「参加日（日本時間）の0時」より前に始まったか（＝参加前のログか）。
 * - 参加日より前の日付に始まった飛行なら true（ポイントに数えない）。
 * - 同じ参加日なら false（参加時刻より前の時刻の飛行でも数える）。
 * - members に本人（id 一致）が無いときは判定できないので false（従来どおり数える）。
 */
export function isBeforeJoin(startedAt: string, userId: string, members: MemberJoin[]): boolean {
  const self = members.find((m) => m.id === userId);
  if (!self) return false;
  return jstDate(startedAt) < jstDate(self.joined_at);
}

/** マスを取るコストを返す（空きマスは costNeutral、相手マスは costSteal） */
export function calcCellCost(owner: string | null, rules: Rules): number {
  return owner === null ? rules.costNeutral : rules.costSteal;
}

/** そのマスのシールド状態（未設定は none）。 */
export function shieldOf(cell: CellState | undefined): ShieldState {
  return cell?.shield ?? "none";
}

/** そのマスが基地（初期マス）かどうか。 */
function isBaseCell(board: Board, key: CellKey): boolean {
  return Object.values(board.bases).flat().includes(key);
}

// ミサイル・シールドの判定は、engine のこの2関数だけに置く。
// replay（実際の適用）も precheck（事前チェック）も画面も、ここを呼ぶだけにして
// ルールを二重に書かない（CLAUDE.md）。state は変えない純粋関数。

export type MissileFailReason = "not_found" | "base" | "not_enemy" | "insufficient_points";

export type MissileCheck = {
  canFire: boolean;
  reason?: MissileFailReason;
  cost: number;
  owner: string | null;       // 対象の所有者（相手チーム ID）
  shield: ShieldState;        // 対象の今のシールド状態
  outcome?: MissileOutcome;   // 当たったときの結果（canFire のときだけ）
  shortfall: number;          // 不足ポイント（0 なら足りている）
};

/**
 * ミサイルを撃てるか判定し、当たったときの結果を返す。
 * - 相手チームのマスだけ撃てる（中立・自分・基地は撃てない）。隣接は不要。
 * - コストは rules.missileCost。チームのポイントが足りないと撃てない。
 */
export function checkMissile(
  board: Board,
  rules: Rules,
  key: CellKey,
  teamId: string,
  cells: Record<CellKey, CellState>,
  teamPoints: number,
): MissileCheck {
  const cost = rules.missileCost;
  const cell = cells[key];
  const owner = cell?.owner ?? null;
  const shield = shieldOf(cell);
  const base = { cost, owner, shield, shortfall: 0 };

  if (!cellExists(board, key)) return { canFire: false, reason: "not_found", ...base };
  if (isBaseCell(board, key)) return { canFire: false, reason: "base", ...base };
  // 相手チームのマス以外（中立・自分）は撃てない
  if (owner === null || owner === teamId) return { canFire: false, reason: "not_enemy", ...base };

  const shortfall = Math.max(0, cost - teamPoints);
  if (shortfall > 0) return { canFire: false, reason: "insufficient_points", ...base, shortfall };

  // 当たった結果は今のシールド状態で決まる。
  const outcome: MissileOutcome =
    shield === "none" ? "neutralized" : shield === "full" ? "cracked" : "broke_shield";
  return { canFire: true, ...base, outcome };
}

export type ShieldFailReason = "not_found" | "base" | "not_own" | "already_shielded" | "insufficient_points";

export type ShieldCheck = {
  canCast: boolean;
  reason?: ShieldFailReason;
  cost: number;
  owner: string | null;
  shield: ShieldState;
  shortfall: number;
};

/**
 * シールドを張れるか判定する。
 * - 自分のマスだけ（基地は除く。基地はミサイルで撃てないので張る意味がない）。
 * - すでにシールドがある（無傷でも、ひびでも）マスには張れない。壊れたあとは張り直せる。
 * - コストは rules.shieldCost。
 */
export function checkShield(
  board: Board,
  rules: Rules,
  key: CellKey,
  teamId: string,
  cells: Record<CellKey, CellState>,
  teamPoints: number,
): ShieldCheck {
  const cost = rules.shieldCost;
  const cell = cells[key];
  const owner = cell?.owner ?? null;
  const shield = shieldOf(cell);
  const base = { cost, owner, shield, shortfall: 0 };

  if (!cellExists(board, key)) return { canCast: false, reason: "not_found", ...base };
  if (isBaseCell(board, key)) return { canCast: false, reason: "base", ...base };
  if (owner !== teamId) return { canCast: false, reason: "not_own", ...base };
  if (shield !== "none") return { canCast: false, reason: "already_shielded", ...base };

  const shortfall = Math.max(0, cost - teamPoints);
  if (shortfall > 0) return { canCast: false, reason: "insufficient_points", ...base, shortfall };

  return { canCast: true, ...base };
}

// invalidMoves に残す日本語の理由（replay 用）。
function missileReasonText(r: MissileFailReason, key: CellKey, cost: number, teamPoints: number): string {
  switch (r) {
    case "not_found": return `マスが存在しません（${key}）`;
    case "base": return `基地は撃てません（${key}）`;
    case "not_enemy": return `相手チームのマスではありません（${key}）`;
    case "insufficient_points": return `ポイント不足（必要 ${cost}pt、残り ${teamPoints}pt）`;
  }
}
function shieldReasonText(r: ShieldFailReason, key: CellKey, cost: number, teamPoints: number): string {
  switch (r) {
    case "not_found": return `マスが存在しません（${key}）`;
    case "base": return `基地にはシールドを張れません（${key}）`;
    case "not_own": return `自分のマスではありません（${key}）`;
    case "already_shielded": return `すでにシールドがあります（${key}）`;
    case "insufficient_points": return `ポイント不足（必要 ${cost}pt、残り ${teamPoints}pt）`;
  }
}

/**
 * ミサイルの出来事の文言。撃った側（victim=false）と撃たれた側（victim=true）で言い方を変える。
 * 例（撃った側）：「研究室A のマスを中立に戻した」
 * 例（撃たれた側）：「Team A がミサイルで 研究室A のマスを中立に戻した」
 */
function missileNote(
  outcome: MissileOutcome,
  roomLabel: string | undefined,
  victim: boolean,
  byTeam: string,
): string {
  const where = `${roomLabel ?? "マス"} のマス`;
  const what =
    outcome === "neutralized" ? `${where}を中立に戻した`
    : outcome === "cracked" ? `${where}のシールドにひびを入れた`
    : `${where}のシールドを壊した`;
  return victim ? `Team ${byTeam} がミサイルで ${what}` : what;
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
        cells[k] = { owner: null, taken_by: null, taken_at: null, shield: "none" };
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
      cells[k] = { owner: team.id, taken_by: null, taken_at: null, shield: "none" };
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

      // チームに参加する前の飛行か（参加日の0時JSTより前。シーズン期間外と同じく0ptにする）。
      // 設定（rules.countPreJoinFlights）で「参加前も数える」に戻せる。
      const beforeJoin = !rules.countPreJoinFlights && isBeforeJoin(log.started_at, log.user_id, members);

      // 上限で飛行時間の一部が数えられなかったか（点になるログのときだけ意味を持つ）
      let capped = false;
      if (!outsideSeason && !beforeJoin) {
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

      // 倍率は飛んだ時点の人数で決める（headcountsForLog）。基準は rules.multiplierBasis。
      const [num, den] = calcTeamMultiplier(
        headcountsForLog(log, teams, members, rules.multiplierBasis),
        log.team_id,
      );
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
          : beforeJoin
            ? `チームに参加する前の飛行（${log.started_at}）`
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

      const action: MoveAction = move.action ?? "claim";
      const roomOf = cellRoom(board, key);

      // ---- ミサイル：相手のマスを撃つ（隣接不要）。中立に戻す／シールドを削る ----
      if (action === "missile") {
        const chk = checkMissile(board, rules, key, move.team_id, cells, points[move.team_id] ?? 0);
        if (!chk.canFire) {
          invalidMoves.push({ move_id: move.id, reason: missileReasonText(chk.reason!, key, chk.cost, points[move.team_id] ?? 0) });
          continue;
        }
        const victim = chk.owner!; // canFire のときは必ず相手チーム
        const outcome = chk.outcome!; // canFire のときは必ず結果がある
        points[move.team_id] = (points[move.team_id] ?? 0) - chk.cost;

        if (outcome === "neutralized") {
          // シールドなし → マスが中立に戻る（部屋ボーナスは返さない）
          cells[key] = { owner: null, taken_by: null, taken_at: null, shield: "none" };
        } else if (outcome === "cracked") {
          // シールド無傷 → ひび。マスは相手のまま
          cells[key] = { ...cells[key], shield: "cracked" };
        } else {
          // シールドひび → 壊れる。マスは相手のまま、シールドなしに戻る（同じ1発では中立に戻さない）
          cells[key] = { ...cells[key], shield: "none" };
        }
        updateCellCount();

        // 撃った側（−cost）。中立に戻した・ひびを入れた・壊したで文言が変わる。
        history.push({
          user_id: move.user_id,
          team_id: move.team_id,
          when: move.created_at,
          reason: "missile",
          delta: -chk.cost,
          cellKey: key,
          roomLabel: roomOf?.label,
          victimTeam: victim,
          missileResult: outcome,
          note: missileNote(outcome, roomOf?.label, false, move.team_id),
        });
        // 撃たれた側にも残す（増減なし）。相手チームの履歴に出す。
        history.push({
          user_id: "",
          team_id: victim,
          when: move.created_at,
          reason: "missile_hit",
          delta: 0,
          cellKey: key,
          roomLabel: roomOf?.label,
          byTeam: move.team_id,
          missileResult: outcome,
          note: missileNote(outcome, roomOf?.label, true, move.team_id),
        });
        continue;
      }

      // ---- シールド：自分のマスを守る ----
      if (action === "shield") {
        const chk = checkShield(board, rules, key, move.team_id, cells, points[move.team_id] ?? 0);
        if (!chk.canCast) {
          invalidMoves.push({ move_id: move.id, reason: shieldReasonText(chk.reason!, key, chk.cost, points[move.team_id] ?? 0) });
          continue;
        }
        points[move.team_id] = (points[move.team_id] ?? 0) - chk.cost;
        cells[key] = { ...cells[key], shield: "full" };
        history.push({
          user_id: move.user_id,
          team_id: move.team_id,
          when: move.created_at,
          reason: "shield",
          delta: -chk.cost,
          cellKey: key,
          roomLabel: roomOf?.label,
          note: `${roomOf?.label ?? "マス"} のマスにシールドを張った`,
        });
        continue;
      }

      // ---- 以下は claim（マスを取る／奪う） ----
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

      // シールドのあるマス（無傷でも、ひびでも）は普通には奪えない。
      // シールドに傷を付けられるのはミサイルだけ（checkMissile）。
      if (shieldOf(cell) !== "none") {
        invalidMoves.push({ move_id: move.id, reason: `シールドがあるので奪えません（${key}）` });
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
        demo: move.demo || undefined,
        note: `${key} を取得（${cost}pt）${move.demo ? "（デモ用）" : ""}`,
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
