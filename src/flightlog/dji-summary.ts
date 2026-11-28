// DJI の飛行ログ（FlightRecord_*.txt）の「概要（details）」をブラウザだけで読む。
// poc/dji-summary-spike/dji-summary.mjs を TypeScript に移植したもの。
//
// 並びと XOR の方式は lvauvillier/dji-log-parser（MIT）の
// src/layout/{prefix,auxiliary,details}.rs と src/decoder.rs に合わせた。
import type { FlightRecord } from "./types";
import { validate } from "./validate";

// 概要の中での位置（概要の先頭からのバイト数）。version 6 以降で共通。
const OFF = {
  startTime: 91,         // i64 ミリ秒（UTC）
  totalDistance: 115,    // f32。version 14 は km、それ以前は m
  totalTime: 119,        // i32 ミリ秒
  maxHeight: 123,        // f32 m（離陸地点からの相対高度）
  maxHorizontalSpeed: 127, // f32 m/s
  maxVerticalSpeed: 131,   // f32 m/s
  productType: 271,      // u8
  aircraftName: 280,     // 32 バイトの文字列
  // aircraftSn: 312      読まない（シリアルはブラウザから出さない）
  appPlatform: 376,      // u8
  appVersion: 377,       // u8 × 3
};
const DETAILS_SIZE = 380;
const PREFIX_SIZE = 100;

const PRODUCT: Record<number, string> = {
  59: "Mavic Mini", 76: "Mini 2", 96: "Mini SE", 103: "Mini 3 Pro", 112: "Mini 3",
  113: "Mini 2 SE", 121: "Avata", 126: "Mini 4 Pro", 137: "Mavic 4 Pro", 139: "Mini 5 Pro",
  152: "Avata 2", 158: "Neo 2", 182: "Neo", 183: "Flip", 185: "Air 3S",
  67: "Mavic Air 2", 75: "Air 2S", 77: "Mavic 3", 111: "Mavic 3 Pro", 73: "FPV",
};
const PLATFORM: Record<number, string> = {
  1: "iOS", 2: "Android", 6: "DJI Fly", 10: "Windows", 11: "Mac", 12: "Linux",
};

export class NotDjiLogError extends Error {}

const MASK64 = (1n << 64n) - 1n;
const le8 = (v: bigint): Uint8Array =>
  Uint8Array.from({ length: 8 }, (_, i) => Number((v >> BigInt(8 * i)) & 0xffn));

/** CRC-64（Jones 多項式・反転あり・最後の XOR なし）。Rust の crc64 クレートと同じ */
export function crc64Jones(crc: bigint, bytes: Uint8Array | number[]): bigint {
  const POLY = 0x95ac9329ac4bc9b5n;
  for (const b of bytes) {
    crc ^= BigInt(b);
    for (let k = 0; k < 8; k++) crc = crc & 1n ? (crc >> 1n) ^ POLY : crc >> 1n;
  }
  return crc;
}

/** XOR の鍵（8 バイト）。中身の先頭1バイトと、ブロックの種類から決まる */
export function xorKey(firstByte: number, recordType: number): Uint8Array {
  const data = le8((0x123456789abcdef0n * BigInt(firstByte)) & MASK64);
  return le8(crc64Jones(BigInt((firstByte + recordType) & 0xff), data));
}

/** version 13 以降：補助ブロック（Info）を XOR で戻し、中の概要を取り出す */
function detailsFromAuxiliary(bytes: Uint8Array, start: number): Uint8Array {
  if (bytes[start] !== 0) throw new NotDjiLogError("概要のブロックが見つかりません");
  const size = bytes[start + 1] | (bytes[start + 2] << 8);
  const content = start + 3;
  if (size < 4 || content + size > bytes.length) {
    throw new NotDjiLogError("概要のブロックが途中で切れています");
  }
  const key = xorKey(bytes[content], 0);
  const decoded = new Uint8Array(size - 1);
  for (let i = 0; i < decoded.length; i++) decoded[i] = bytes[content + 1 + i] ^ key[i % 8];
  // decoded: [version_data u8][info_length u16][info_data ...][signature ...]
  const infoLength = decoded[1] | (decoded[2] << 8);
  if (infoLength < 135 || 3 + infoLength > decoded.length) {
    throw new NotDjiLogError("概要の長さを読み取れませんでした");
  }
  return decoded.subarray(3, 3 + infoLength);
}

function cString(bytes: Uint8Array, start: number, length: number): string {
  const slice = bytes.subarray(start, start + length);
  const end = slice.indexOf(0);
  return new TextDecoder("utf-8").decode(end < 0 ? slice : slice.subarray(0, end));
}

type DjiSummary = {
  logVersion: number;
  startedAt: Date;
  durationSec: number;
  distanceM: number;
  maxHeightM: number;
  maxHorizontalSpeedMps: number;
  maxVerticalSpeedMps: number;
  productCode: number;
  productName: string | null;
  aircraftName: string;
  appPlatform: string;
  appVersion: string;
};

/** DJI ログの概要を読む。シリアル・座標・住所は読み飛ばし、返さない。 */
export function readDjiSummary(buffer: ArrayBuffer): DjiSummary {
  const file = new Uint8Array(buffer);
  if (file.length < PREFIX_SIZE + 4) throw new NotDjiLogError("ファイルが小さすぎます");
  const head = new DataView(buffer);

  const version = head.getUint8(10);
  if (version < 6 || version > 30) {
    throw new NotDjiLogError(`DJI ログの形式を判別できません（version ${version}）`);
  }

  let raw: Uint8Array;
  if (version >= 13) {
    raw = detailsFromAuxiliary(file, PREFIX_SIZE);
  } else {
    const offset =
      version === 12 ? PREFIX_SIZE : Number(head.getBigUint64(0, true));
    if (!Number.isSafeInteger(offset) || offset + 135 > file.length) {
      throw new NotDjiLogError("概要の位置がファイルの範囲外です");
    }
    raw = file.subarray(offset, offset + DETAILS_SIZE);
  }

  // 足りない分は 0 で埋める（末尾のアプリ情報などが欠けていても飛行時間は読める）
  const bytes = new Uint8Array(DETAILS_SIZE);
  bytes.set(raw.subarray(0, DETAILS_SIZE));
  const dv = new DataView(bytes.buffer);

  const f32 = (o: number) => dv.getFloat32(o, true);
  const startMs = Number(dv.getBigInt64(OFF.startTime, true));
  const rawDistance = f32(OFF.totalDistance);
  const productCode = dv.getUint8(OFF.productType);
  const v = OFF.appVersion;

  const summary: DjiSummary = {
    logVersion: version,
    startedAt: new Date(startMs),
    durationSec: dv.getInt32(OFF.totalTime, true) / 1000,
    // version 14 は km で記録されている。× 1000 は倍精度で行う（pydjirecord の出力と一致させる）
    distanceM: version >= 14 ? rawDistance * 1000 : rawDistance,
    maxHeightM: f32(OFF.maxHeight),
    maxHorizontalSpeedMps: f32(OFF.maxHorizontalSpeed),
    maxVerticalSpeedMps: f32(OFF.maxVerticalSpeed),
    productCode,
    productName: PRODUCT[productCode] ?? null,
    aircraftName: cString(bytes, OFF.aircraftName, 32),
    appPlatform: PLATFORM[dv.getUint8(OFF.appPlatform)] ?? "不明",
    appVersion: [0, 1, 2].map((k) => bytes[v + k]).join("."),
  };

  // 壊れたファイルや別形式を、もっともらしい値かどうかで弾く
  const year = summary.startedAt.getUTCFullYear();
  // 未来の判定は「現在時刻 + 2日」まで許容（テスト環境での日時ズレ対応）
  if (!(year >= 2015 && startMs <= Date.now() + 2 * 86400e3)) {
    throw new NotDjiLogError("開始時刻を読み取れませんでした");
  }
  if (!(summary.durationSec >= 0 && summary.durationSec < 86400)) {
    throw new NotDjiLogError("飛行時間を読み取れませんでした");
  }
  if (!Number.isFinite(summary.distanceM) || !Number.isFinite(summary.maxHeightM)) {
    throw new NotDjiLogError("距離・高度を読み取れませんでした");
  }
  return summary;
}

/** ② の FlightRecord と同じ項目名で返す */
export function djiSummaryToFlightRecord(s: DjiSummary, fileSha256: string): FlightRecord {
  const ended = new Date(s.startedAt.getTime() + s.durationSec * 1000);
  return {
    source: "dji",
    parse_level: "summary",
    started_at: s.startedAt.toISOString(),
    ended_at: ended.toISOString(),
    duration_sec: s.durationSec,
    distance_m: s.distanceM,
    max_height_m: s.maxHeightM,
    aircraft_name: s.aircraftName || null,
    aircraft_id: null, // HMAC の鍵はブラウザに置けないため作らない
    file_sha256: fileSha256,
    track: [],
    warnings: validate(s.durationSec, s.distanceM, s.maxHeightM),
  };
}

export async function parseDji(file: File): Promise<FlightRecord> {
  const buffer = await file.arrayBuffer();
  const fileSha256 = await sha256hex(buffer);
  const summary = readDjiSummary(buffer);
  return djiSummaryToFlightRecord(summary, fileSha256);
}

async function sha256hex(buffer: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
