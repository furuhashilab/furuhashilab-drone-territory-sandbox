// 戦績シート（ui-design.md 4.4）
import type { GameState, Team } from "../game/engine";
import type { Member } from "../store/types";

type Tab = "me" | "team" | "history";

export class StatsSheet {
  private el: HTMLElement;
  private currentTab: Tab = "me";

  constructor(
    private teams: Team[],
    private members: Member[],
  ) {
    this.el = document.createElement("div");
    this.el.className = "sheet stats-sheet";
  }

  get element(): HTMLElement {
    return this.el;
  }

  show(state: GameState, myUserId: string, myTeamId: string, rules: { dailyCapMinutes: number }): void {
    this.render(state, myUserId, myTeamId, rules);
  }

  private render(state: GameState, myUserId: string, myTeamId: string, rules: { dailyCapMinutes: number }): void {
    const tabs: { id: Tab; label: string }[] = [
      { id: "me", label: "自分" },
      { id: "team", label: "チーム" },
      { id: "history", label: "ポイント履歴" },
    ];

    const tabsHtml = tabs.map((t) => `
      <button class="tab-btn${this.currentTab === t.id ? " active" : ""}" data-tab="${t.id}">${t.label}</button>
    `).join("");

    let bodyHtml = "";

    if (this.currentTab === "me") {
      const stats = state.memberStats[myUserId];
      const totalMin = stats?.countedMinutes ?? 0;
      const usedToday = totalMin; // 簡易版：今週の合計を表示
      const capRatio = Math.min(usedToday / rules.dailyCapMinutes, 1);

      bodyHtml = `
        <div class="stats-section">
          <div class="stats-label">今週の飛行時間</div>
          <div class="stats-display num">${totalMin}<span class="unit">分</span></div>
          <div class="daily-cap-bar">
            <div class="daily-cap-fill" style="width:${capRatio * 100}%;background:${this.teamColor(myTeamId)}"></div>
          </div>
          <div class="stats-label">今日の残り枠 ${Math.max(0, rules.dailyCapMinutes - usedToday)} 分</div>
        </div>
        <div class="stats-logs">
          ${(stats?.claimedCells ?? 0) > 0 ? `<div class="stats-row"><span>取得マス</span><span class="num">${stats.claimedCells}</span></div>` : ""}
          ${(stats?.earnedPoints ?? 0) > 0 ? `<div class="stats-row"><span>獲得ポイント</span><span class="num">${stats.earnedPoints} pt</span></div>` : ""}
        </div>
      `;
    } else if (this.currentTab === "team") {
      const rows = this.members.map((m) => {
        const stats = state.memberStats[m.id];
        const min = stats?.countedMinutes ?? 0;
        const teamColor = this.teamColor(m.team_id);
        const maxMin = Math.max(...this.members.map((mm) => state.memberStats[mm.id]?.countedMinutes ?? 0), 1);
        return `
          <div class="team-row">
            <span class="team-name" style="color:${teamColor}">${m.display_name}</span>
            <div class="team-bar-wrap">
              <div class="team-bar" style="width:${(min / maxMin) * 100}%;background:${teamColor}"></div>
            </div>
            <span class="num team-min">${min}分</span>
          </div>
        `;
      }).join("");
      bodyHtml = `<div class="team-stats">${rows}</div>`;
    } else {
      const history = [...state.history].reverse().slice(0, 50);
      const memberMap = Object.fromEntries(this.members.map((m) => [m.id, m]));
      const rows = history.map((h) => {
        const name = memberMap[h.user_id]?.display_name ?? h.user_id;
        const teamColor = this.teamColor(h.team_id);
        const dateStr = new Date(h.when).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
        return `
          <div class="history-row">
            <span class="history-name" style="color:${teamColor}">${name}</span>
            <span class="history-when">${dateStr}</span>
            <span class="history-note">${h.note}</span>
            <span class="num history-delta ${h.delta >= 0 ? "positive" : "negative"}">${h.delta >= 0 ? "+" : ""}${h.delta} pt</span>
          </div>
        `;
      }).join("");
      bodyHtml = `<div class="history-list">${rows || "<p class='empty'>まだ記録がありません</p>"}</div>`;
    }

    this.el.innerHTML = `
      <div class="sheet-tabs">${tabsHtml}</div>
      <div class="sheet-body stats-body">${bodyHtml}</div>
    `;

    for (const btn of this.el.querySelectorAll(".tab-btn")) {
      btn.addEventListener("click", () => {
        this.currentTab = (btn as HTMLElement).dataset.tab as Tab;
        this.render(state, myUserId, myTeamId, rules);
      });
    }
  }

  private teamColor(teamId: string): string {
    return this.teams.find((t) => t.id === teamId)?.color ?? "#888";
  }
}
