// LocalStore：localStorage だけで動く実装（デモ・開発用）
// architecture.md 9章：Supabase の設定がないとき、または URL に ?demo があるとき
import type { Store, Me, Member, Result } from "./types";
import type { FlightRecord } from "../flightlog/types";
import type { LogEvent, MoveEvent, Season, Team } from "../game/engine";
import { DEFAULT_RULES } from "../game/rules";

// 架空の部員7人（実在の部員名と重ならないよう架空の名前を使う）
const DEMO_MEMBERS: Member[] = [
  { id: "demo-u1", display_name: "フブキ",   team_id: "A", role: "admin",  github_login: "demo-fubuki"  },
  { id: "demo-u2", display_name: "ライカ",   team_id: "A", role: "member", github_login: "demo-raika"   },
  { id: "demo-u3", display_name: "ソラ",     team_id: "A", role: "member", github_login: "demo-sora"    },
  { id: "demo-u4", display_name: "ミヅキ",   team_id: "A", role: "member", github_login: "demo-miduki"  },
  { id: "demo-u5", display_name: "カナタ",   team_id: "B", role: "member", github_login: "demo-kanata"  },
  { id: "demo-u6", display_name: "ツバサ",   team_id: "B", role: "member", github_login: "demo-tsubasa" },
  { id: "demo-u7", display_name: "ハルト",   team_id: "B", role: "member", github_login: "demo-haruto"  },
];

// Team A: 4人 → 補正なし（1/1）。Team B: 3人 → 4/3 補正
const DEMO_TEAMS: Team[] = [
  { id: "A", name: "Team A", color: "#378ADD", multiplier_num: 1, multiplier_den: 1 },
  { id: "B", name: "Team B", color: "#D85A30", multiplier_num: 4, multiplier_den: 3 },
];

const DEMO_SEASON: Season = {
  id: 1,
  name: "デモシーズン",
  starts_at: "2026-01-01T00:00:00Z",
  ends_at: "2027-12-31T23:59:59Z",
  board_id: "b9f",
  rules: DEFAULT_RULES,
};

const STORAGE_KEY = "drone-territory-local";

type StoreData = {
  currentUserId: string;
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
  return { currentUserId: DEMO_MEMBERS[0].id, logs: [], moves: [] };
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

export class LocalStore implements Store {
  private listeners: Set<() => void> = new Set();

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  async me(): Promise<Me | null> {
    const data = load();
    const member = DEMO_MEMBERS.find((m) => m.id === data.currentUserId);
    return member ? { ...member } : null;
  }

  async signIn(): Promise<void> {
    // LocalStore ではログイン不要（デモユーザーを切り替えるだけ）
  }

  async signOut(): Promise<void> {
    const data = load();
    data.currentUserId = DEMO_MEMBERS[0].id;
    save(data);
  }

  async loadSeason(): Promise<{ season: Season; teams: Team[]; members: Member[] }> {
    return { season: DEMO_SEASON, teams: DEMO_TEAMS, members: DEMO_MEMBERS };
  }

  async loadEvents(_seasonId: number): Promise<{ logs: LogEvent[]; moves: MoveEvent[] }> {
    const data = load();
    return { logs: [...data.logs], moves: [...data.moves] };
  }

  async registerLog(record: FlightRecord): Promise<Result> {
    const data = load();
    const me = DEMO_MEMBERS.find((m) => m.id === data.currentUserId);
    if (!me) return { ok: false, reason: "not_member" };

    // 重複チェック
    const activeLogs = data.logs.filter((l) => !l.voided_at);
    if (activeLogs.some((l) => l.file_sha256 === record.file_sha256)) {
      return { ok: false, reason: "duplicate" };
    }

    // 時間帯の重なりチェック
    const myLogs = activeLogs.filter((l) => l.user_id === me.id);
    const hasOverlap = myLogs.some(
      (l) => record.started_at < l.ended_at && record.ended_at > l.started_at,
    );
    if (hasOverlap) return { ok: false, reason: "overlap" };

    const now = nowIso();
    const log: LogEvent = {
      id: newId(),
      user_id: me.id,
      team_id: me.team_id,
      file_sha256: record.file_sha256,
      started_at: record.started_at,
      ended_at: record.ended_at,
      duration_sec: record.duration_sec,
      created_at: now,
    };
    data.logs.push(log);
    save(data);
    this.notify();
    return { ok: true };
  }

  async claim(cellKey: string): Promise<Result> {
    const data = load();
    const me = DEMO_MEMBERS.find((m) => m.id === data.currentUserId);
    if (!me) return { ok: false, reason: "not_member" };

    const now = nowIso();
    const move: MoveEvent = {
      id: newId(),
      user_id: me.id,
      team_id: me.team_id,
      cell_key: cellKey,
      created_at: now,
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

  // デモ専用：操作する人を切り替える
  switchUser(userId: string): void {
    const data = load();
    data.currentUserId = userId;
    save(data);
    this.notify();
  }

  static getMembers(): Member[] {
    return DEMO_MEMBERS;
  }

  // デモ専用：全データをリセット
  reset(): void {
    localStorage.removeItem(STORAGE_KEY);
    this.notify();
  }
}
