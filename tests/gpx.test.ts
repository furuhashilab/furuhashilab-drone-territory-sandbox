// @vitest-environment happy-dom
// GPX → FlightRecord のテスト（DOMParser を使うのでブラウザ相当の環境が必要）
// 正解データは docs/architecture.md 7.3章と samples/gpx/（origin/chore/sample-logs）
// 出どころ：合成 GPX（git show origin/chore/sample-logs:samples/gpx/）を tests/fixtures/ に写した
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseGpxText, GpxParseError } from "../src/flightlog/gpx";

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = resolve(__dirname, "fixtures");

const normalGpx = readFileSync(resolve(fixturesDir, "synthetic_normal.gpx"), "utf-8");
const noTimeGpx = readFileSync(resolve(fixturesDir, "synthetic_no_time.gpx"), "utf-8");

describe("synthetic_normal.gpx の正解データ（docs/architecture.md 7.3）", () => {
  const r = parseGpxText(normalGpx, "eeb98ebb" + "0".repeat(56));

  it("started_at", () => expect(r.started_at).toBe("2026-06-20T01:00:00.000Z"));
  it("duration_sec", () => expect(r.duration_sec).toBe(120));
  it("distance_m（haversine）", () => expect(r.distance_m).toBeCloseTo(121.36828687107575, 5));
  it("max_height_m", () => expect(r.max_height_m).toBe(30));
  it("track 点数", () => expect(r.track).toHaveLength(13));
  it("warnings は空", () => expect(r.warnings).toEqual([]));
  it("source / parse_level", () => {
    expect(r.source).toBe("gpx");
    expect(r.parse_level).toBe("full");
  });
  it("aircraft_name / aircraft_id は null", () => {
    expect(r.aircraft_name).toBeNull();
    expect(r.aircraft_id).toBeNull();
  });
  it("file_sha256 が指定した値と一致", () => {
    expect(r.file_sha256).toMatch(/^eeb98ebb/);
  });
  it("track の最初の点は t=0", () => {
    expect(r.track[0].t).toBe(0);
  });
  it("track の最後の点は t=120", () => {
    expect(r.track[12].t).toBe(120);
  });
});

describe("synthetic_no_time.gpx", () => {
  it("1 番目のトラックポイントに <time> がありませんでエラー", () => {
    expect(() => parseGpxText(noTimeGpx, "dummy")).toThrow(
      "1 番目のトラックポイントに <time> がありません",
    );
    expect(() => parseGpxText(noTimeGpx, "dummy")).toThrow(GpxParseError);
  });
});

describe("異常系", () => {
  it("点が1個しかない", () => {
    const xml = `<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>
      <trkpt lat="35" lon="135"><ele>100</ele><time>2026-01-01T00:00:00Z</time></trkpt>
    </trkseg></trk></gpx>`;
    expect(() => parseGpxText(xml, "x")).toThrow(GpxParseError);
    expect(() => parseGpxText(xml, "x")).toThrow(/1 個しかありません/);
  });

  it("<ele> がない点は max_height_m=null、警告あり", () => {
    const xml = `<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>
      <trkpt lat="35" lon="135"><time>2026-01-01T00:00:00Z</time></trkpt>
      <trkpt lat="35.001" lon="135"><time>2026-01-01T00:01:00Z</time></trkpt>
    </trkseg></trk></gpx>`;
    const r = parseGpxText(xml, "x");
    expect(r.max_height_m).toBeNull();
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/max_height_m を null/);
  });

  it("解釈できない <time>", () => {
    const xml = `<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>
      <trkpt lat="35" lon="135"><time>not-a-date</time></trkpt>
      <trkpt lat="35.001" lon="135"><time>also-bad</time></trkpt>
    </trkseg></trk></gpx>`;
    expect(() => parseGpxText(xml, "x")).toThrow(GpxParseError);
    expect(() => parseGpxText(xml, "x")).toThrow(/解釈できません/);
  });
});
