// menu 画面（メニュー）。
//
// もとは home の中から出す「シート」だったが、ルーターの画面の1つにした。
// 盤面の「≡」ボタンから #/menu に移り、閉じるボタン・戻るジェスチャーで1つ前に戻る。
// 見た目は旧メニューシートに合わせ、色・余白は tokens.css の変数だけを使う。
//
// いまは LocalStore だけ（段階3）なので、デモ用の「名前を変える」と「最初からにする」を出す。
// 「管理（ログ無効化）」「ログアウト」は Supabase 版（段階4・5）で足す。デモでは出さない（ui-design.md 4.7）。
import type { RouterContext } from "../router";
import { LocalStore } from "../../store/local";
import { reset as resetMe } from "../../store/me";

let root: HTMLElement | null = null;

export async function mount(parent: HTMLElement, ctx: RouterContext): Promise<void> {
  const store = new LocalStore();
  const me = await store.me();
  if (!me) {
    // メンバー情報が無い状態で直接来た場合の保険（home がログイン／intro へ送る）
    ctx.navigate("home");
    return;
  }
  const { season } = await store.loadSeason();
  const rules = season.rules;

  root = document.createElement("div");
  root.className = "menu-screen";
  root.dataset.screen = "menu";

  // デモ用の「名前を変える・相手チームの動きを入れる・最初からにする」。
  // チームは変えられないので、名前の変更だけを置く（name 画面を変更用に開く）。
  const demoAdded = store.hasDemoOpponent();
  const demoSection = `
      <div class="menu-section">
        <div class="menu-section-title">この端末のデモ</div>
        <button class="btn-text menu-item name-edit-btn">名前を変える</button>
        <button class="btn-text menu-item demo-opponent-btn"${demoAdded ? ' disabled style="opacity:.5"' : ""}>
          ${demoAdded ? "相手チームの動き：追加済み" : "デモ用：相手チームの動きを入れる"}
        </button>
        <div class="reset-area">
          <button class="btn-text reset-btn" style="color:var(--text-sub)">この端末のデモを最初からにする</button>
          <div class="reset-confirm" hidden>
            <p class="reset-confirm-msg">チーム・名前・ポイントなど、この端末のデモがすべて消えます。よろしいですか？</p>
            <div class="reset-confirm-btns">
              <button class="btn-text reset-cancel" style="color:var(--text-sub)">キャンセル</button>
              <button class="btn-text reset-ok" style="color:var(--team-b);font-weight:700">最初からにする</button>
            </div>
          </div>
        </div>
      </div>
    `;

  root.innerHTML = `
    <div class="sheet-header">
      <span class="sheet-title">メニュー</span>
      <button class="btn-close menu-close" aria-label="閉じる">✕</button>
    </div>
    <div class="sheet-body menu-body">
      <div class="menu-section">
        <div class="menu-section-title">遊び方</div>
        <div class="how-to-play">
          <p>ドローンを飛ばして飛行ログを登録するとポイントが入ります。</p>
          <p>ポイントを使って盤面のマスを取ります（隣接するマスから広げます）。</p>
          <p>空きマスは ${rules.costNeutral}pt、相手のマスは ${rules.costSteal}pt かかります。</p>
          <p>部屋を全部取ると ${rules.roomBonus}pt ボーナスが入ります。</p>
          <p>1日の飛行時間は ${rules.dailyCapMinutes}分まで数えます。</p>
          <p>ミサイル（${rules.missileCost}pt）：相手のマスを中立に戻す。シールドには2回当てると壊れる。</p>
          <p>シールド（${rules.shieldCost}pt）：普通には奪われなくなる。壊れるまで残る。</p>
        </div>
      </div>
      <div class="menu-section">
        <div class="menu-section-title">現在のルール</div>
        <div class="rules-table">
          ${Object.entries({
            開始ポイント: `${rules.startPoints}pt`,
            "1分あたり": `${rules.pointsPerMinute}pt`,
            空きマス: `${rules.costNeutral}pt`,
            相手マス: `${rules.costSteal}pt`,
            部屋ボーナス: `${rules.roomBonus}pt`,
            "1日の上限": `${rules.dailyCapMinutes}分`,
          })
            .map(([k, v]) => `<div class="rule-row"><span>${k}</span><span class="num">${v}</span></div>`)
            .join("")}
        </div>
      </div>
      <div class="menu-section">
        <div class="menu-section-title">DJI ログの場所</div>
        <p class="how-to-play">ブラウズ → この iPhone 内 → DJI Fly → FlightRecords</p>
      </div>
      ${demoSection}
    </div>
  `;

  parent.append(root);

  // 閉じる：1つ前の画面に戻る（戻るジェスチャーと同じ）。
  root.querySelector(".menu-close")!.addEventListener("click", () => ctx.back());

  // 名前を変える：name 画面を変更用（?edit）で開く。チームは変えられない。
  root.querySelector(".name-edit-btn")?.addEventListener("click", () => ctx.navigate("name", "edit"));

  // デモ用：相手チームの動きを入れる。入れたら home に戻って盤面を見せる。
  // すでに入っていれば何もしない（ボタンは disabled）。
  root.querySelector(".demo-opponent-btn")?.addEventListener("click", () => {
    if (store.seedDemoOpponent()) ctx.navigate("home");
  });

  // 画面内の確認（window.confirm は使わない）。
  const resetBtn = root.querySelector(".reset-btn") as HTMLButtonElement | null;
  const confirmDiv = root.querySelector(".reset-confirm") as HTMLElement | null;
  const cancelBtn = root.querySelector(".reset-cancel") as HTMLButtonElement | null;
  const okBtn = root.querySelector(".reset-ok") as HTMLButtonElement | null;

  resetBtn?.addEventListener("click", () => {
    resetBtn.hidden = true;
    if (confirmDiv) confirmDiv.hidden = false;
  });
  cancelBtn?.addEventListener("click", () => {
    if (confirmDiv) confirmDiv.hidden = true;
    if (resetBtn) resetBtn.hidden = false;
  });
  okBtn?.addEventListener("click", () => {
    // ゲームのログ・操作（LocalStore）と、自分のチーム・名前（me.ts）の両方を消す。
    // 両方消して初めて、起動時の判定（decideStartScreen）が intro に戻る。
    store.reset();
    resetMe();
    ctx.navigate("intro");
  });
}

export function unmount(): void {
  root?.remove();
  root = null;
}
