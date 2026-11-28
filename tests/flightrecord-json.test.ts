// flightparse の出力 JSON → FlightRecord のテスト
// 注：tests/fixtures/neo_2026-06-20_summary.json は pydjirecord 形式（flightparse 形式ではない）。
//     source・parse_level などの必須項目を持たないため、直接 parseFlightRecordJson には渡せない。
//     flightparse 形式の合成 JSON を使ってテストする。
import { describe, expect, it } from "vitest";
import { parseFlightRecordJson, FlightRecordJsonError } from "../src/flightlog/flightrecord-json";

// flightparse の出力形式（go の flightrecord.Record を JSON 化したもの）を再現した合成データ
// 値は neo_2026-06-20_summary.json に合わせた
const flightparseOutputJson = JSON.stringify({
  source: "dji",
  parse_level: "summary",
  started_at: "2026-06-20T23:51:37.922Z",
  ended_at: "2026-06-20T23:55:38.922Z",
  duration_sec: 241.0,
  distance_m: 103.23981940746307,
  max_height_m: 5.0,
  aircraft_name: "DJI Neo",
  aircraft_id: null,
  file_sha256: "ac4abb94812e980e9647e08e10570e2b79b89db8d84df101cb84451211a3dffc",
  track: [],
  warnings: [],
});

describe("flightparse 形式の JSON を読める", () => {
  it("duration_sec / distance_m / max_height_m が取れる", () => {
    const r = parseFlightRecordJson(flightparseOutputJson);
    expect(r.duration_sec).toBe(241.0);
    expect(r.distance_m).toBeCloseTo(103.24, 1);
    expect(r.max_height_m).toBe(5.0);
    expect(r.aircraft_name).toBe("DJI Neo");
    expect(r.aircraft_id).toBeNull();
  });
});

describe("必須項目が欠けたらエラー", () => {
  const minimal = JSON.stringify({
    source: "dji",
    parse_level: "summary",
    started_at: "2026-06-20T23:51:37.922Z",
    ended_at: "2026-06-20T23:55:38.922Z",
    duration_sec: 241,
    file_sha256: "abc",
  });

  it("minimal JSON は通る", () => {
    expect(() => parseFlightRecordJson(minimal)).not.toThrow();
  });

  for (const key of ["source", "parse_level", "started_at", "ended_at", "duration_sec", "file_sha256"]) {
    it(`"${key}" が無いとエラー`, () => {
      const obj = JSON.parse(minimal) as Record<string, unknown>;
      delete obj[key];
      expect(() => parseFlightRecordJson(JSON.stringify(obj))).toThrow(FlightRecordJsonError);
      expect(() => parseFlightRecordJson(JSON.stringify(obj))).toThrow(key);
    });
  }

  it("壊れた JSON はエラー", () => {
    expect(() => parseFlightRecordJson("{broken}")).toThrow(FlightRecordJsonError);
  });
});

describe("省略可能な項目", () => {
  it("track / warnings が無ければ空配列", () => {
    const r = parseFlightRecordJson(JSON.stringify({
      source: "gpx",
      parse_level: "full",
      started_at: "2026-01-01T00:00:00Z",
      ended_at: "2026-01-01T00:01:00Z",
      duration_sec: 60,
      file_sha256: "abc",
    }));
    expect(r.track).toEqual([]);
    expect(r.warnings).toEqual([]);
  });
});
