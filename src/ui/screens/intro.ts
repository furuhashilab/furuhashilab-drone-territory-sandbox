// intro 画面（紹介ページ）。見た目と中身は A（オンボーディング）の担当。
// いまは画面名だけ出す仮の中身。A は src/ui/onboarding/ 以下に実装を置く。
import type { RouterContext } from "../router";

let el: HTMLElement | null = null;

export function mount(root: HTMLElement, _ctx: RouterContext): void {
  void _ctx;
  el = document.createElement("div");
  el.className = "screen screen-intro";
  el.dataset.screen = "intro";
  el.textContent = "intro（紹介ページ）";
  root.appendChild(el);
}

export function unmount(): void {
  el?.remove();
  el = null;
}
