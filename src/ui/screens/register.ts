// register 画面（登録）。見た目と中身は B の担当。
// いまは画面名だけ出す仮の中身。当面は home 内の登録シートが動き続ける。
import type { RouterContext } from "../router";

let el: HTMLElement | null = null;

export function mount(root: HTMLElement, _ctx: RouterContext): void {
  void _ctx;
  el = document.createElement("div");
  el.className = "screen screen-register";
  el.dataset.screen = "register";
  el.textContent = "register（登録）";
  root.appendChild(el);
}

export function unmount(): void {
  el?.remove();
  el = null;
}
