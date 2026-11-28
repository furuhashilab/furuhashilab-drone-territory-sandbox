// ミサイル・シールドのテスト（docs/requirements-v1.0.md U-20 の叩き台ルール）。
// 判定は engine の checkMissile / checkShield / precheckCell に1か所だけ置いてある。
// ここでは「単体の判定」と「replay を通した一連の流れ」の両方を確かめる。
import { describe, expect, it } from "vitest";
import {
  replay, checkMissile, checkShield,
} from "../src/game/engine";
import type { CellState, GameState, LogEvent, MoveEvent, Season, Team } from "../src/game/engine";
import { precheckCell } from "../src/game/precheck";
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
const RULES = DEFAULT_RULES;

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
function move(o: { user_id: string; team_id: string; cell: string; created: string; action?: MoveEvent["action"] }): MoveEvent {
  return { id: id(), user_id: o.user_id, team_id: o.team_id, cell_key: o.cell, action: o.action, created_at: o.created };
}

// 空の盤面から、指定したマスの状態だけ差し替えた GameState を作る（単体判定のテスト用）。
function craft(overrides: Record<string, Partial<CellState>>): GameState {
  const s = replay(b9f, SEASON, TEAMS, [], []);
  // replay が全マスを { owner, taken_by, taken_at, shield } で初期化しているので、上書きだけでよい。
  for (const [k, v] of Object.entries(overrides)) {
    s.cells[k] = { ...s.cells[k], ...v };
  }
  return s;
}

describe("ミサイルの判定（checkMissile）", () => {
  it("相手のマス（シールドなし）は撃てる → 中立に戻す結果", () => {
    const s = craft({ "5,1": { owner: "B", shield: "none" } });
    const chk = checkMissile(b9f, RULES, "5,1", "A", s.cells, 20);
    expect(chk.canFire).toBe(true);
    expect(chk.outcome).toBe("neutralized");
  });

  it("シールド無傷 → ひび、ひび → 壊す、の結果を返す", () => {
    const full = craft({ "5,1": { owner: "B", shield: "full" } });
    expect(checkMissile(b9f, RULES, "5,1", "A", full.cells, 20).outcome).toBe("cracked");
    const cracked = craft({ "5,1": { owner: "B", shield: "cracked" } });
    expect(checkMissile(b9f, RULES, "5,1", "A", cracked.cells, 20).outcome).toBe("broke_shield");
  });

  it("中立のマス・自分のマスは撃てない", () => {
    const neutral = craft({});
    expect(checkMissile(b9f, RULES, "5,1", "A", neutral.cells, 20).reason).toBe("not_enemy");
    const own = craft({ "5,1": { owner: "A" } });
    expect(checkMissile(b9f, RULES, "5,1", "A", own.cells, 20).reason).toBe("not_enemy");
  });

  it("基地は撃てない（相手の基地でも）", () => {
    const s = replay(b9f, SEASON, TEAMS, [], []);
    expect(checkMissile(b9f, RULES, "5,21", "A", s.cells, 20).reason).toBe("base");
  });

  it("ポイント不足では撃てない（不足分を返す）", () => {
    const s = craft({ "5,1": { owner: "B" } });
    const chk = checkMissile(b9f, RULES, "5,1", "A", s.cells, 19);
    expect(chk.canFire).toBe(false);
    expect(chk.reason).toBe("insufficient_points");
    expect(chk.shortfall).toBe(RULES.missileCost - 19);
  });
});

describe("シールドの判定（checkShield）", () => {
  it("自分のマス（シールドなし）は張れる", () => {
    const s = craft({ "5,1": { owner: "A", shield: "none" } });
    expect(checkShield(b9f, RULES, "5,1", "A", s.cells, 20).canCast).toBe(true);
  });

  it("相手のマス・中立のマスには張れない", () => {
    expect(checkShield(b9f, RULES, "5,1", "A", craft({ "5,1": { owner: "B" } }).cells, 20).reason).toBe("not_own");
    expect(checkShield(b9f, RULES, "5,1", "A", craft({}).cells, 20).reason).toBe("not_own");
  });

  it("基地には張れない", () => {
    const s = replay(b9f, SEASON, TEAMS, [], []);
    expect(checkShield(b9f, RULES, "5,0", "A", s.cells, 20).reason).toBe("base");
  });

  it("すでにシールドがある（無傷・ひび）マスには張れない。壊れたあと（none）は張り直せる", () => {
    expect(checkShield(b9f, RULES, "5,1", "A", craft({ "5,1": { owner: "A", shield: "full" } }).cells, 20).reason).toBe("already_shielded");
    expect(checkShield(b9f, RULES, "5,1", "A", craft({ "5,1": { owner: "A", shield: "cracked" } }).cells, 20).reason).toBe("already_shielded");
    expect(checkShield(b9f, RULES, "5,1", "A", craft({ "5,1": { owner: "A", shield: "none" } }).cells, 20).canCast).toBe(true);
  });

  it("ポイント不足では張れない", () => {
    const s = craft({ "5,1": { owner: "A" } });
    expect(checkShield(b9f, RULES, "5,1", "A", s.cells, 19).reason).toBe("insufficient_points");
  });
});

describe("シールドのあるマスは普通には奪えない（precheckCell）", () => {
  it("無傷でも、ひびでも、奪取は shielded で止まる", () => {
    const full = craft({ "5,1": { owner: "B", shield: "full" } });
    expect(precheckCell(b9f, RULES, "5,1", "A", full).reason).toBe("shielded");
    const cracked = craft({ "5,1": { owner: "B", shield: "cracked" } });
    expect(precheckCell(b9f, RULES, "5,1", "A", cracked).reason).toBe("shielded");
  });

  it("シールドが壊れた（none）マスは、隣接していれば普通に奪える", () => {
    // A が基地から 5,1 を取り、B がそこへ来られるよう隣も A が持つ状況を craft で作る。
    // ここでは「shield none なら shielded で止まらない」ことだけを確認する。
    const none = craft({ "5,1": { owner: "B", shield: "none" } });
    expect(precheckCell(b9f, RULES, "5,1", "A", none).reason).not.toBe("shielded");
  });
});

describe("replay を通した一連の流れ", () => {
  // 廊下で A と B がぶつかる形（engine-history.test.ts と同じ並べ方）。
  // A: 5,1..5,10（基地 5,0 から）／B: 5,20..5,11（基地 5,21 から）。
  function hallSetup(): { logs: LogEvent[]; moves: MoveEvent[] } {
    const logs: LogEvent[] = [
      // A に 90pt、B に 90pt（30分×3日ずつ。1日の上限に当たらないよう日をずらす）。
      log({ user_id: "a1", team_id: "A", sec: 30 * 60, at: "2026-06-01T00:00:00Z", created: "2026-06-01T00:00:00Z" }),
      log({ user_id: "a1", team_id: "A", sec: 30 * 60, at: "2026-06-02T00:00:00Z", created: "2026-06-02T00:00:00Z" }),
      log({ user_id: "a1", team_id: "A", sec: 30 * 60, at: "2026-06-03T00:00:00Z", created: "2026-06-03T00:00:00Z" }),
      log({ user_id: "b1", team_id: "B", sec: 30 * 60, at: "2026-06-01T00:10:00Z", created: "2026-06-01T00:10:00Z" }),
      log({ user_id: "b1", team_id: "B", sec: 30 * 60, at: "2026-06-02T00:10:00Z", created: "2026-06-02T00:10:00Z" }),
      log({ user_id: "b1", team_id: "B", sec: 30 * 60, at: "2026-06-03T00:10:00Z", created: "2026-06-03T00:10:00Z" }),
    ];
    const moves: MoveEvent[] = [];
    for (let c = 1; c <= 10; c++) {
      moves.push(move({ user_id: "a1", team_id: "A", cell: `5,${c}`, created: `2026-06-10T00:00:${String(c).padStart(2, "0")}Z` }));
    }
    let t = 10;
    for (let c = 20; c >= 11; c--) {
      moves.push(move({ user_id: "b1", team_id: "B", cell: `5,${c}`, created: `2026-06-10T00:01:${String(t++).padStart(2, "0")}Z` }));
    }
    return { logs, moves };
  }

  it("無傷 → ひび → 壊れる（マスは相手のまま）→ もう1発で中立", () => {
    const { logs, moves } = hallSetup();
    // A が 5,10 にシールドを張る。
    moves.push(move({ user_id: "a1", team_id: "A", cell: "5,10", action: "shield", created: "2026-06-10T01:00:00Z" }));
    // B が 5,10 に3回ミサイル。
    moves.push(move({ user_id: "b1", team_id: "B", cell: "5,10", action: "missile", created: "2026-06-10T02:00:00Z" }));
    const afterCrack = replay(b9f, SEASON, TEAMS, logs, [...moves]);
    expect(afterCrack.cells["5,10"].shield).toBe("cracked");
    expect(afterCrack.cells["5,10"].owner).toBe("A"); // マスは相手（A）のまま

    moves.push(move({ user_id: "b1", team_id: "B", cell: "5,10", action: "missile", created: "2026-06-10T03:00:00Z" }));
    const afterBreak = replay(b9f, SEASON, TEAMS, logs, [...moves]);
    expect(afterBreak.cells["5,10"].shield).toBe("none");
    expect(afterBreak.cells["5,10"].owner).toBe("A"); // 壊れた1発では中立に戻らない

    moves.push(move({ user_id: "b1", team_id: "B", cell: "5,10", action: "missile", created: "2026-06-10T04:00:00Z" }));
    const afterNeutral = replay(b9f, SEASON, TEAMS, logs, [...moves]);
    expect(afterNeutral.cells["5,10"].owner).toBeNull(); // 中立に戻る
    expect(afterNeutral.cells["5,10"].shield).toBe("none");
  });

  it("シールドを壊したあと、隣から普通に奪える", () => {
    const { logs, moves } = hallSetup();
    moves.push(move({ user_id: "a1", team_id: "A", cell: "5,10", action: "shield", created: "2026-06-10T01:00:00Z" }));
    // シールドがある間は、隣接する B（5,11）でも奪えない。
    moves.push(move({ user_id: "b1", team_id: "B", cell: "5,10", created: "2026-06-10T01:30:00Z" }));
    const blocked = replay(b9f, SEASON, TEAMS, logs, [...moves]);
    expect(blocked.cells["5,10"].owner).toBe("A");
    expect(blocked.invalidMoves.some((m) => /シールド/.test(m.reason))).toBe(true);
    // ミサイル2発でシールドを壊す（full→cracked→none）。
    moves.push(move({ user_id: "b1", team_id: "B", cell: "5,10", action: "missile", created: "2026-06-10T02:00:00Z" }));
    moves.push(move({ user_id: "b1", team_id: "B", cell: "5,10", action: "missile", created: "2026-06-10T03:00:00Z" }));
    // 壊れたあとは 5,11 の隣から普通に奪える（costSteal）。
    moves.push(move({ user_id: "b1", team_id: "B", cell: "5,10", created: "2026-06-10T04:00:00Z" }));
    const stolen = replay(b9f, SEASON, TEAMS, logs, [...moves]);
    expect(stolen.cells["5,10"].owner).toBe("B");
  });

  it("中立に戻されても、部屋ボーナスは返さない（once_per_team_room）", () => {
    // A が server 室（row7-10, col0-3 の 16マス）を基地から連鎖で取り切る。
    const logs: LogEvent[] = [
      log({ user_id: "a1", team_id: "A", sec: 30 * 60, at: "2026-06-01T00:00:00Z", created: "2026-06-01T00:00:00Z" }),
      log({ user_id: "a1", team_id: "A", sec: 30 * 60, at: "2026-06-02T00:00:00Z", created: "2026-06-02T00:00:00Z" }),
      log({ user_id: "a1", team_id: "A", sec: 30 * 60, at: "2026-06-03T00:00:00Z", created: "2026-06-03T00:00:00Z" }),
      log({ user_id: "b1", team_id: "B", sec: 30 * 60, at: "2026-06-01T00:10:00Z", created: "2026-06-01T00:10:00Z" }),
    ];
    const moves: MoveEvent[] = [];
    let i = 0;
    for (let r = 7; r <= 10; r++) for (let c = 0; c < 4; c++) {
      moves.push(move({ user_id: "a1", team_id: "A", cell: `${r},${c}`, created: `2026-06-10T00:00:${String(i++).padStart(2, "0")}Z` }));
    }
    const captured = replay(b9f, SEASON, TEAMS, logs, [...moves]);
    expect(captured.capturedRooms.server).toBe("A");
    const bonusesBefore = captured.history.filter((h) => h.reason === "room_bonus" && h.team_id === "A").length;
    expect(bonusesBefore).toBe(1);
    const ptsBefore = captured.points.A;

    // B が server 室の 7,0 をミサイルで中立に戻す。
    moves.push(move({ user_id: "b1", team_id: "B", cell: "7,0", action: "missile", created: "2026-06-10T01:00:00Z" }));
    const hit = replay(b9f, SEASON, TEAMS, logs, [...moves]);
    expect(hit.cells["7,0"].owner).toBeNull();
    // A のポイントは、ミサイルで中立に戻されても減らない（ボーナスの返却はない）。
    expect(hit.points.A).toBe(ptsBefore);
    // A が 7,0 を取り直しても、ボーナスは増えない（1部屋1回）。
    moves.push(move({ user_id: "a1", team_id: "A", cell: "7,0", created: "2026-06-10T02:00:00Z" }));
    const retaken = replay(b9f, SEASON, TEAMS, logs, [...moves]);
    expect(retaken.capturedRooms.server).toBe("A");
    expect(retaken.history.filter((h) => h.reason === "room_bonus" && h.team_id === "A").length).toBe(1);
  });

  it("replay を2回しても同じ結果になる", () => {
    const { logs, moves } = hallSetup();
    moves.push(move({ user_id: "a1", team_id: "A", cell: "5,10", action: "shield", created: "2026-06-10T01:00:00Z" }));
    moves.push(move({ user_id: "b1", team_id: "B", cell: "5,10", action: "missile", created: "2026-06-10T02:00:00Z" }));
    moves.push(move({ user_id: "b1", team_id: "B", cell: "5,5", action: "missile", created: "2026-06-10T02:30:00Z" }));
    const first = replay(b9f, SEASON, TEAMS, logs, moves);
    const second = replay(b9f, SEASON, TEAMS, logs, moves);
    expect(second.cells).toEqual(first.cells);
    expect(second.points).toEqual(first.points);
    expect(second.history).toEqual(first.history);
  });

  it("デモ用の claim は履歴に demo フラグと「（デモ用）」が残る", () => {
    const m = move({ user_id: "demo-B", team_id: "B", cell: "5,20", created: "2026-01-05T00:00:00Z" });
    m.demo = true;
    const state = replay(b9f, SEASON, TEAMS, [], [m]);
    // B は開始ポイント（25）で基地のとなり 5,20 を取れる。
    expect(state.cells["5,20"].owner).toBe("B");
    const h = state.history.find((e) => e.reason === "claim" && e.team_id === "B");
    expect(h?.demo).toBe(true);
    expect(h?.note).toContain("デモ用");
  });

  it("履歴の増減の合計 = 残高（ミサイル・シールドを含めても）", () => {
    const { logs, moves } = hallSetup();
    moves.push(move({ user_id: "a1", team_id: "A", cell: "5,10", action: "shield", created: "2026-06-10T01:00:00Z" }));
    moves.push(move({ user_id: "b1", team_id: "B", cell: "5,10", action: "missile", created: "2026-06-10T02:00:00Z" }));
    moves.push(move({ user_id: "b1", team_id: "B", cell: "5,9", action: "missile", created: "2026-06-10T02:30:00Z" }));
    const state = replay(b9f, SEASON, TEAMS, logs, moves);
    for (const team of ["A", "B"]) {
      const sum = state.history.filter((h) => h.team_id === team).reduce((s, h) => s + h.delta, 0);
      expect(sum).toBe(state.points[team]);
    }
    // 撃たれた側（A）に、増減なし（delta 0）の missile_hit が残っている。
    const hits = state.history.filter((h) => h.reason === "missile_hit" && h.team_id === "A");
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits.every((h) => h.delta === 0)).toBe(true);
    // 撃った側（B）に、ミサイルの −20pt が残っている。
    const fired = state.history.filter((h) => h.reason === "missile" && h.team_id === "B");
    expect(fired.length).toBe(2);
    expect(fired.every((h) => h.delta === -RULES.missileCost)).toBe(true);
  });
});
