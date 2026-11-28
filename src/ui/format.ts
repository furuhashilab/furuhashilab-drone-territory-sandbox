// 画面で使う時刻・時間の整形（表示だけ。ポイントや上限などの規則は含めない）。
// 時刻はすべて日本時間（JST）で表示する。保存されているのは UTC の ISO 文字列。
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const WEEKDAYS_JA = ["日", "月", "火", "水", "木", "金", "土"];

/** 飛行時間を mm:ss で返す（分は 60 を超えてもよい。例：906秒 → "15:06"）。 */
export function fmtClock(durationSec: number): string {
  const sec = Math.max(0, Math.floor(durationSec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** 分を「N時間M分」/「M分」で返す（例：63 → "1時間3分"、48 → "48分"）。 */
export function fmtHM(minutes: number): string {
  const min = Math.max(0, Math.floor(minutes));
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}分`;
  if (m === 0) return `${h}時間`;
  return `${h}時間${m}分`;
}

/**
 * シーズンの期間を「◯年◯月〜◯月」で返す（例："2026年1月〜12月"）。
 * 年をまたぐときは終わり側にも年を付ける（例："2025年11月〜2026年2月"）。
 * 「あと N 日」より、いつからいつまでの開催かが一目で分かる。
 */
export function fmtSeasonRange(startIso: string, endIso: string): string {
  const s = new Date(Date.parse(startIso) + JST_OFFSET_MS);
  const e = new Date(Date.parse(endIso) + JST_OFFSET_MS);
  const sy = s.getUTCFullYear();
  const sm = s.getUTCMonth() + 1;
  const ey = e.getUTCFullYear();
  const em = e.getUTCMonth() + 1;
  if (sy === ey) return `${sy}年${sm}月〜${em}月`;
  return `${sy}年${sm}月〜${ey}年${em}月`;
}

/** ISO 文字列を JST の「M/D（曜）」で返す（例："11/28（土）"）。 */
export function fmtDateJa(iso: string): string {
  const jst = new Date(Date.parse(iso) + JST_OFFSET_MS);
  const m = jst.getUTCMonth() + 1;
  const d = jst.getUTCDate();
  const w = WEEKDAYS_JA[jst.getUTCDay()];
  return `${m}/${d}（${w}）`;
}

/** ISO 文字列を JST の「HH:MM」で返す（例："12:10"）。 */
export function fmtTimeJa(iso: string): string {
  const jst = new Date(Date.parse(iso) + JST_OFFSET_MS);
  const hh = String(jst.getUTCHours()).padStart(2, "0");
  const mm = String(jst.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/** JST の日付文字列（"YYYY-MM-DD"）を返す。 */
export function jstDateOf(iso: string): string {
  return new Date(Date.parse(iso) + JST_OFFSET_MS).toISOString().slice(0, 10);
}

/** now を含む週の月曜 0:00（JST）を、UTC の Date で返す。「今週」の境目に使う。 */
export function jstWeekStart(now: Date): Date {
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const dow = (jst.getUTCDay() + 6) % 7; // 月曜=0 … 日曜=6
  jst.setUTCHours(0, 0, 0, 0);
  jst.setUTCDate(jst.getUTCDate() - dow);
  return new Date(jst.getTime() - JST_OFFSET_MS);
}
