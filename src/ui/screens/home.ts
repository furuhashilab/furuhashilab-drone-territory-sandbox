// home 画面：既存の HomeScreen（盤面・登録・戦績・メニュー）をそのまま呼ぶ薄い入口。
// 見た目や中身は B の担当。ここでは「動いているものを壊さない」ことだけを守る。
import type { RouterContext } from "../router";
import { LocalStore } from "../../store/local";
import { HomeScreen } from "../home";
import { LoginScreen } from "../login";
import { b9f } from "../../boards/b9f";

let home: HomeScreen | null = null;
let loginEl: HTMLElement | null = null;

export async function mount(root: HTMLElement, _ctx: RouterContext): Promise<void> {
  void _ctx;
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
  home = new HomeScreen(store, b9f, season, teams, members, me, season.rules);
  root.appendChild(home.element);
}

export function unmount(): void {
  home?.destroy();
  home = null;
  loginEl?.remove();
  loginEl = null;
}
