// stats-history 画面（戦績：ポイント履歴）。見た目と中身は B の担当。
// いまは画面名だけ出す仮の中身。履歴の表示名は src/store/me.ts の nameOf で引く。
import type { RouterContext } from "../router";

let el: HTMLElement | null = null;

export function mount(root: HTMLElement, _ctx: RouterContext): void {
  void _ctx;
  el = document.createElement("div");
  el.className = "screen screen-stats-history";
  el.dataset.screen = "stats-history";
  el.textContent = "stats-history（戦績：ポイント履歴）";
  root.appendChild(el);
}

export function unmount(): void {
  el?.remove();
  el = null;
}
