// いまの盤面の現況（BoardSummary）を取り出す。
// 現況の集計そのものは game/summary の getBoardSummary が担当する。ここは
// 「保存先からイベントを読む → engine で再生する → 集計する」をつなぐだけ。
// ルールや集計をここに書き直さない（CLAUDE.md：ルールの二重化はしない）。
import { LocalStore } from "../../store/local";
import { replay } from "../../game/engine";
import { b9f } from "../../boards/b9f";
import { getBoardSummary } from "../../game/summary";
import type { BoardSummary } from "../../game/summary";

/** いまの現況を読み込む。保存先は LocalStore（Supabase 未設定時の既定）。 */
export async function loadBoardSummary(): Promise<BoardSummary> {
  const store = new LocalStore();
  const { season, teams, members } = await store.loadSeason();
  const { logs, moves } = await store.loadEvents(season.id);
  // engine の人数補正は「参加時刻」と本人判定（id）を見るので、Member から必要分だけ渡す。
  const memberJoins = members.map((m) => ({ id: m.id, team_id: m.team_id, joined_at: m.joined_at }));
  const state = replay(b9f, season, teams, logs, moves, memberJoins);
  return getBoardSummary(state);
}
