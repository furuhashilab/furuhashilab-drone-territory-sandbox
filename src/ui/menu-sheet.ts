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
          <button class="btn-text reset-btn" style="color:var(--text-sub)">データをリセット</button>
        </div>
      `;
    }

    const adminSection = me.role === "admin" ? `
      <div class="menu-section">
        <div class="menu-section-title">管理</div>
        <button class="btn-text menu-item">ログを無効にする</button>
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
        <div class="menu-section">
          <button class="btn-text signout-btn">ログアウト</button>
        </div>
      </div>
    `;

    void teamColors; // 将来のチーム表示に使う

    this.el.querySelector(".btn-close")!.addEventListener("click", () => this.callbacks.onClose());
    this.el.querySelector(".signout-btn")!.addEventListener("click", () => this.callbacks.onSignOut());

    if (isDemo && this.store instanceof LocalStore) {
      const select = this.el.querySelector(".user-switch") as HTMLSelectElement;
      select?.addEventListener("change", () => {
        (this.store as LocalStore).switchUser(select.value);
        this.callbacks.onSwitchUser?.(select.value);
        this.callbacks.onClose();
      });
      this.el.querySelector(".reset-btn")?.addEventListener("click", () => {
        if (confirm("デモデータをリセットしますか？")) {
          (this.store as LocalStore).reset();
          this.callbacks.onClose();
        }
      });
    }
  }
}
