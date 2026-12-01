// ポイント履歴（出来事の一覧）のテスト。
// 履歴は replay が計算するときに記録する。ここでは「残高と一致」「倍率が固定」「上限の記録」を確かめる。
import { describe, expect, it } from "vitest";
import { replay } from "../src/game/engine";
import type { LogEvent, MoveEvent, Season, Team, MemberJoin } from "../src/game/engine";
import { DEFAULT_RULES } from "../src/game/rules";
import { b9f } from "../src/boards/b9f";

const SEASON: Season = {
  id: 1, name: "テスト",
  starts_at: "2026-01-01T00:00:00Z", ends_at: "2027-01-01T00:00:00Z",
  board_id: "b9f", rules: { ...DEFAULT_RULES },
};
const TEAMS: Team[] = [
  { id: "A", name: "Team A", color: "#378ADD" },
  { id: "B", name: "Team B", color: "#D85A30" },
];

let n = 0;
const id = () => `e${++n}`;
function log(o: { user_id: string; team_id: string; sec: number; at: string; created?: string }): LogEvent {
  const start = new Date(o.at);
  return {
    id: id(), file_sha256: id(), user_id: o.user_id, team_id: o.team_id,
    started_at: o.at, ended_at: new Date(start.getTime() + o.sec * 1000).toISOString(),
    duration_sec: o.sec, created_at: o.created ?? o.at,
  };
}
function move(o: { user_id: string; team_id: string; cell: string; created: string }): MoveEvent {
  return { id: id(), user_id: o.user_id, team_id: o.team_id, cell_key: o.cell, created_at: o.created };
}

describe("開始ポイントの履歴（初期マス）", () => {
  it("各チームに開始ポイントの履歴が1件ずつ入る", () => {
    const state = replay(b9f, SEASON, TEAMS, [], []);
    const base = state.history.filter((h) => h.reason === "base");
    expect(base.length).toBe(2);
    expect(base.every((h) => h.delta === DEFAULT_RULES.startPoints)).toBe(true);
  });
});

describe("履歴の合計 = 今の残高", () => {
  it("ログ・取得・奪取・ボーナスを含めても、各チームで合計＝残高", () => {
    // A が廊下を右へ、B が廊下を左へ伸ばし、B が A のマスを1つ奪う（奪取を作る）。
    const logs: LogEvent[] = [
      log({ user_id: "a1", team_id: "A", sec: 30 * 60, at: "2026-06-01T00:00:00Z", created: "2026-06-01T00:00:00Z" }),
      log({ user_id: "b1", team_id: "B", sec: 30 * 60, at: "2026-06-01T00:00:10Z", created: "2026-06-01T00:00:10Z" }),
      log({ user_id: "b2", team_id: "B", sec: 30 * 60, at: "2026-06-02T00:00:20Z", created: "2026-06-02T00:00:20Z" }),
    ];
    const moves: MoveEvent[] = [];
    // A: 5,1..5,10（基地 5,0 からの連鎖）
    for (let c = 1; c <= 10; c++) {
      moves.push(move({ user_id: "a1", team_id: "A", cell: `5,${c}`, created: `2026-06-03T00:00:${String(c).padStart(2, "0")}Z` }));
    }
    // B: 5,20..5,11（基地 5,21 からの連鎖）
    let t = 30;
    for (let c = 20; c >= 11; c--) {
      moves.push(move({ user_id: "b1", team_id: "B", cell: `5,${c}`, created: `2026-06-03T00:01:${String(t++).padStart(2, "0")}Z` }));
    }
    // B が A の 5,10 を奪う（B の 5,11 に隣接）
    moves.push(move({ user_id: "b1", team_id: "B", cell: "5,10", created: "2026-06-03T00:02:00Z" }));

    const state = replay(b9f, SEASON, TEAMS, logs, moves);

    for (const team of ["A", "B"]) {
      const sum = state.history.filter((h) => h.team_id === team).reduce((s, h) => s + h.delta, 0);
      expect(sum).toBe(state.points[team]);
    }

    // 奪取の記録があり、相手チームが記録されている
    const steal = state.history.find((h) => h.reason === "claim" && h.stolen);
    expect(steal).toBeTruthy();
    expect(steal?.victimTeam).toBe("A");
    expect(steal?.cellKey).toBe("5,10");

    // 空きマス取得には部屋名が入り、奪取ではない
    const neutral = state.history.find((h) => h.reason === "claim" && !h.stolen);
    expect(neutral?.roomLabel).toBeTruthy();
  });
});

describe("飛行ログの倍率は飛んだ時点で固定される", () => {
  // 以前は登録時刻（created_at）の人数で倍率を数えていたが、飛んだ時刻（started_at）の人数に直した
  // （docs/requirements-v1.0.md U-14、2026-11-30 の追記）。このテストは started_at == created_at なので
  // 直した後も期待値は変わらないが、確認しているのは「飛んだ時点」の人数である点に注意。
  it("ログごとに、飛んだ時点の人数の倍率が履歴に残る（あとで人が増えても過去は変わらない）", () => {
    // A は2人（ずっといる）。B は1人→途中でもう1人参加。
    const members: MemberJoin[] = [
      { id: "a1", team_id: "A", joined_at: "2026-05-01T00:00:00Z" },
      { id: "a2", team_id: "A", joined_at: "2026-05-01T00:00:00Z" },
      { id: "b1", team_id: "B", joined_at: "2026-05-01T00:00:00Z" }, // 登録者 b1 本人
      { id: "b2", team_id: "B", joined_at: "2026-06-01T12:00:00Z" }, // 2本目の前に参加
    ];
    const logs: LogEvent[] = [
      log({ user_id: "b1", team_id: "B", sec: 10 * 60, at: "2026-06-01T10:00:00Z", created: "2026-06-01T10:00:00Z" }), // B=1 → 2/1
      log({ user_id: "b1", team_id: "B", sec: 10 * 60, at: "2026-06-01T14:00:00Z", created: "2026-06-01T14:00:00Z" }), // B=2 → 2/2
    ];
    const state = replay(b9f, SEASON, TEAMS, logs, [], members);
    const bLogs = state.history.filter((h) => h.reason === "log" && h.team_id === "B");
    expect(bLogs[0].note).toContain("2/1");
    expect(bLogs[1].note).toContain("2/2");
  });
});

describe("1日の上限の記録（perLog.capped）", () => {
  it("上限を超えた分があるログには capped が立つ", () => {
    const logs: LogEvent[] = [
      log({ user_id: "u1", team_id: "A", sec: 20 * 60, at: "2026-06-01T01:00:00Z", created: "2026-06-01T01:00:00Z" }),
      log({ user_id: "u1", team_id: "A", sec: 20 * 60, at: "2026-06-01T02:00:00Z", created: "2026-06-01T02:00:00Z" }),
    ];
    const state = replay(b9f, SEASON, TEAMS, logs, []);
    const results = Object.values(state.perLog);
    // 2本目は残り10分しか数えられない → capped
    expect(results.some((r) => r.capped)).toBe(true);
    // 1本目（20分）は上限にかからない
    expect(state.perLog[logs[0].id].capped).toBe(false);
    expect(state.perLog[logs[1].id].capped).toBe(true);
  });
});
