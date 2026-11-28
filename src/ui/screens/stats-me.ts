// stats-me 画面（戦績：自分）。見た目と中身は B の担当。
// いまは画面名だけ出す仮の中身。集計は src/game/summary.ts を使う。
import type { RouterContext } from "../router";

let el: HTMLElement | null = null;

export function mount(root: HTMLElement, _ctx: RouterContext): void {
  void _ctx;
  el = document.createElement("div");
  el.className = "screen screen-stats-me";
  el.dataset.screen = "stats-me";
  el.textContent = "stats-me（戦績：自分）";
  root.appendChild(el);
}

export function unmount(): void {
  el?.remove();
  el = null;
}
