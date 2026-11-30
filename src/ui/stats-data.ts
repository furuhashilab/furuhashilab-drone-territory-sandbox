// 戦績の3タブで共通して使うデータ読み込みと集計（表示のための集計だけ）。
// ポイント・上限・倍率などの規則は engine に任せ、ここでは飛んだ時間や日数を数えるだけ。
import { LocalStore } from "../store/local";
import type { Me, Member } from "../store/types";
import type { LogEvent, MoveEvent, Season, Team, GameState, MemberJoin } from "../game/engine";
import { replay } from "../game/engine";
import { b9f } from "../boards/b9f";
import { jstDateOf, jstWeekStart } from "./format";

export type GameContext = {
  store: LocalStore;
  me: Me | null;
  season: Season;
  teams: Team[];
  members: Member[];
  logs: LogEvent[];   // 無効化されていないログだけ
  moves: MoveEvent[];
  state: GameState;
};

/** 現在の盤面・ログ・メンバーをまとめて読み込む。 */
export async function loadGame(): Promise<GameContext> {
  const store = new LocalStore();
  const me = await store.me();
  const { season, teams, members } = await store.loadSeason();
  const { logs, moves } = await store.loadEvents(season.id);
  const activeLogs = logs.filter((l) => !l.voided_at);
  const memberJoins: MemberJoin[] = members.map((m) => ({ id: m.id, team_id: m.team_id, joined_at: m.joined_at }));
  const state = replay(b9f, season, teams, logs, moves, memberJoins);
  return { store, me, season, teams, members, logs: activeLogs, moves, state };
}

// 「飛んだ時間」を数えるのに必要な最小限の形。
// 登録済みのログ（LogEvent）も、これから登録する記録（FlightRecord）も、
// 同じ「今週」判定・合計に渡せるようにするための共通の型。
export type TimedFlight = { started_at: string; duration_sec: number };

/** 秒の合計。 */
export function sumSec(flights: TimedFlight[]): number {
  return flights.reduce((s, f) => s + Math.max(0, f.duration_sec), 0);
}

/**
 * 今週（月曜 0:00 JST 以降）に始まったものだけを返す。「今週」の唯一の決め方。
 * 戦績（stats-me / stats-team）も登録画面も、必ずこの関数を通す（判定を二重に書かない）。
 */
export function thisWeek<T extends TimedFlight>(flights: T[], now = new Date()): T[] {
  const start = jstWeekStart(now).getTime();
  return flights.filter((f) => Date.parse(f.started_at) >= start);
}

/** 今週に飛んだ秒数の合計（thisWeek + sumSec）。 */
export function thisWeekSec(flights: TimedFlight[], now = new Date()): number {
  return sumSec(thisWeek(flights, now));
}

/** 飛んだ日（JST）の集合。 */
export function flightDays(logs: LogEvent[]): Set<string> {
  return new Set(logs.map((l) => jstDateOf(l.started_at)));
}

/** YYYY-MM-DD を n 日ずらす。 */
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 今日（JST）の日付文字列。 */
export function todayYmd(now = new Date()): string {
  return jstDateOf(now.toISOString());
}

/**
 * 今の連続日数：今日（飛んでいなければ昨日）から、飛んだ日がとぎれるまで数える。
 * 誰かが飛んでいればよい「チームの連続」にも、同じ関数を使う。
 */
export function currentStreak(days: Set<string>, today = todayYmd()): number {
  let start = today;
  if (!days.has(start)) {
    const yesterday = addDays(today, -1);
    if (!days.has(yesterday)) return 0;
    start = yesterday;
  }
  let streak = 0;
  let cursor = start;
  while (days.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** 草カレンダーの濃さ（0〜3）。分数が多いほど濃い。 */
export function grassLevel(minutes: number): number {
  if (minutes <= 0) return 0;
  if (minutes < 15) return 1;
  if (minutes < 30) return 2;
  return 3;
}

/** 「今日」「昨日」「N日前」。 */
export function relativeDay(ymd: string, today = todayYmd()): string {
  if (ymd === today) return "今日";
  if (ymd === addDays(today, -1)) return "昨日";
  const diff = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${ymd}T00:00:00Z`)) / (24 * 3600 * 1000),
  );
  if (diff > 1) return `${diff}日前`;
  return ymd;
}
