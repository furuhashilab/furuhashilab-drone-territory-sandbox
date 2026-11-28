// DJI ログ概要の解析テスト
// 期待値は samples/dji/neo_2026-06-20_summary.json（origin/chore/sample-logs）
// 出どころ：合成ログ（poc/dji-summary-spike/make-log.mjs の TypeScript 移植）
import { describe, expect, it } from "vitest";
import {
  crc64Jones, xorKey, readDjiSummary, djiSummaryToFlightRecord, NotDjiLogError,
} from "../src/flightlog/dji-summary";
import { makeLog } from "./make-dji-log";

const NEO = { startIso: "2026-06-20T23:51:37.922Z", distanceRaw: 0.10323981940746307 };
const enc = (s: string) => new TextEncoder().encode(s);

describe("crc64Jones", () => {
  it("Rust の crc64 クレートと同じ値", () => {
    expect(crc64Jones(0n, enc("123456789"))).toBe(0xe9c6d914c4b8d9can);
    expect(crc64Jones(0n, enc("12345"))).toBe(17326901458626182669n);
    expect(crc64Jones(17326901458626182669n, enc("6789"))).toBe(16845390139448941002n);
    expect(crc64Jones(0n, [1, 2, 3, 4, 5])).toBe(18087688510130107988n);
  });
});

describe("readDjiSummary version 14（補助ブロック＋XOR）", () => {
  for (const seed of [0x5a, 0x00, 0xff, 0x13]) {
    it(`seed=0x${seed.toString(16).padStart(2, "0")} で正しい値を返す`, () => {
      const s = readDjiSummary(makeLog({ version: 14, seed, ...NEO }));
      expect(s.logVersion).toBe(14);
      expect(s.startedAt.toISOString()).toBe("2026-06-20T23:51:37.922Z");
      expect(s.durationSec).toBe(241);
      expect(s.distanceM).toBe(103.23981940746307); // サンプル JSON と完全一致
      expect(s.maxHeightM).toBe(5);
      expect(s.productName).toBe("Neo");
      expect(s.aircraftName).toBe("DJI Neo");
      expect(s.appPlatform).toBe("iOS");
      expect(s.appVersion).toBe("1.21.2");
      // シリアル・住所・座標を返していないこと
      const json = JSON.stringify(s);
      expect(json).not.toContain("DUMMYSN");
      expect(json).not.toContain("STREET");
      expect(s).not.toHaveProperty("latitude");
      expect(s).not.toHaveProperty("longitude");
    });
  }
});

describe("readDjiSummary 旧 version", () => {
  it("version 13（XOR、距離は m）", () => {
    const s = readDjiSummary(makeLog({ version: 13, ...NEO, distanceRaw: 103.25 }));
    expect(s.distanceM).toBe(103.25);
  });
  it("version 12（そのまま、100 バイト目から）", () => {
    expect(readDjiSummary(makeLog({ version: 12, ...NEO, distanceRaw: 77.5 })).distanceM).toBe(77.5);
  });
  it("version 10（位置を先頭から読む）", () => {
    const s = readDjiSummary(makeLog({ version: 10, ...NEO, distanceRaw: 50 }));
    expect(s.durationSec).toBe(241);
    expect(s.distanceM).toBe(50);
  });
});

describe("XOR の確認", () => {
  it("XOR を戻さずに読むと失敗する（かき混ぜてあるログを素通ししていない）", () => {
    const buf = makeLog({ version: 14, ...NEO });
    new Uint8Array(buf)[103] ^= 0x01; // 鍵の元になる1バイトを壊す
    expect(() => readDjiSummary(buf)).toThrow(NotDjiLogError);
  });
});

describe("壊れたファイル", () => {
  it("小さすぎるファイル", () => {
    expect(() => readDjiSummary(new ArrayBuffer(50))).toThrow(NotDjiLogError);
  });
  it("ただのテキスト（全部 0x41）", () => {
    expect(() => readDjiSummary(new Uint8Array(400).fill(0x41).buffer)).toThrow(NotDjiLogError);
  });
  it("開始時刻が 1970-01-01", () => {
    expect(() =>
      readDjiSummary(makeLog({ version: 14, ...NEO, startIso: "1970-01-01T00:00:00Z" }))
    ).toThrow(NotDjiLogError);
  });
  it("途中で切れているファイル", () => {
    expect(() => readDjiSummary(makeLog({ version: 14, ...NEO }).slice(0, 200))).toThrow(NotDjiLogError);
  });
});

describe("djiSummaryToFlightRecord", () => {
  it("FlightRecord の項目が ② PR #17 と同じ順番・名前", () => {
    const r = djiSummaryToFlightRecord(readDjiSummary(makeLog({ version: 14, ...NEO })), "ab".repeat(32));
    expect(r.ended_at).toBe("2026-06-20T23:55:38.922Z");
    expect(r.warnings).toEqual([]);
    expect(Object.keys(r)).toEqual([
      "source", "parse_level", "started_at", "ended_at", "duration_sec",
      "distance_m", "max_height_m", "aircraft_name", "aircraft_id", "file_sha256", "track", "warnings",
    ]);
  });

  it("150 m 超で警告が出る", () => {
    const r = djiSummaryToFlightRecord(
      readDjiSummary(makeLog({ version: 14, ...NEO, maxHeight: 160 })), "x",
    );
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/150 m/);
  });
});

describe("xorKey", () => {
  it("同じ引数で常に同じ鍵を返す", () => {
    const k1 = xorKey(0x5a, 0);
    const k2 = xorKey(0x5a, 0);
    expect(k1).toEqual(k2);
  });
});
