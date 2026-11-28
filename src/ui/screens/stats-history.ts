// stats-history 画面（戦績：ポイント履歴）。自分のチームの出来事だけを新しい順に出す。
//
// 出来事は engine の replay が順に処理するときに記録したもの（state.history）を使う。
// 履歴のためにルールを別計算しない。表示名は nameOf で引くので、名前を変えると過去の行も変わる。
import type { RouterContext } from "../router";
import { buildStatsShell } from "../stats-shell";
import { loadGame } from "../stats-data";
import { fmtDateJa, fmtTimeJa, jstDateOf } from "../format";
import { relativeDay, todayYmd } from "../stats-data";
import { nameOf } from "../../store/me";
import type { PointHistoryEntry } from "../../game/engine";

let el: HTMLElement | null = null;

export async function mount(root: HTMLElement, ctx: RouterContext): Promise<void> {
  const { me, state } = await loadGame();
  const shell = buildStatsShell(ctx, "history");
  el = shell.element;
  root.appendChild(el);

  const myTeamId = me?.team_id ?? "A";
  const balance = state.points[myTeamId] ?? 0;

  // 自分のチームの出来事だけ、新しい順
  const entries = state.history
    .filter((h) => h.team_id === myTeamId)
    .sort((a, b) => Date.parse(b.when) - Date.parse(a.when));

  const hasRealEvent = entries.some((h) => h.reason !== "base");

  // 日付ごとに区切る（新しい順を保つ）
  const groups: { day: string; rows: PointHistoryEntry[] }[] = [];
  for (const h of entries) {
    const ymd = jstDateOf(h.when);
    const last = groups[groups.length - 1];
    if (last && last.day === ymd) last.rows.push(h);
    else groups.push({ day: ymd, rows: [h] });
  }

  const today = todayYmd();
  const dayHeader = (ymd: string): string => {
    if (ymd === today || relativeDay(ymd, today) === "昨日") {
      const d = fmtDateJa(ymd + "T00:00:00Z").slice(0, -3); // 「M/D」部分
      return `${relativeDay(ymd, today)} ${d}`;
    }
    return fmtDateJa(ymd + "T00:00:00Z");
  };

  const groupsHtml = groups.map((g) => {
    const rows = g.rows.map((h) => rowHtml(h)).join("");
    return `<h2 class="history-day">${dayHeader(g.day)}</h2>${rows}`;
  }).join("");

  const emptyBanner = hasRealEvent ? "" :
    `<p class="history-empty">まだ記録がありません。最初の飛行ログを登録しましょう。</p>`;

  shell.body.innerHTML = `
    <div class="history-head">
      <div class="history-balance">
        <span class="stats-label">Team ${myTeamId} のポイント</span>
        <span class="history-balance-val"><b class="num">${balance}</b> pt</span>
      </div>
      <span class="history-note">チームの誰でも使える</span>
    </div>
    ${emptyBanner}
    <div class="history-list">${groupsHtml}</div>
  `;
}

function rowHtml(h: PointHistoryEntry): string {
  const plus = h.delta > 0;
  // 撃たれた側（missile_hit）は増減なし → 「±0 pt」。それ以外は +／−。
  const amount = h.delta === 0 ? "±0 pt" : `${plus ? "+" : "−"}${Math.abs(h.delta)} pt`;
  const who = whoText(h);
  const time = fmtTimeJa(h.when);
  const whoLine = who ? `${who}・${time}` : time;
  return `
    <div class="history-row">
      <span class="history-icon ${plus ? "pos" : "neg"}">${iconFor(h)}</span>
      <div class="history-what">
        <span class="history-what-main">${escapeHtml(whatText(h))}</span>
        <span class="history-who">${escapeHtml(whoLine)}</span>
      </div>
      <span class="num history-amount ${plus ? "pos" : "neg"}">${amount}</span>
    </div>`;
}

function whatText(h: PointHistoryEntry): string {
  const where = h.roomLabel ?? "マス";
  switch (h.reason) {
    case "log":
      return `${h.minutes ?? 0}分 飛行`;
    case "claim": {
      const base = h.stolen
        ? `Team ${h.victimTeam} のマスを奪った`
        : `${where} のマスを取った`;
      return h.demo ? `${base}（デモ用）` : base;
    }
    case "room_bonus":
      return `${h.roomLabel ?? "部屋"} ボーナス`;
    case "base":
      return "開始ポイント";
    case "missile":
      return h.missileResult === "neutralized" ? `${where} を中立に戻した（ミサイル）`
        : h.missileResult === "cracked" ? `${where} のシールドにひびを入れた`
        : `${where} のシールドを壊した`;
    case "shield":
      return `${where} にシールドを張った`;
    case "missile_hit":
      return h.missileResult === "neutralized" ? `Team ${h.byTeam} に ${where} を中立に戻された`
        : h.missileResult === "cracked" ? `Team ${h.byTeam} に ${where} のシールドをひび割られた`
        : `Team ${h.byTeam} に ${where} のシールドを壊された`;
    default:
      return h.note;
  }
}

function whoText(h: PointHistoryEntry): string {
  if (h.reason === "base") return "チーム";
  return h.user_id ? nameOf(h.user_id) : "";
}

const ICON_PROP = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8 8l8 8M16 8l-8 8"/></svg>`;
const ICON_GRID = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1" fill="currentColor"/></svg>`;
const ICON_STAR = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/></svg>`;
// ミサイル（斜めに飛ぶロケット）とシールド（盾）。履歴でアイテムを見分けるために分ける。
const ICON_MISSILE = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4l6 6-9 9-4 1 1-4z"/><path d="M4 20l3-3"/><path d="M12.5 5.5l6 6"/></svg>`;
const ICON_SHIELD = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/></svg>`;

function iconFor(h: PointHistoryEntry): string {
  if (h.reason === "log") return ICON_PROP;
  if (h.reason === "room_bonus" || h.reason === "base") return ICON_STAR;
  if (h.reason === "missile" || h.reason === "missile_hit") return ICON_MISSILE;
  if (h.reason === "shield") return ICON_SHIELD;
  return ICON_GRID;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] ?? c));
}

export function unmount(): void {
  el?.remove();
  el = null;
}
