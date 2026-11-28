// flightparse（Go CLI）が出力した FlightRecord JSON → FlightRecord
// 必須項目が欠けたらエラーを投げる（PR #21 と同じ）
import type { FlightRecord } from "./types";

export class FlightRecordJsonError extends Error {}

const REQUIRED = ["source", "parse_level", "started_at", "ended_at", "duration_sec", "file_sha256"] as const;

export function parseFlightRecordJson(text: string): FlightRecord {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new FlightRecordJsonError("JSON の解析に失敗しました");
  }
  for (const key of REQUIRED) {
    if (!(key in obj) || obj[key] === undefined || obj[key] === null) {
      throw new FlightRecordJsonError(`必須項目 "${key}" がありません`);
    }
  }
  // track が無ければ空配列、warnings が無ければ空配列
  return {
    source: obj["source"] as "gpx" | "dji",
    parse_level: obj["parse_level"] as "summary" | "full",
    started_at: String(obj["started_at"]),
    ended_at: String(obj["ended_at"]),
    duration_sec: Number(obj["duration_sec"]),
    distance_m: Number(obj["distance_m"] ?? 0),
    max_height_m: obj["max_height_m"] != null ? Number(obj["max_height_m"]) : null,
    aircraft_name: obj["aircraft_name"] != null ? String(obj["aircraft_name"]) : null,
    aircraft_id: obj["aircraft_id"] != null ? String(obj["aircraft_id"]) : null,
    file_sha256: String(obj["file_sha256"]),
    track: Array.isArray(obj["track"]) ? (obj["track"] as FlightRecord["track"]) : [],
    warnings: Array.isArray(obj["warnings"]) ? (obj["warnings"] as string[]) : [],
  };
}

export async function parseFlightRecordJsonFile(file: File): Promise<FlightRecord> {
  const text = await file.text();
  return parseFlightRecordJson(text);
}
