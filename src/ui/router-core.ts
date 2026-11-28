// ルーターの純粋な部分（画面モジュールを import しないので、単体テストから軽く読める）。
import type { MemberInfo } from "../store/me";

export type ScreenId =
  | "intro"
  | "team"
  | "name"
  | "home"
  | "register"
  | "stats-me"
  | "stats-team"
  | "stats-history";

export const SCREEN_IDS: ScreenId[] = [
  "intro",
  "team",
  "name",
  "home",
  "register",
  "stats-me",
  "stats-team",
  "stats-history",
];

/**
 * 起動時の行き先を決める。
 * - メンバー情報がまだない → intro
 * - チームだけ決めて名前がまだ → name（閉じても name から再開できる）
 * - 名前まで決まっている → home
 */
export function decideStartScreen(me: MemberInfo | null): ScreenId {
  if (!me) return "intro";
  if (!me.display_name) return "name";
  return "home";
}

/** ハッシュ（"#/home" など）から画面 ID を取り出す。該当しなければ null。 */
export function parseHash(hash: string): ScreenId | null {
  const id = hash.replace(/^#\/?/, "");
  return (SCREEN_IDS as string[]).includes(id) ? (id as ScreenId) : null;
}
