// 起動エントリーポイント
// ルーターを起動して、ハッシュ（#/home など）で画面を切り替える（ui-design.md）。
import "./styles/tokens.css";
import "./styles/app.css";
import { startRouter } from "./ui/router";

const app = document.getElementById("app")!;

try {
  startRouter(app);
} catch (err) {
  console.error(err);
  app.innerHTML = `<p style="padding:2rem;color:red">起動に失敗しました: ${err instanceof Error ? err.message : String(err)}</p>`;
}
