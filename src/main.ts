// 起動エントリーポイント
// Store を選んで画面を組み立てる（architecture.md 9章）
import "./styles/tokens.css";
import "./styles/app.css";
import { LocalStore } from "./store/local";
import { HomeScreen } from "./ui/home";
import { LoginScreen } from "./ui/login";
import { b9f } from "./boards/b9f";

const app = document.getElementById("app")!;

async function main() {
  // Supabase の設定がなければ LocalStore（architecture.md 13章）
  const useLocal = !import.meta.env.VITE_SUPABASE_URL || new URLSearchParams(location.search).has("demo");
  const store: LocalStore = new LocalStore();
  void useLocal;

  // LocalStore はログイン不要
  const me = await store.me();
  if (!me) {
    // ログイン画面（LocalStore では実質到達しない）
    const login = new LoginScreen(store, () => location.reload());
    app.appendChild(login.element);
    return;
  }

  const { season, teams, members } = await store.loadSeason();

  const home = new HomeScreen(store, b9f, season, teams, members, me, season.rules);
  app.appendChild(home.element);
}

main().catch((err) => {
  console.error(err);
  app.innerHTML = `<p style="padding:2rem;color:red">起動に失敗しました: ${err instanceof Error ? err.message : String(err)}</p>`;
});
