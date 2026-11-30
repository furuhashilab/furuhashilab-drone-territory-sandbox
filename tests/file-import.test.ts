// ファイル選択（登録）の読み取りまわりの単体テスト。
// 実際の飛行ログは使わず、合成ログ（make-dji-log）と、でたらめの小さなファイルで確かめる。
import { describe, expect, it } from "vitest";
import { parseFlightLog } from "../src/flightlog/index";
import { NotDjiLogError } from "../src/flightlog/dji-summary";
import { splitParseResults } from "../src/ui/screens/register";
import type { FlightRecord } from "../src/flightlog/types";
import { makeLog } from "./make-dji-log";

const NEO = { startIso: "2026-06-20T23:51:37.922Z", distanceRaw: 0.10323981940746307 };

// File を使うので、無ければ用意する（Node 環境向け）。
function fileOf(data: BufferSource, name: string): File {
  return new File([data], name);
}

describe("飛行ログでないファイル → 分かりやすいエラー（例外で止まらない）", () => {
  it("末尾に数字が付いた管理用ファイルのまね（275バイトのでたらめ）は NotDjiLogError", async () => {
    // シリアル番号らしい文字は入れない。中身はただのバイト列。
    const junk = new Uint8Array(275);
    for (let i = 0; i < junk.length; i++) junk[i] = (i * 7) & 0xff;
    const file = fileOf(junk, "FlightRecord_2026-06-21_[09-13-35].txt_1601005");
    // 例外の型が決まっている＝UI 側で握れる（想定外のクラッシュにならない）
    await expect(parseFlightLog(file)).rejects.toBeInstanceOf(NotDjiLogError);
  });

  it("空に近い小さいファイルも NotDjiLogError（黙って null を返さない）", async () => {
    await expect(parseFlightLog(fileOf(new Uint8Array(10), "x.txt"))).rejects.toBeInstanceOf(NotDjiLogError);
  });
});

describe("知らない機種コード → 登録できる（機体名で表示する）", () => {
  it("機種コード 165（DJI Lito X1）は対応表に無くても読めて、機体名が取れる", async () => {
    const buf = makeLog({ version: 14, ...NEO, productCode: 165, aircraftName: "DJI Lito X1" });
    const file = fileOf(buf, "FlightRecord_lito.txt");
    const r = await parseFlightLog(file);
    // 機種コードは知らなくても、機体名と飛行時間・距離が取れれば登録できる
    expect(r.aircraft_name).toBe("DJI Lito X1");
    expect(r.duration_sec).toBeGreaterThan(0);
    expect(r.warnings).toEqual([]);
  });
});

describe("複数選択で1つだけ不正 → 残りは候補、不正は一覧に回る", () => {
  it("[読めたログ, 読めないファイル] を仕分ける", () => {
    const good: FlightRecord = {
      source: "dji", parse_level: "summary",
      started_at: "2026-06-20T00:00:00.000Z", ended_at: "2026-06-20T00:04:00.000Z",
      duration_sec: 240, distance_m: 100, max_height_m: 5,
      aircraft_name: "DJI Neo", aircraft_id: null, file_sha256: "a".repeat(64),
      track: [], warnings: [],
    };
    const files = [
      { name: "good.txt", size: 1000 },
      { name: "FlightRecord_...txt_1601005", size: 275 },
    ];
    const settled: PromiseSettledResult<FlightRecord>[] = [
      { status: "fulfilled", value: good },
      { status: "rejected", reason: new NotDjiLogError("飛行ログではありません") },
    ];
    const { records, unreadable } = splitParseResults(files, settled);
    expect(records).toHaveLength(1);           // 読めたログは候補に残る
    expect(records[0].aircraft_name).toBe("DJI Neo");
    expect(unreadable).toHaveLength(1);         // 読めないものは一覧へ（名前とサイズだけ）
    expect(unreadable[0]).toEqual({ name: "FlightRecord_...txt_1601005", size: 275 });
  });

  it("全部読めない場合は records が空（選ぶ画面にとどまってエラーを出す側の分岐に入る）", () => {
    const files = [{ name: "a", size: 1 }, { name: "b", size: 2 }];
    const settled: PromiseSettledResult<FlightRecord>[] = [
      { status: "rejected", reason: new NotDjiLogError("x") },
      { status: "rejected", reason: new NotDjiLogError("y") },
    ];
    const { records, unreadable } = splitParseResults(files, settled);
    expect(records).toHaveLength(0);
    expect(unreadable).toHaveLength(2);
  });
});
