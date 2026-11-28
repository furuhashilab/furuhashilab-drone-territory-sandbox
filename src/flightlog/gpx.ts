// GPX → FlightRecord（② worker/internal/gpx/gpx.go の移植）
// 結果が Go 実装と一致することを tests/gpx.test.ts で確認する
import type { FlightRecord, TrackPoint } from "./types";
import { validate } from "./validate";

const EARTH_RADIUS_M = 6_371_000;

export class GpxParseError extends Error {}

type GpxPoint = { lat: number; lon: number; ele: number | null; timeIso: string | null };

function parseXml(xmlStr: string): GpxPoint[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlStr, "application/xml");
  const parseErr = doc.querySelector("parsererror");
  if (parseErr) throw new GpxParseError(`GPX の解析に失敗しました: ${parseErr.textContent ?? ""}`);

  const trkpts = Array.from(doc.querySelectorAll("trkpt"));
  return trkpts.map((el, i) => {
    const lat = parseFloat(el.getAttribute("lat") ?? "");
    const lon = parseFloat(el.getAttribute("lon") ?? "");
    const eleEl = el.querySelector("ele");
    const timeEl = el.querySelector("time");
    if (isNaN(lat) || isNaN(lon)) {
      throw new GpxParseError(`${i + 1} 番目のトラックポイントの座標を読み取れません`);
    }
    return {
      lat,
      lon,
      ele: eleEl ? parseFloat(eleEl.textContent ?? "") : null,
      timeIso: timeEl ? (timeEl.textContent ?? "").trim() : null,
    };
  });
}

function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const phi1 = toRad(lat1), phi2 = toRad(lat2);
  const dPhi = toRad(lat2 - lat1), dLam = toRad(lon2 - lon1);
  const s1 = Math.sin(dPhi / 2), s2 = Math.sin(dLam / 2);
  const a = s1 * s1 + Math.cos(phi1) * Math.cos(phi2) * s2 * s2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

export async function parseGpx(file: File): Promise<FlightRecord> {
  const text = await file.text();
  const bytes = await file.arrayBuffer();
  const fileSha256 = await sha256hex(bytes);
  return parseGpxText(text, fileSha256);
}

// テストからも呼べるよう、テキスト文字列と sha256 を受け取る形にする
export function parseGpxText(xmlStr: string, fileSha256: string): FlightRecord {
  const points = parseXml(xmlStr);

  if (points.length < 2) {
    throw new GpxParseError(
      `GPX のトラックポイントが ${points.length} 個しかありません（2 個以上必要）`,
    );
  }

  // 時刻をパース（<time> がない点はエラー）
  const times: Date[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.timeIso === null) {
      throw new GpxParseError(`${i + 1} 番目のトラックポイントに <time> がありません`);
    }
    const t = new Date(p.timeIso);
    if (isNaN(t.getTime())) {
      throw new GpxParseError(
        `${i + 1} 番目のトラックポイントの <time> を解釈できません (${JSON.stringify(p.timeIso)})`,
      );
    }
    times.push(t);
  }

  const startedAt = times[0];
  const endedAt = times[times.length - 1];
  const durationSec = (endedAt.getTime() - startedAt.getTime()) / 1000;

  // 距離（haversine の合計）
  let distanceM = 0;
  for (let i = 1; i < points.length; i++) {
    distanceM += haversine(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon);
  }

  // 最高高度（最初の点の ele を 0 とした相対高度）
  const warnings: string[] = [];
  const hasEle = points.every((p) => p.ele !== null);
  let maxHeightM: number | null = null;
  const baseEle = hasEle ? (points[0].ele ?? 0) : 0;
  if (hasEle) {
    let max = 0;
    for (const p of points) {
      const rel = (p.ele ?? 0) - baseEle;
      if (rel > max) max = rel;
    }
    maxHeightM = max;
  } else {
    warnings.push("<ele> の無いトラックポイントがあるため max_height_m を null にしました");
  }

  // 経路
  const track: TrackPoint[] = points.map((p, i) => ({
    t: (times[i].getTime() - startedAt.getTime()) / 1000,
    lat: p.lat,
    lon: p.lon,
    alt_rel: p.ele !== null ? p.ele - baseEle : 0,
  }));

  warnings.push(...validate(durationSec, distanceM, maxHeightM));

  return {
    source: "gpx",
    parse_level: "full",
    started_at: startedAt.toISOString(),
    ended_at: endedAt.toISOString(),
    duration_sec: durationSec,
    distance_m: distanceM,
    max_height_m: maxHeightM,
    aircraft_name: null,
    aircraft_id: null,
    file_sha256: fileSha256,
    track,
    warnings,
  };
}

async function sha256hex(buffer: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
