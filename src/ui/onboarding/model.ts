// オンボーディング画面の「言葉づかい」を決める純粋関数。
// 画面（DOM）から切り離して単体テストできるよう、ここには副作用を置かない。
// ルールの計算（倍率など）は game/engine の関数を呼ぶだけにして、ここで数え直さない。
import type { BoardSummary } from "../../game/summary";
import { calcTeamMultiplier } from "../../game/engine";
import type { TeamId } from "../../store/me";

/** 現況から各チームの人数を取り出す（倍率計算の入力）。 */
export function headcountsOf(summary: BoardSummary): Record<string, number> {
  return { A: summary.members.A, B: summary.members.B };
}

/**
 * まだ「動き」がないか。
 * デモは 0 人から始まり、その時点では盤面は各チームの基地だけ（＝実質なにも起きていない）。
 * 盤面のマス数は基地を含むため 0 にはならないので、「誰も参加していない」を動きなしの合図にする。
 */
export function hasActivity(summary: BoardSummary): boolean {
  return summary.members.A + summary.members.B > 0;
}

/** 現況バーの短い言葉：「Team A がリード」「いまは同点」「まだ動きはありません」。 */
export function statusHeadline(summary: BoardSummary): string {
  if (!hasActivity(summary)) return "まだ動きはありません";
  if (summary.lead === "draw") return "いまは同点";
  return `Team ${summary.lead} がリード`;
}

/** 現況シートの詳しい言葉：「Team A が 3マス リード」など。 */
export function statusDetail(summary: BoardSummary): string {
  if (!hasActivity(summary)) return "まだ動きはありません";
  if (summary.lead === "draw") return "いまは同点";
  return `Team ${summary.lead} が ${summary.leadDiff}マス リード`;
}

/**
 * そのチームの人数倍率の表示（「×4/3」）。同人数で倍率が 1 のときは null（出さない）。
 * 倍率は engine の calcTeamMultiplier を唯一の出どころにする（画面で計算しない）。
 */
export function teamMultiplierLabel(headcounts: Record<string, number>, team: TeamId): string | null {
  const [num, den] = calcTeamMultiplier(headcounts, team);
  if (num === den) return null;
  return `×${num}/${den}`;
}

/** 名前の頭文字（絵文字や結合文字でも 1 文字目を安全に取る）。空なら「?」。 */
export function initialOf(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  return Array.from(trimmed)[0];
}

/** チームの色を表すトークン変数名（チーム色は tokens.css の --team-a / --team-b だけ）。 */
export function teamColorVar(team: TeamId): string {
  return team === "A" ? "var(--team-a)" : "var(--team-b)";
}
