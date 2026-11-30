// チームでまだ決まっていない「叩き台」の設定値を1か所にまとめる。
// 値を変えるときはここだけ直す。関連する論点は docs/requirements-v1.0.md を参照。
// （CLAUDE.md：未決定のことは勝手に決めず、設定値にして同じ場所にまとめる）

// チームの定員（人数）。
// 各チーム最大 4 人・合計最大 8 人。数えるのは実際に参加した人だけ（架空メンバーは置かない）。
// 人数差は engine 側の倍率（calcTeamMultiplier）で埋めるので、同数である必要はない。
export const TEAM_CAPACITY = {
  perTeam: 4, // 叩き台：各チーム最大4人
  total: 8, // 叩き台：合計最大8人
} as const;

// シーズンの開始日・終了日（U-15 未決定）。盤面の「第1シーズン・◯年◯月〜◯月」表示や
// 現況の「残り日数」に使う。日本時間の日付として解釈できるよう +09:00 を付ける。
// 日付が決まったらここだけ直す（表示は自動で変わる）。
export const SEASON_STARTS_AT = "2026-01-01T00:00:00+09:00"; // 叩き台
export const SEASON_ENDS_AT = "2026-12-31T23:59:59+09:00"; // 叩き台

// 通算飛行時間の「次の節目」（時間）。登録画面と戦績で「あと n分」を出すのに使う。
// 達成感のための目安で、ポイントや陣取りには影響しない。
export const FLIGHT_MILESTONE_HOURS = [1, 3, 5, 10, 20, 50, 100] as const; // 叩き台

// アイテムの値段（ポイント）。デモ後に山﨑が決めた叩き台で、チーム未承認。
// ・ミサイル：相手チームのマスを1つ選んで撃つ（中立に戻す／シールドを削る）。
// ・シールド：自分のマスを1つ選んで張る（普通の奪取を防ぐ。ミサイルでのみ壊れる）。
// ここが唯一の値段の出どころ。rules.ts の DEFAULT_RULES がこの値を読み、
// engine・precheck・画面はすべて season.rules 経由で参照する（値の二重化をしない）。
// 1週間の試算で見直す予定（docs/requirements-v1.0.md U-20）。
export const MISSILE_COST = 20; // 叩き台
export const SHIELD_COST = 20; // 叩き台

// 倍率の人数を「いつの時点」で数えるか（U-14 付近、未決定）。
// "flight_time"＝飛んだ時刻（started_at）の人数、"registration"＝登録時刻（created_at）の人数。
// 飛んだ時刻にすると、相手チームに人が増えるのを待って登録して倍率を上げる、といった操作を防げる。
// rules.ts の DEFAULT_RULES がこの値を読み、engine・precheck は season.rules 経由で参照する。
export const MULTIPLIER_BASIS = "flight_time" as const; // 叩き台

// チームに参加する前（参加日の0時JSTより前）の飛行をポイントに数えるか（U-14 付近、未決定）。
// false にすると、シーズン途中で参加した人が参加前の数か月分をまとめて登録しても点にならない。
// シーズン期間外と同じ扱い（記録は残すが0pt、理由を表示）。
export const COUNT_PRE_JOIN_FLIGHTS = false; // 叩き台
