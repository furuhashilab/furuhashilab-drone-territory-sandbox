// 中身から形式を判定する（② flightparse と同じく、拡張子ではなく中身で）
// BOM と空白を飛ばした最初の文字で判定する
export type FileFormat = "gpx" | "json" | "dji";

export function sniff(bytes: Uint8Array): FileFormat {
  let i = 0;
  // UTF-8 BOM をスキップ
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3;
  // 空白文字をスキップ
  while (i < bytes.length && [0x20, 0x09, 0x0a, 0x0d].includes(bytes[i])) i++;
  if (bytes[i] === 0x3c) return "gpx";  // '<'
  if (bytes[i] === 0x7b) return "json"; // '{'
  return "dji";
}
