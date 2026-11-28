// stats-team 画面（戦績：チーム）。自分のチームのメンバーと、今週の飛行時間。
// 相手チームのメンバー一覧は出さない（今週の合計の棒だけ出す）。
import type { RouterContext } from "../router";
import { buildStatsShell } from "../stats-shell";
import { loadGame, sumSec, thisWeek, flightDays, currentStreak, relativeDay } from "../stats-data";
import { fmtHM, jstDateOf } from "../format";
import { calcTeamMultiplier } from "../../game/engine";
import type { Team } from "../../game/engine";
import type { Member } from "../../store/types";

let el: HTMLElement | null = null;

export async function mount(root: HTMLElement, ctx: RouterContext): Promise<void> {
  const { me, logs, teams, members } = await loadGame();
  const shell = buildStatsShell(ctx, "team");
  el = shell.element;
  root.appendChild(el);

  const myTeamId = me?.team_id ?? "A";
  // 自分のチームを先に、相手チームを後に並べる
  const ordered = [...teams].sort((a, b) => (a.id === myTeamId ? -1 : b.id === myTeamId ? 1 : 0));

  const headcounts: Record<string, number> = {};
  for (const t of teams) headcounts[t.id] = members.filter((m) => m.team_id === t.id).length;

  const weekLogs = thisWeek(logs);
  const teamWeekSec = (teamId: string) => sumSec(weekLogs.filter((l) => l.team_id === teamId));
  const maxTeamSec = Math.max(1, ...ordered.map((t) => teamWeekSec(t.id)));

  const teamBars = ordered.map((t: Team) => {
    const sec = teamWeekSec(t.id);
    return `
      <div class="team-week">
        <div class="team-week-head">
          <span class="team-week-name" style="color:${t.color}">Team ${t.id}（${headcounts[t.id]}人）</span>
          <span class="num team-week-time">${fmtHM(Math.floor(sec / 60))}</span>
        </div>
        <div class="team-week-bar"><div style="width:${(sec / maxTeamSec) * 100}%;background:${t.color}"></div></div>
      </div>`;
  }).join("");

  // 両チームに人がいて人数に差があるときだけ、少ない方の倍率を出す
  //（engine の calcTeamMultiplier をそのまま使う）。0 人のチームがあるときは出さない。
  let multNote = `<p class="team-note">実際に飛んだ時間。</p>`;
  const [cA, cB] = ordered.map((t) => headcounts[t.id]);
  if (cA > 0 && cB > 0 && cA !== cB) {
    const smaller = cA <= cB ? ordered[0] : ordered[1];
    const [num, den] = calcTeamMultiplier(headcounts, smaller.id);
    multNote = `<p class="team-note">実際に飛んだ時間。人数が少ないチームは ×${num}/${den} で数える（いまの倍率）。</p>`;
  }

  // 自分のチームのメンバー
  const myColor = teams.find((t) => t.id === myTeamId)?.color ?? "var(--team-a)";
  const myMembers = members.filter((m) => m.team_id === myTeamId);
  const memberWeekSec = (m: Member) => sumSec(weekLogs.filter((l) => l.user_id === m.id));
  const maxMemberSec = Math.max(1, ...myMembers.map(memberWeekSec));

  const memberRows = myMembers
    .map((m) => ({ m, sec: memberWeekSec(m) }))
    .sort((a, b) => b.sec - a.sec)
    .map(({ m, sec }) => {
      const isMe = m.id === me?.id;
      const theirLogs = logs.filter((l) => l.user_id === m.id);
      const lastYmd = theirLogs.length
        ? jstDateOf(theirLogs.reduce((a, b) => (Date.parse(a.started_at) > Date.parse(b.started_at) ? a : b)).started_at)
        : null;
      const lastText = lastYmd ? `最後に飛んだ日：${relativeDay(lastYmd)}` : "まだ飛んでいません";
      const barColor = isMe ? myColor : `${/^#[0-9a-fA-F]{6}$/.test(myColor) ? myColor + "66" : myColor}`;
      return `
        <div class="team-member${isMe ? " is-me" : ""}">
          <div class="team-member-id">
            <span class="team-member-name" style="${isMe ? `color:${myColor};font-weight:700` : ""}">${escapeHtml(m.display_name)}</span>
            <span class="team-member-last">${lastText}</span>
          </div>
          <div class="team-member-bar"><div style="width:${(sec / maxMemberSec) * 100}%;background:${barColor}"></div></div>
          <span class="num team-member-time">${fmtHM(Math.floor(sec / 60))}</span>
        </div>`;
    }).join("");

  // チームで連続（誰かが飛んでいる日）
  const teamStreak = currentStreak(flightDays(logs.filter((l) => l.team_id === myTeamId)));
  const streakNote = teamStreak > 0
    ? `チームで連続 <b>${teamStreak}日</b>、誰かが飛んでいます`
    : "まだ今シーズンの飛行がありません";

  shell.body.innerHTML = `
    <div class="stats-section">
      <h2 class="stats-h2">今週の飛行時間</h2>
      ${teamBars}
      ${multNote}
    </div>
    <div class="stats-section">
      <h2 class="stats-h2">Team ${myTeamId} のメンバー</h2>
      <div class="team-members">${memberRows}</div>
    </div>
    <div class="team-streak">${streakNote}</div>
  `;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] ?? c));
}

export function unmount(): void {
  el?.remove();
  el = null;
}
