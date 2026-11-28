// stats-team 画面（戦績：チーム）。見た目と中身は B の担当。
// いまは画面名だけ出す仮の中身。集計は src/game/summary.ts を使う。
import type { RouterContext } from "../router";

let el: HTMLElement | null = null;

export function mount(root: HTMLElement, _ctx: RouterContext): void {
  void _ctx;
  el = document.createElement("div");
  el.className = "screen screen-stats-team";
  el.dataset.screen = "stats-team";
  el.textContent = "stats-team（戦績：チーム）";
  root.appendChild(el);
}

export function unmount(): void {
  el?.remove();
  el = null;
}
