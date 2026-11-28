// stats-me 画面（戦績：自分）。何も登録しなくても見返せる記録。
import type { RouterContext } from "../router";
import { buildStatsShell } from "../stats-shell";
import {
  loadGame, sumSec, thisWeek, flightDays, currentStreak,
  grassLevel, addDays, todayYmd,
} from "../stats-data";
import { fmtClock, fmtHM, fmtDateJa, fmtTimeJa, jstDateOf, jstWeekStart } from "../format";
import { FLIGHT_MILESTONE_HOURS } from "../../config/settings";

let el: HTMLElement | null = null;

export async function mount(root: HTMLElement, ctx: RouterContext): Promise<void> {
  const { me, logs, state } = await loadGame();
  const shell = buildStatsShell(ctx, "me");
  el = shell.element;
  root.appendChild(el);

  const myLogs = me ? logs.filter((l) => l.user_id === me.id) : [];
  myLogs.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));

  if (myLogs.length === 0) {
    shell.body.innerHTML = `
      <div class="stats-empty">
        <p>まだ飛行ログがありません</p>
        <button class="btn-primary stats-empty-btn">飛行ログを登録</button>
      </div>`;
    shell.body.querySelector(".stats-empty-btn")!.addEventListener("click", () => ctx.navigate("register"));
    return;
  }

  const totalMin = Math.floor(sumSec(myLogs) / 60);
  const weekMin = Math.floor(sumSec(thisWeek(myLogs)) / 60);
  const streak = currentStreak(flightDays(myLogs));
  const longestSec = myLogs.reduce((m, l) => Math.max(m, l.duration_sec), 0);

  // 次の節目
  const nextHour = FLIGHT_MILESTONE_HOURS.find((h) => h * 60 > totalMin);
  const nextText = nextHour
    ? `次の節目「${nextHour}時間」まで あと${nextHour * 60 - totalMin}分`
    : "すべての節目を達成";

  // 草カレンダー（最近4週間：今週の月曜から3週さかのぼった月曜〜）
  const today = todayYmd();
  const weekStartYmd = jstDateOf(jstWeekStart(new Date()).toISOString());
  const gridStart = addDays(weekStartYmd, -21);
  const minByDay = new Map<string, number>();
  for (const l of myLogs) {
    const d = jstDateOf(l.started_at);
    minByDay.set(d, (minByDay.get(d) ?? 0) + Math.max(0, l.duration_sec) / 60);
  }
  let flewCount = 0;
  const dayCells: string[] = [];
  for (let i = 0; i < 28; i++) {
    const ymd = addDays(gridStart, i);
    const future = ymd > today;
    const min = minByDay.get(ymd) ?? 0;
    if (min > 0) flewCount++;
    const cls = ["grass-cell", `grass-l${grassLevel(min)}`, future ? "grass-future" : "", ymd === today ? "grass-today" : ""]
      .filter(Boolean).join(" ");
    dayCells.push(`<div class="${cls}" title="${ymd}"></div>`);
  }
  const rangeLabel = `${fmtDateJa(gridStart + "T00:00:00Z").slice(0, -3)} 〜 ${fmtDateJa(today + "T00:00:00Z").slice(0, -3)}`;

  // 最近のフライト（上限にかかった行には「ポイントは30分まで」）
  const recent = myLogs.slice(0, 12).map((l) => {
    const capped = state.perLog[l.id]?.capped ?? false;
    return `
      <div class="recent-row">
        <span class="recent-when">${fmtDateJa(l.started_at)}${fmtTimeJa(l.started_at)}</span>
        <span class="recent-dur">
          <span class="num">${fmtClock(l.duration_sec)}</span>
          ${capped ? '<span class="recent-cap">ポイントは30分まで</span>' : ""}
        </span>
      </div>`;
  }).join("");

  shell.body.innerHTML = `
    <div class="stats-section">
      <span class="stats-label">通算飛行時間</span>
      <div class="stats-big num">${fmtHM(totalMin)}</div>
      <span class="stats-sub">${nextText}</span>
    </div>

    <div class="stats-tiles">
      <div class="stats-tile"><span class="stats-tile-label">今週</span><span class="num stats-tile-val">${fmtHM(weekMin)}</span></div>
      <div class="stats-tile"><span class="stats-tile-label">連続</span><span class="num stats-tile-val">${streak}日</span></div>
      <div class="stats-tile"><span class="stats-tile-label">最長フライト</span><span class="num stats-tile-val">${fmtClock(longestSec)}</span></div>
    </div>

    <div class="stats-section">
      <div class="stats-head-row">
        <h2 class="stats-h2">最近4週間</h2>
        <div class="grass-legend"><span>少</span><i class="grass-l0"></i><i class="grass-l1"></i><i class="grass-l2"></i><i class="grass-l3"></i><span>多</span></div>
      </div>
      <div class="grass-wrap">
        <div class="grass">
          <div class="grass-dow"><span>月</span><span>火</span><span>水</span><span>木</span><span>金</span><span>土</span><span>日</span></div>
          <div class="grass-grid">${dayCells.join("")}</div>
        </div>
        <div class="grass-side">
          <span>飛んだ日 <b class="num">${flewCount}</b>日</span>
          <span>${rangeLabel}</span>
          <span>枠は今日</span>
        </div>
      </div>
    </div>

    <div class="stats-section">
      <h2 class="stats-h2">最近のフライト</h2>
      <div class="recent-list">${recent}</div>
    </div>
  `;
}

export function unmount(): void {
  el?.remove();
  el = null;
}
