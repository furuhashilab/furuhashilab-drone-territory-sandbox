// テスト用：合成の DJI ログを作る。
// poc/dji-summary-spike/make-log.mjs の TypeScript 移植。
// シリアル・座標・住所は明らかなダミー値。
import { xorKey } from "../src/flightlog/dji-summary";

const DETAILS_SIZE = 380;

type MakeDetailsOpts = {
  version: number;
  startIso: string;
  distanceRaw: number;
  durationMs?: number;
  maxHeight?: number;
  productCode?: number;  // 機種コード（既定 182＝Neo）。対応表にない値のテストにも使う
  aircraftName?: string; // 機体名（既定 "DJI Neo"）
};

function makeDetails(opts: MakeDetailsOpts): Uint8Array {
  const {
    startIso, distanceRaw, durationMs = 241000, maxHeight = 5.0,
    productCode = 182, aircraftName = "DJI Neo",
  } = opts;
  const buf = new ArrayBuffer(DETAILS_SIZE);
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  const enc = new TextEncoder();
  const put = (off: number, s: string, len: number) =>
    u8.set(enc.encode(s).subarray(0, len), off);

  put(0, "DUMMY STREET", 20); // 住所（読まないこと）
  dv.setBigInt64(91, BigInt(Date.parse(startIso)), true);
  dv.setFloat64(99, 135.0, true);  // 経度（ダミー）
  dv.setFloat64(107, 35.0, true);  // 緯度（ダミー）
  dv.setFloat32(115, distanceRaw, true);
  dv.setInt32(119, durationMs, true);
  dv.setFloat32(123, maxHeight, true);
  dv.setFloat32(127, 1.1045360565185547, true);
  dv.setFloat32(131, 0.5, true);
  dv.setBigInt64(139, 1552n, true); // video_time（使わない）
  dv.setUint8(271, productCode); // 既定は 182（DJI Neo）
  put(280, aircraftName, 32);
  put(312, "DUMMYSN000000001", 16);
  dv.setUint8(376, 1); // iOS
  u8.set([1, 21, 2], 377);
  return u8;
}

export type MakeLogOpts = MakeDetailsOpts & { seed?: number };

/** ファイル全体を作る。version 13 以降は概要を補助ブロックに入れて XOR をかける */
export function makeLog(opts: MakeLogOpts): ArrayBuffer {
  const { version, seed = 0x5a } = opts;
  const details = makeDetails(opts);
  const prefix = new Uint8Array(100);
  prefix[10] = version;

  if (version >= 13) {
    const signature = new Uint8Array(16).fill(0xee);
    const plain = new Uint8Array(1 + 2 + details.length + 2 + signature.length);
    plain[0] = 1; // version_data
    plain[1] = details.length & 0xff; plain[2] = details.length >> 8;
    plain.set(details, 3);
    plain[3 + details.length] = signature.length;
    plain.set(signature, 5 + details.length);
    const key = xorKey(seed, 0);
    const size = 1 + plain.length;
    const block = new Uint8Array(3 + size);
    block[0] = 0; block[1] = size & 0xff; block[2] = size >> 8;
    block[3] = seed;
    plain.forEach((b, i) => { block[4 + i] = b ^ key[i % 8]; });
    const tail = new Uint8Array(64).fill(0xab);
    const out = new Uint8Array(100 + block.length + tail.length);
    out.set(prefix); out.set(block, 100); out.set(tail, 100 + block.length);
    new DataView(out.buffer).setBigUint64(0, BigInt(100 + block.length + 5), true);
    return out.buffer;
  }
  if (version === 12) {
    const out = new Uint8Array(100 + details.length + 64);
    out.set(prefix); out.set(details, 100);
    return out.buffer;
  }
  // version 6〜11：概要はファイルの後ろ側、位置は先頭に書いてある
  const offset = 512;
  const out = new Uint8Array(offset + details.length);
  out.set(prefix); out.set(details, offset);
  new DataView(out.buffer).setBigUint64(0, BigInt(offset), true);
  return out.buffer;
}
