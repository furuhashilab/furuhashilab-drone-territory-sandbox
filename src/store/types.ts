// Store インターフェース（architecture.md 9章）
// 画面とエンジンはこのインターフェースだけを見る。
import type { FlightRecord } from "../flightlog/types";
import type { LogEvent, MoveEvent, Season, Team } from "../game/engine";

export type Me = {
  id: string;
  display_name: string;
  team_id: string;
  role: "member" | "admin";
  github_login: string;
};

export type Member = {
  id: string;
  display_name: string;
  team_id: string;
  role: "member" | "admin";
  github_login: string;
  joined_at: string; // ISO 8601。人数補正（calcTeamMultiplier）の計算に使う
};

export type ResultOk = { ok: true };
export type ResultErr = { ok: false; reason: FailureReason };
export type Result = ResultOk | ResultErr;

export type FailureReason =
  | "duplicate"
  | "overlap"
  | "not_member"
  | "season_closed"
  | "offline"
  | "unknown";

export interface Store {
  me(): Promise<Me | null>;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  loadSeason(): Promise<{ season: Season; teams: Team[]; members: Member[] }>;
  loadEvents(seasonId: number): Promise<{ logs: LogEvent[]; moves: MoveEvent[] }>;
  registerLog(record: FlightRecord): Promise<Result>;
  claim(cellKey: string): Promise<Result>;
  // ミサイル：相手のマスを撃つ。シールド：自分のマスを守る。
  // claim と同じく操作を1件保存するだけ。可否と結果は engine の replay が判定する。
  missile(cellKey: string): Promise<Result>;
  shield(cellKey: string): Promise<Result>;
  subscribe(seasonId: number, onChange: () => void): () => void;
  voidLog(logId: string, reason: string): Promise<Result>;
}
