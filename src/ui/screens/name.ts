// name 画面（名前を決める）。見た目と中身は A（オンボーディング）の担当。
// いまは画面名だけ出す仮の中身。名前は src/store/me.ts の setDisplayName を使う。
import type { RouterContext } from "../router";

let el: HTMLElement | null = null;

export function mount(root: HTMLElement, _ctx: RouterContext): void {
  void _ctx;
  el = document.createElement("div");
  el.className = "screen screen-name";
  el.dataset.screen = "name";
  el.textContent = "name（名前を決める）";
  root.appendChild(el);
}

export function unmount(): void {
  el?.remove();
  el = null;
}
