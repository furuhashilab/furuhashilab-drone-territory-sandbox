// 戦績の共通の外枠：下から出るシートと、上の3つのタブ（自分／チーム／ポイント履歴）。
// タブは stats-me / stats-team / stats-history の各画面に切り替わる（ルーターで遷移）。
import type { RouterContext } from "./router";

export type StatsTab = "me" | "team" | "history";

const TABS: { id: StatsTab; label: string; screen: "stats-me" | "stats-team" | "stats-history" }[] = [
  { id: "me", label: "自分", screen: "stats-me" },
  { id: "team", label: "チーム", screen: "stats-team" },
  { id: "history", label: "ポイント履歴", screen: "stats-history" },
];

/**
 * 戦績シートの外枠を作って返す。body に各タブの中身を入れる。
 * 閉じるボタン・タブ切り替えはここで配線する。
 */
export function buildStatsShell(ctx: RouterContext, active: StatsTab): { element: HTMLElement; body: HTMLElement } {
  const element = document.createElement("div");
  element.className = "stats-screen";

  const tabsHtml = TABS.map((t) =>
    `<button class="stats-tab${t.id === active ? " active" : ""}" data-screen="${t.screen}"${t.id === active ? ' aria-current="page"' : ""}>${t.label}</button>`,
  ).join("");

  element.innerHTML = `
    <div class="stats-backdrop"></div>
    <div class="stats-sheet">
      <div class="stats-sheet-grip" aria-hidden="true"></div>
      <div class="stats-tabs">
        ${tabsHtml}
        <button class="btn-close stats-close" aria-label="閉じる">✕</button>
      </div>
      <div class="stats-body"></div>
    </div>
  `;

  element.querySelector(".stats-close")!.addEventListener("click", () => ctx.navigate("home"));
  element.querySelector(".stats-backdrop")!.addEventListener("click", () => ctx.navigate("home"));
  for (const btn of element.querySelectorAll(".stats-tab")) {
    const screen = (btn as HTMLElement).dataset.screen as "stats-me" | "stats-team" | "stats-history";
    btn.addEventListener("click", () => {
      if (!btn.classList.contains("active")) ctx.navigate(screen);
    });
  }

  requestAnimationFrame(() => element.classList.add("open"));

  return { element, body: element.querySelector(".stats-body") as HTMLElement };
}
