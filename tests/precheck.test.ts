// precheckLog / precheckCell のテスト（レビュー指摘対応分）
import { describe, expect, it } from "vitest";
import { precheckLog, precheckCell } from "../src/game/precheck";
import { replay } from "../src/game/engine";
import type { LogEvent, Season, Team } from "../src/game/engine";
import { DEFAULT_RULES } from "../src/game/rules";
import { b9f } from "../src/boards/b9f";
import type { FlightRecord } from "../src/flightlog/types";

const BASE_SEASON: Season = {
  id: 1, name: "テスト",
  starts_at: "2026-01-01T00:00:00Z",
  ends_at: "2027-01-01T00:00:00Z",
  board_id: "b9f", rules: { ...DEFAULT_RULES },
};

const TEAMS: Team[] = [
  { id: "A", name: "Team A", color: "#378ADD" },
  { id: "B", name: "Team B", color: "#D85A30" },
];

let seq = 0;
function makeRecord(overrides: Partial<FlightRecord> = {}): FlightRecord {
  const sha = `sha-${++seq}`;
  return {
    source: "gpx", parse_level: "summary",
    started_at: "2026-06-01T01:00:00Z", ended_at: "2026-06-01T01:15:00Z",
    duration_sec: 15 * 60, distance_m: 500, max_height_m: 30,
    aircraft_name: null, aircraft_id: null,
    file_sha256: sha, track: [], warnings: [],
    ...overrides,
  };
}

function makeLog(r: FlightRecord, userId = "u1", teamId = "A"): LogEvent {
  return {
    id: `log-${++seq}`, user_id: userId, team_id: teamId,
    file_sha256: r.file_sha256,
    started_at: r.started_at, ended_at: r.ended_at,
    duration_sec: r.duration_sec,
    created_at: r.started_at,
  };
}

const emptyState = replay(b9f, BASE_SEASON, TEAMS, [], []);

describe("precheckLog: シーズン判定", () => {
  it("シーズン開始がJST表記でもUTCのログを期間内と判定する", () => {
    // JST 2026-12-15 00:00:00 = UTC 2026-12-14 15:00:00
    // ログの started_at は UTC 2026-12-14 16:00:00 → JST 2026-12-15 01:00:00 → 期間内
    const season: Season = {
      ...BASE_SEASON,
      starts_at: "2026-12-15T00:00:00+09:00",
      ends_at: "2027-03-01T00:00:00+09:00",
    };
    const record = makeRecord({ started_at: "2026-12-14T16:00:00.000Z", ended_at: "2026-12-14T16:15:00.000Z" });
    const result = precheckLog(record, "u1", "A", season, TEAMS, [], emptyState, DEFAULT_RULES);
    expect(result.outsideSeason).toBe(false);
    expect(result.earnedPoints).toBe(15);
  });

  it("シーズン開始より前は期間外（登録はブロックされる）", () => {
    const season: Season = { ...BASE_SEASON, starts_at: "2026-07-01T00:00:00Z" };
    const record = makeRecord({ started_at: "2026-06-01T01:00:00Z", ended_at: "2026-06-01T01:15:00Z" });
    const result = precheckLog(record, "u1", "A", season, TEAMS, [], emptyState, DEFAULT_RULES);
    expect(result.outsideSeason).toBe(true);
    expect(result.earnedPoints).toBe(0);
    expect(result.canRegister).toBe(false); // 期間外はブロック
    expect(result.reason).toBe("outside_season");
  });
});

describe("precheckLog: チームに参加する前の飛行", () => {
  // 本人 u1 は 2026-06-10T09:00Z（JST 18:00、参加日 = 2026-06-10）に参加。
  const members = [{ id: "u1", team_id: "A", joined_at: "2026-06-10T09:00:00Z" }];

  it("既定（countPreJoinFlights=true）では参加前日の飛行も登録でき点が入る", () => {
    // 2026-12-01 のチーム方針で、点になる関門はシーズン期間だけにした（入会日の線はなし）。
    const record = makeRecord({ started_at: "2026-06-09T05:00:00Z", ended_at: "2026-06-09T05:15:00Z" });
    const result = precheckLog(record, "u1", "A", BASE_SEASON, TEAMS, [], emptyState, DEFAULT_RULES, members);
    expect(result.canRegister).toBe(true);
    expect(result.beforeJoin).toBe(false);
    expect(result.earnedPoints).toBe(15);
  });

  it("countPreJoinFlights=false なら参加日の前日はブロックされ before_join になる", () => {
    const rules = { ...DEFAULT_RULES, countPreJoinFlights: false };
    const record = makeRecord({ started_at: "2026-06-09T05:00:00Z", ended_at: "2026-06-09T05:15:00Z" });
    const result = precheckLog(record, "u1", "A", BASE_SEASON, TEAMS, [], emptyState, rules, members);
    expect(result.canRegister).toBe(false);
    expect(result.reason).toBe("before_join");
    expect(result.beforeJoin).toBe(true);
    expect(result.earnedPoints).toBe(0);
  });

  it("参加日の0時以降なら、参加時刻より前でも登録でき点が入る", () => {
    // started 2026-06-10T01:00:00Z = JST 10:00（参加日と同じ日、参加時刻 09:00Z より前）
    const record = makeRecord({ started_at: "2026-06-10T01:00:00Z", ended_at: "2026-06-10T01:15:00Z" });
    const result = precheckLog(record, "u1", "A", BASE_SEASON, TEAMS, [], emptyState, DEFAULT_RULES, members);
    expect(result.canRegister).toBe(true);
    expect(result.beforeJoin).toBe(false);
    expect(result.earnedPoints).toBe(15); // 本人のみ → 倍率1 → 15分で15pt
  });
});

describe("precheckLog: デイリーキャップ", () => {
  it("今日の残り枠が 0 のとき countedMinutes=0", () => {
    // 既に 30分ぶんのログを登録済み
    const record1 = makeRecord({ started_at: "2026-06-01T01:00:00Z", ended_at: "2026-06-01T01:30:00Z", duration_sec: 30 * 60 });
    const existingLog = makeLog(record1);
    const record2 = makeRecord({ started_at: "2026-06-01T02:00:00Z", ended_at: "2026-06-01T02:10:00Z", duration_sec: 10 * 60 });
    const result = precheckLog(record2, "u1", "A", BASE_SEASON, TEAMS, [existingLog], emptyState, DEFAULT_RULES);
    expect(result.countedMinutes).toBe(0);
    expect(result.dailyCapApplied).toBe(true);
    expect(result.remainingCapMinutes).toBe(0);
  });
});

describe("precheckCell: 隣接チェック（engine.ts の neighbors を共有）", () => {
  it("基地の隣は取れる", () => {
    const state = replay(b9f, BASE_SEASON, TEAMS, [
      { id: "l1", user_id: "u1", team_id: "A", file_sha256: "s1",
        started_at: "2026-06-01T00:00:00Z", ended_at: "2026-06-01T00:30:00Z",
        duration_sec: 30 * 60, created_at: "2026-06-01T00:00:00Z" },
    ], []);
    // A の基地 "5,0", "6,0" の右隣 "5,1" は隣接
    const result = precheckCell(b9f, DEFAULT_RULES, "5,1", "A", state);
    expect(result.reason).not.toBe("not_adjacent");
    expect(result.cost).toBe(DEFAULT_RULES.costNeutral);
  });

  it("基地から遠いマスは隣接なしで取れない", () => {
    const state = replay(b9f, BASE_SEASON, TEAMS, [], []);
    // "0,10" はどちらのチームの陣地にも隣接していない
    const result = precheckCell(b9f, DEFAULT_RULES, "0,10", "A", state);
    expect(result.canClaim).toBe(false);
    expect(result.reason).toBe("not_adjacent");
  });
});
