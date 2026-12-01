// LocalStore：localStorage だけで動く実装（デモ・開発用）
// architecture.md 9章：Supabase の設定がないとき、または URL に ?demo があるとき
//
// 「自分が誰か」「どのチームに誰がいるか」は src/store/me.ts（オンボーディングで
// 決めたメンバー情報）を正とする。架空メンバーは置かず、デモは 0 人から始まる。
import type { Store, Me, Member, Result } from "./types";
import type { FlightRecord } from "../flightlog/types";
import type { LogEvent, MoveEvent, MoveAction, Season, Team } from "../game/engine";
import { DEFAULT_RULES } from "../game/rules";
import { SEASON_STARTS_AT, SEASON_ENDS_AT } from "../config/settings";
import { getMe as getMyMember, listMembers } from "./me";

// 人数補正は固定値ではなく人数から計算する（engine の calcTeamMultiplier）。
// そのためチームは色と名前だけを持つ。
const DEMO_TEAMS: Team[] = [
  { id: "A", name: "Team A", color: "#378ADD" },
  { id: "B", name: "Team B", color: "#D85A30" },
];

// シーズンの開始・終了は settings.ts の1か所（SEASON_STARTS_AT / SEASON_ENDS_AT）を正とする。
// ここでベタ書きすると二重管理になり、ホームの期間表示（home.ts）とズレるため、必ず定数を使う。
const DEMO_SEASON: Season = {
  id: 1,
  name: "デモシーズン",
  starts_at: SEASON_STARTS_AT,
  ends_at: SEASON_ENDS_AT,
  board_id: "b9f",
  rules: DEFAULT_RULES,
};

const STORAGE_KEY = "drone-territory-local";

type StoreData = {
  logs: LogEvent[];
  moves: MoveEvent[];
};

function load(): StoreData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as StoreData;
  } catch {
    /* ignore */
  }
  return { logs: [], moves: [] };
}

function save(data: StoreData): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function newId(): string {
  return crypto.randomUUID();
}

function nowIso(): string {
  return new Date().toISOString();
}

// me.ts の MemberInfo を、画面・エンジンが使う Member 形へ変換する。
function toMember(m: { member_id: string; team: "A" | "B"; display_name: string; joined_at: string }): Member {
  return {
    id: m.member_id,
    display_name: m.display_name || "（名前未設定）",
    team_id: m.team,
    role: "member",
    github_login: "",
    joined_at: m.joined_at,
  };
}

function allMembers(): Member[] {
  return [...listMembers("A"), ...listMembers("B")].map(toMember);
}

export class LocalStore implements Store {
  private listeners: Set<() => void> = new Set();

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  async me(): Promise<Me | null> {
    const m = getMyMember();
    // 名前を決める前（チームだけ選んだ段階）はまだ確定とみなさない
    if (!m || !m.display_name) return null;
    return {
      id: m.member_id,
      display_name: m.display_name,
      team_id: m.team,
      role: "member",
      github_login: "",
    };
  }

  async signIn(): Promise<void> {
    // LocalStore ではログイン不要（オンボーディングでメンバー情報を作る）
  }

  async signOut(): Promise<void> {
    // LocalStore ではサインアウトの概念はない（デモのやり直しは reset）
  }

  async loadSeason(): Promise<{ season: Season; teams: Team[]; members: Member[] }> {
    return { season: DEMO_SEASON, teams: DEMO_TEAMS, members: allMembers() };
  }

  async loadEvents(_seasonId: number): Promise<{ logs: LogEvent[]; moves: MoveEvent[] }> {
    const data = load();
    return { logs: [...data.logs], moves: [...data.moves] };
  }

  async registerLog(record: FlightRecord): Promise<Result> {
    const me = getMyMember();
    if (!me || !me.display_name) return { ok: false, reason: "not_member" };
    const data = load();

    // 重複チェック
    const activeLogs = data.logs.filter((l) => !l.voided_at);
    if (activeLogs.some((l) => l.file_sha256 === record.file_sha256)) {
      return { ok: false, reason: "duplicate" };
    }

    // 時間帯の重なりチェック
    const myLogs = activeLogs.filter((l) => l.user_id === me.member_id);
    const hasOverlap = myLogs.some(
      (l) => record.started_at < l.ended_at && record.ended_at > l.started_at,
    );
    if (hasOverlap) return { ok: false, reason: "overlap" };

    const log: LogEvent = {
      id: newId(),
      user_id: me.member_id,
      team_id: me.team,
      file_sha256: record.file_sha256,
      started_at: record.started_at,
      ended_at: record.ended_at,
      duration_sec: record.duration_sec,
      created_at: nowIso(),
    };
    data.logs.push(log);
    save(data);
    this.notify();
    return { ok: true };
  }

  async claim(cellKey: string): Promise<Result> {
    return this.addMove(cellKey, "claim");
  }

  async missile(cellKey: string): Promise<Result> {
    return this.addMove(cellKey, "missile");
  }

  async shield(cellKey: string): Promise<Result> {
    return this.addMove(cellKey, "shield");
  }

  // 操作（取る・ミサイル・シールド）を1件保存する。可否と結果は engine の replay が判定するので、
  // ここでは種類（action）を添えて記録するだけ（ルールの二重化をしない）。
  private async addMove(cellKey: string, action: MoveAction): Promise<Result> {
    const me = getMyMember();
    if (!me || !me.display_name) return { ok: false, reason: "not_member" };
    const data = load();

    const move: MoveEvent = {
      id: newId(),
      user_id: me.member_id,
      team_id: me.team,
      cell_key: cellKey,
      action,
      created_at: nowIso(),
    };
    data.moves.push(move);
    save(data);
    this.notify();
    return { ok: true };
  }

  subscribe(_seasonId: number, onChange: () => void): () => void {
    this.listeners.add(onChange);
    return () => this.listeners.delete(onChange);
  }

  async voidLog(logId: string, reason: string): Promise<Result> {
    const data = load();
    const log = data.logs.find((l) => l.id === logId);
    if (!log) return { ok: false, reason: "unknown" };
    log.voided_at = nowIso();
    void reason;
    save(data);
    this.notify();
    return { ok: true };
  }

  // デモ専用：操作する人の切り替えは廃止（メンバーは自分だけ）。
  // メニューの既存 UI を壊さないため、メソッドは残して何もしない。
  switchUser(_userId: string): void {
    this.notify();
  }

  // 現在のメンバー一覧（メニューの表示などに使う）。
  static getMembers(): Member[] {
    return allMembers();
  }

  // デモ用に置く「相手チームの動き」のマス（b9f 固定のレイアウト）。
  // 基地のとなりから廊下を数マスだけ。部屋（廊下は22×2マス）は取りきらない。
  // コストは costNeutral×5マス = 25pt で、相手の開始ポイント（startPoints=25）で賄える。
  private demoOpponentCells(opponent: "A" | "B"): string[] {
    return opponent === "B"
      ? ["5,20", "6,20", "5,19", "6,19", "5,18"]
      : ["5,1", "6,1", "5,2", "6,2", "5,3"];
  }

  /** デモ用の相手チームの動きが、すでに置かれているか。 */
  hasDemoOpponent(): boolean {
    return load().moves.some((m) => m.demo);
  }

  /**
   * デモ用：相手チーム（自分と反対のチーム）が基地のとなりから数マス取った状態を作る。
   * 架空メンバーは作らない（相手の人数は 0 のまま、マスだけを置く）。
   * 何度押しても増えないよう、すでに置いてあれば何もしない（1回だけ有効）。
   * reset() でゲームの保存ごと消える。
   * 戻り値：新しく置いたら true、すでにあって何もしなければ false。
   */
  seedDemoOpponent(): boolean {
    const me = getMyMember();
    if (!me || !me.display_name) return false;
    const data = load();
    if (data.moves.some((m) => m.demo)) return false; // 1回だけ
    const opponent: "A" | "B" = me.team === "A" ? "B" : "A";
    this.demoOpponentCells(opponent).forEach((cell, i) => {
      data.moves.push({
        id: newId(),
        user_id: `demo-${opponent}`,
        team_id: opponent,
        cell_key: cell,
        action: "claim",
        demo: true,
        // シーズン開始直後・実際の操作より前の時刻にして、相手の開始ポイントで取れるようにする。
        created_at: `2026-01-05T00:00:${String(i).padStart(2, "0")}Z`,
      });
    });
    save(data);
    this.notify();
    return true;
  }

  // デモ専用：この端末のログ・操作をリセットする（メンバー情報は me.reset() で別途消す）
  reset(): void {
    localStorage.removeItem(STORAGE_KEY);
    this.notify();
  }
}
