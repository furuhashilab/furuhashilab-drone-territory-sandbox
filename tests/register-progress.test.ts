// @vitest-environment happy-dom
// 登録画面の「あなたの記録」（今週・通算・ひとこと）の計算テスト。
// バグ修正：ログの日付が今週かどうかを見て、今週でないログは「今週」を増やさない。
// 実際の飛行ログは使わず、日付と秒数だけを持つ合成データで確かめる。
import { describe, expect, it } from "vitest";
import { computeFlightProgress } from "../src/ui/screens/register";

// 最小限の「飛んだ時間」データ（started_at と duration_sec だけ）。
const flight = (started_at: string, duration_sec: number) => ({ started_at, duration_sec });

// 基準の「今」：2026-11-25（水）12:00 JST。今週 ＝ 月曜 2026-11-23 00:00 JST 以降。
const NOW = new Date("2026-11-25T03:00:00Z");

// 今週の中（2026-11-24 火 JST）と、ずっと前（2026-06-20）の2つを使い分ける。
const thisWeekFlight = (sec: number) => flight("2026-11-24T02:00:00Z", sec);
const pastFlight = (sec: number) => flight("2026-06-20T01:00:00Z", sec);

describe("computeFlightProgress：今週の増え方", () => {
  it("今週のログ → 今週も通算も増える", () => {
    const p = computeFlightProgress([], [thisWeekFlight(300)], NOW);
    expect(p.weekBeforeSec).toBe(0);
    expect(p.weekAfterSec).toBe(300); // 今週が増える
    expect(p.totalBeforeSec).toBe(0);
    expect(p.totalAfterSec).toBe(300); // 通算も増える
  });

  it("先週以前のログ → 今週は増えない（通算は増える）", () => {
    const p = computeFlightProgress([], [pastFlight(600)], NOW);
    expect(p.weekBeforeSec).toBe(0);
    expect(p.weekAfterSec).toBe(0); // 今週は増えない（ここがバグ修正の肝）
    expect(p.totalBeforeSec).toBe(0);
    expect(p.totalAfterSec).toBe(600); // 通算は増える
  });

  it("今週ぶんと先週以前ぶんをまとめて登録 → 今週は今週ぶんだけ増える", () => {
    const p = computeFlightProgress([], [thisWeekFlight(300), pastFlight(600)], NOW);
    expect(p.weekAfterSec).toBe(300); // 今週ぶんの 300 だけ
    expect(p.totalAfterSec).toBe(900); // 通算は両方
  });

  it("登録前にすでに今週のログがあれば、それに足す", () => {
    const p = computeFlightProgress([thisWeekFlight(120)], [thisWeekFlight(300)], NOW);
    expect(p.weekBeforeSec).toBe(120);
    expect(p.weekAfterSec).toBe(420);
  });

  it("週の始まり（月曜 0:00 JST）ちょうどは今週に入る／1秒前は入らない", () => {
    const weekStartZ = "2026-11-22T15:00:00Z"; // = 2026-11-23 00:00 JST
    const justBeforeZ = "2026-11-22T14:59:59Z";
    expect(computeFlightProgress([], [flight(weekStartZ, 100)], NOW).weekAfterSec).toBe(100);
    expect(computeFlightProgress([], [flight(justBeforeZ, 100)], NOW).weekAfterSec).toBe(0);
  });
});

describe("computeFlightProgress：ひとこと（バッジ）", () => {
  it("全期間でいちばん長ければ、日付に関係なく「自己ベスト」", () => {
    // 過去の自己ベストより長い古いログを登録 → 自己ベスト（日付は問わない）
    const p = computeFlightProgress([pastFlight(500)], [pastFlight(900)], NOW);
    expect(p.badge).toBe("自己ベスト");
  });

  it("自己ベストでなくても、今週のログの中でいちばんなら「今週いちばん長いフライト」", () => {
    // 全期間の最長は過去の 1000。今週は 0。今週に 300 を登録 → 今週いちばん
    const p = computeFlightProgress([pastFlight(1000)], [thisWeekFlight(300)], NOW);
    expect(p.badge).toBe("今週いちばん長いフライト");
  });

  it("今週でない新ログは「今週いちばん」にならない", () => {
    // 全期間の最長 1000（過去）＋今週に既存 200。今週でない新ログ 300 を登録。
    // 300 は自己ベスト未満、かつ今週のログでもない → バッジなし。今週も増えない。
    const p = computeFlightProgress(
      [pastFlight(1000), thisWeekFlight(200)],
      [pastFlight(300)],
      NOW,
    );
    expect(p.badge).toBeNull();
    expect(p.weekAfterSec).toBe(200); // 今週は増えない
    expect(p.totalAfterSec).toBe(1500); // 通算は増える（1200 + 300）
  });

  it("新しいログがなければバッジはなし", () => {
    const p = computeFlightProgress([thisWeekFlight(300)], [], NOW);
    expect(p.badge).toBeNull();
  });
});
