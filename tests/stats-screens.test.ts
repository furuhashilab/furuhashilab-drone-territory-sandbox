// @vitest-environment happy-dom
// 戦績の3タブ（自分・チーム・ポイント履歴）の画面テスト。
// 空の状態で崩れないこと、相手メンバーを出さないこと、名前変更が履歴に追従することを確かめる。
import { beforeEach, describe, expect, it } from "vitest";
import * as statsMe from "../src/ui/screens/stats-me";
import * as statsTeam from "../src/ui/screens/stats-team";
import * as statsHistory from "../src/ui/screens/stats-history";
import { LocalStore } from "../src/store/local";
import { reset, joinTeam, setDisplayName, addMember } from "../src/store/me";
import type { FlightRecord } from "../src/flightlog/types";

const CTX = { navigate: () => {}, back: () => {} };

function sampleRecord(sha: string): FlightRecord {
  return {
    source: "gpx", parse_level: "summary",
    started_at: "2026-11-28T03:00:00Z", ended_at: "2026-11-28T03:15:00Z",
    duration_sec: 15 * 60, distance_m: 0, max_height_m: null,
    aircraft_name: null, aircraft_id: null, file_sha256: sha, track: [], warnings: [],
  };
}

beforeEach(() => {
  reset();
  localStorage.clear();
  document.body.innerHTML = "";
});

// 本人の「参加日」を過去に固定して me.ts の localStorage を直接仕込む。
// joinTeam() は参加時刻を実行時の「今」にするため、過去日付のサンプル飛行（2026-11-28）が
// 「チームに参加する前の飛行」= 0pt と判定されてしまう（docs/requirements-v1.0.md U-14、
// 2026-11-30 の追記）。ここは表示のテストなので、参加日を飛行より前に固定して本来の分数・点を出す。
function seedSelf(team: "A" | "B", name: string, joinedAt = "2026-01-01T00:00:00Z"): void {
  localStorage.setItem(
    "drone-territory-me",
    JSON.stringify({
      selfId: `self-${name}`,
      members: [{ member_id: `self-${name}`, team, display_name: name, joined_at: joinedAt }],
    }),
  );
}

describe("空の状態（参加直後・記録なし）", () => {
  it("自分タブは「まだ飛行ログがありません」を出して崩れない", async () => {
    joinTeam("A");
    setDisplayName("ひとり");
    const root = document.createElement("div");
    document.body.appendChild(root);
    await statsMe.mount(root, CTX);
    expect(root.querySelector(".stats-empty")).toBeTruthy();
    statsMe.unmount();
  });

  it("チームタブ・履歴タブも例外なく描ける", async () => {
    joinTeam("A");
    setDisplayName("ひとり");
    const root = document.createElement("div");
    document.body.appendChild(root);
    await statsTeam.mount(root, CTX);
    expect(root.textContent).toContain("ひとり");
    statsTeam.unmount();

    await statsHistory.mount(root, CTX);
    expect(root.textContent).toContain("まだ記録がありません");
    statsHistory.unmount();
  });
});

describe("チームタブ", () => {
  it("相手チームのメンバーは出ない", async () => {
    joinTeam("A");
    setDisplayName("じぶん");
    addMember("A", "なかま");
    addMember("B", "てき");
    const root = document.createElement("div");
    document.body.appendChild(root);
    await statsTeam.mount(root, CTX);
    expect(root.textContent).toContain("なかま");
    expect(root.textContent).toContain("じぶん");
    expect(root.textContent).not.toContain("てき");
    statsTeam.unmount();
  });
});

describe("ポイント履歴タブ", () => {
  it("名前を変えると、過去の履歴の名前も新しい名前になる", async () => {
    // サンプル飛行（2026-11-28）より前に参加した本人として仕込む（上の seedSelf の説明を参照）。
    seedSelf("A", "じぶん");
    await new LocalStore().registerLog(sampleRecord("sha-1"));

    const root = document.createElement("div");
    document.body.appendChild(root);

    await statsHistory.mount(root, CTX);
    expect(root.textContent).toContain("じぶん");
    expect(root.textContent).toContain("15分 飛行");
    statsHistory.unmount();

    setDisplayName("あたらしい");
    await statsHistory.mount(root, CTX);
    expect(root.textContent).toContain("あたらしい");
    expect(root.textContent).not.toContain("じぶん");
    statsHistory.unmount();
  });

  it("履歴の増減の合計が、今のチームの残高と一致する", async () => {
    joinTeam("A");
    setDisplayName("じぶん");
    const store = new LocalStore();
    await store.registerLog(sampleRecord("sha-a"));
    await store.claim("5,1"); // 基地の隣を取る（−5pt）

    const { season, teams } = await store.loadSeason();
    const { logs, moves } = await store.loadEvents(season.id);
    const { replay } = await import("../src/game/engine");
    const { b9f } = await import("../src/boards/b9f");
    const state = replay(b9f, season, teams, logs, moves, []);

    const sumA = state.history.filter((h) => h.team_id === "A").reduce((s, h) => s + h.delta, 0);
    expect(sumA).toBe(state.points.A);
  });
});
