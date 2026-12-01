// home 画面：マス目盤面のホーム（HomeScreen）を描く入口。
// 下のボタンからは、ルーターで register / stats-me 画面へ移る。
import type { RouterContext } from "../router";
import { LocalStore } from "../../store/local";
import { HomeScreen } from "../home";
import { LoginScreen } from "../login";
import { b9f } from "../../boards/b9f";

let home: HomeScreen | null = null;
let loginEl: HTMLElement | null = null;

export async function mount(root: HTMLElement, ctx: RouterContext): Promise<void> {
  const store = new LocalStore();

  const me = await store.me();
  if (!me) {
    // メンバー情報が無い状態で直接来た場合の保険（通常はルーターが intro へ送る）
    const login = new LoginScreen(store, () => location.reload());
    loginEl = login.element;
    root.appendChild(loginEl);
    return;
  }

  const { season, teams, members } = await store.loadSeason();
  home = new HomeScreen(store, b9f, season, teams, members, me, season.rules, {
    openRegister: () => ctx.navigate("register"),
    openStats: () => ctx.navigate("stats-me"),
    openMenu: () => ctx.navigate("menu"),
    openHowto: () => ctx.navigate("howto"),
  });
  root.appendChild(home.element);
}

export function unmount(): void {
  home?.destroy();
  home = null;
  loginEl?.remove();
  loginEl = null;
}
