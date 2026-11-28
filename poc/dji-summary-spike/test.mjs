// 合成した DJI ログ（シリアル・座標はダミー）で readDjiSummary を確かめる。
// 期待値は samples/dji/neo_2026-06-20_summary.json（PR #15）の値。
import assert from "node:assert/strict";
import { readDjiSummary, toFlightRecord, sniff, crc64Jones, NotDjiLogError } from "./dji-summary.mjs";
import { makeLog } from "./make-log.mjs";

const NEO = { startIso: "2026-06-20T23:51:37.922Z", distanceRaw: 0.10323981940746307 };
const enc = (s) => new TextEncoder().encode(s);

// CRC-64（Rust の crc64 クレートのテストと同じ値）
assert.equal(crc64Jones(0n, enc("123456789")), 0xe9c6d914c4b8d9can);
assert.equal(crc64Jones(0n, enc("12345")), 17326901458626182669n);
assert.equal(crc64Jones(17326901458626182669n, enc("6789")), 16845390139448941002n);
assert.equal(crc64Jones(0n, [1, 2, 3, 4, 5]), 18087688510130107988n);

// version 14（補助ブロック＋XOR、距離は km で記録）
for (const seed of [0x5a, 0x00, 0xff, 0x13]) {
  const s = readDjiSummary(makeLog({ version: 14, seed, ...NEO }));
  assert.equal(s.logVersion, 14);
  assert.equal(s.startedAt.toISOString(), "2026-06-20T23:51:37.922Z");
  assert.equal(s.durationSec, 241);
  assert.equal(s.distanceM, 103.23981940746307); // サンプル JSON と完全一致
  assert.equal(s.maxHeightM, 5);
  assert.equal(s.productName, "Neo");
  assert.equal(s.aircraftName, "DJI Neo");
  assert.equal(s.appPlatform, "iOS");
  assert.equal(s.appVersion, "1.21.2");
  const json = JSON.stringify(s);
  assert.ok(!json.includes("DUMMYSN"), "シリアルを返していない");
  assert.ok(!json.includes("STREET"), "住所を返していない");
  assert.ok(!("latitude" in s) && !("longitude" in s), "座標を返していない");
}

// FlightRecord の形（② PR #17 と同じ項目名・順番）
{
  const r = toFlightRecord(readDjiSummary(makeLog({ version: 14, ...NEO })), "ab".repeat(32));
  assert.equal(r.ended_at, "2026-06-20T23:55:38.922Z");
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(Object.keys(r), ["source", "parse_level", "started_at", "ended_at", "duration_sec",
    "distance_m", "max_height_m", "aircraft_name", "aircraft_id", "file_sha256", "track", "warnings"]);
}

// version 13（補助ブロック＋XOR、距離は m）／ version 12（そのまま、100 バイト目から）／ version 10（位置を先頭から読む）
assert.equal(readDjiSummary(makeLog({ version: 13, ...NEO, distanceRaw: 103.25 })).distanceM, 103.25);
assert.equal(readDjiSummary(makeLog({ version: 12, ...NEO, distanceRaw: 77.5 })).distanceM, 77.5);
{
  const s = readDjiSummary(makeLog({ version: 10, ...NEO, distanceRaw: 50 }));
  assert.equal(s.durationSec, 241);
  assert.equal(s.distanceM, 50);
}

// XOR を戻さずに読むと失敗すること（＝かき混ぜてあるログを素通ししていない）
{
  const buf = makeLog({ version: 14, ...NEO });
  new Uint8Array(buf)[103] ^= 0x01; // 鍵の元になる1バイトを壊す
  assert.throws(() => readDjiSummary(buf), NotDjiLogError);
}

// 形式の判定
assert.equal(sniff(enc("﻿  <?xml")), "xml");
assert.equal(sniff(enc('{"source":"dji"}')), "json");
assert.equal(sniff(new Uint8Array(makeLog({ version: 14, ...NEO }))), "binary");

// 壊れたファイル
assert.throws(() => readDjiSummary(new ArrayBuffer(50)), NotDjiLogError);
assert.throws(() => readDjiSummary(new Uint8Array(400).fill(0x41).buffer), NotDjiLogError); // ただのテキスト
assert.throws(() => readDjiSummary(makeLog({ version: 14, ...NEO, startIso: "1970-01-01T00:00:00Z" })), NotDjiLogError);
assert.throws(() => readDjiSummary(makeLog({ version: 14, ...NEO }).slice(0, 200)), NotDjiLogError); // 途中で切れている

// 警告（② と同じ閾値）
{
  const r = toFlightRecord(readDjiSummary(makeLog({ version: 14, ...NEO, maxHeight: 160 })), "x");
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /150 m/);
}

console.log("all tests passed");
