// メニューシート（ui-design.md 4.6）
import type { Store } from "../store/types";
import type { Team } from "../game/engine";
import type { Member } from "../store/types";
import { LocalStore } from "../store/local";

type MenuSheetCallbacks = {
  onClose: () => void;
  onSwitchUser?: (userId: string) => void;
  onSignOut: () => void;
};

export class MenuSheet {
  private el: HTMLElement;

  constructor(
    private store: Store,
    private teams: Team[],
    private callbacks: MenuSheetCallbacks,
  ) {
    this.el = document.createElement("div");
    this.el.className = "sheet menu-sheet";
  }

  get element(): HTMLElement {
    return this.el;
  }

  show(me: { id: string; role: string; display_name: string }, rules: { costNeutral: number; costSteal: number; roomBonus: number; dailyCapMinutes: number; startPoints: number }, isDemo: boolean): void {
    const teamColors = Object.fromEntries(this.teams.map((t) => [t.id, t.color]));

    // デモ表示（LocalStore）のときは操作ユーザー切り替えとリセットのみ表示する。
    // 管理（ログ無効化）とログアウトはデモでは出さない（ui-design.md 4.7）。
    let demoSection = "";
    if (isDemo && this.store instanceof LocalStore) {
      const members: Member[] = LocalStore.getMembers();
      const opts = members.map((m) => `
        <option value="${m.id}" ${m.id === me.id ? "selected" : ""}>
          ${m.display_name}（Team ${m.team_id}）
        </option>
      `).join("");
      demoSection = `
        <div class="menu-section">
          <div class="menu-section-title">デモ</div>
          <div class="menu-row">
            <label>操作する人</label>
            <select class="user-switch" style="font-size:var(--size-body)">
              ${opts}
            </select>
          </div>
          <div class="reset-area">
            <button class="btn-text reset-btn" style="color:var(--text-sub)">この端末のデモを最初からにする</button>
            <div class="reset-confirm" hidden>
              <p class="reset-confirm-msg">すべてのデモデータが消えます。よろしいですか？</p>
              <div class="reset-confirm-btns">
                <button class="btn-text reset-cancel" style="color:var(--text-sub)">キャンセル</button>
                <button class="btn-text reset-ok" style="color:var(--team-b);font-weight:700">最初からにする</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    // 管理セクション（非デモ・管理者役のみ）
    const adminSection = !isDemo && me.role === "admin" ? `
      <div class="menu-section">
        <div class="menu-section-title">管理</div>
        <button class="btn-text menu-item">ログを無効にする</button>
      </div>
    ` : "";

    // ログアウトボタン（デモでは出さない）
    const signoutSection = !isDemo ? `
      <div class="menu-section">
        <button class="btn-text signout-btn">ログアウト</button>
      </div>
    ` : "";

    this.el.innerHTML = `
      <div class="sheet-header">
        <span class="sheet-title">メニュー</span>
        <button class="btn-close" aria-label="閉じる">✕</button>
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
          </div>
        </div>
        <div class="menu-section">
          <div class="menu-section-title">現在のルール</div>
          <div class="rules-table">
            ${Object.entries({ "開始ポイント": `${rules.startPoints}pt`, "1分あたり": `${1}pt`, "空きマス": `${rules.costNeutral}pt`, "相手マス": `${rules.costSteal}pt`, "部屋ボーナス": `${rules.roomBonus}pt`, "1日の上限": `${rules.dailyCapMinutes}分` }).map(([k, v]) => `<div class="rule-row"><span>${k}</span><span class="num">${v}</span></div>`).join("")}
          </div>
        </div>
        <div class="menu-section">
          <div class="menu-section-title">DJI ログの場所</div>
          <p>ブラウズ → この iPhone 内 → DJI Fly → FlightRecords</p>
        </div>
        ${demoSection}
        ${adminSection}
        ${signoutSection}
      </div>
    `;

    void teamColors; // 将来のチーム表示に使う

    this.el.querySelector(".btn-close")!.addEventListener("click", () => this.callbacks.onClose());

    if (!isDemo) {
      this.el.querySelector(".signout-btn")?.addEventListener("click", () => this.callbacks.onSignOut());
    }

    if (isDemo && this.store instanceof LocalStore) {
      const select = this.el.querySelector(".user-switch") as HTMLSelectElement;
      select?.addEventListener("change", () => {
        (this.store as LocalStore).switchUser(select.value);
        this.callbacks.onSwitchUser?.(select.value);
        this.callbacks.onClose();
      });

      // 画面内の確認 UI（window.confirm を使わない）
      const resetBtn = this.el.querySelector(".reset-btn") as HTMLButtonElement | null;
      const confirmDiv = this.el.querySelector(".reset-confirm") as HTMLElement | null;
      const cancelBtn = this.el.querySelector(".reset-cancel") as HTMLButtonElement | null;
      const okBtn = this.el.querySelector(".reset-ok") as HTMLButtonElement | null;

      resetBtn?.addEventListener("click", () => {
        resetBtn.hidden = true;
        if (confirmDiv) confirmDiv.hidden = false;
      });
      cancelBtn?.addEventListener("click", () => {
        if (confirmDiv) confirmDiv.hidden = true;
        if (resetBtn) resetBtn.hidden = false;
      });
      okBtn?.addEventListener("click", () => {
        (this.store as LocalStore).reset();
        this.callbacks.onClose();
      });
    }
  }
}
