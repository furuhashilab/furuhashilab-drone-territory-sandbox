// team 画面（チームを選ぶ）。見た目と中身は A（オンボーディング）の担当。
// いまは画面名だけ出す仮の中身。参加は src/store/me.ts の joinTeam を使う。
import type { RouterContext } from "../router";

let el: HTMLElement | null = null;

export function mount(root: HTMLElement, _ctx: RouterContext): void {
  void _ctx;
  el = document.createElement("div");
  el.className = "screen screen-team";
  el.dataset.screen = "team";
  el.textContent = "team（チームを選ぶ）";
  root.appendChild(el);
}

export function unmount(): void {
  el?.remove();
  el = null;
}
