// ログイン画面（ui-design.md 4.5）
import type { Store } from "../store/types";

export class LoginScreen {
  private el: HTMLElement;

  constructor(private store: Store, private onLogin: () => void) {
    this.el = document.createElement("div");
    this.el.className = "login-screen";
    this.build();
  }

  get element(): HTMLElement {
    return this.el;
  }

  private build(): void {
    this.el.innerHTML = `
      <div class="login-card">
        <h1 class="login-title">Drone Territory</h1>
        <p class="login-sub">古橋研究室ドローン部</p>
        <button class="btn-primary login-btn" style="background:var(--team-a)">
          GitHub でログイン
        </button>
        <p class="login-note">参加メンバーだけ遊べます</p>
      </div>
    `;
    this.el.querySelector(".login-btn")!.addEventListener("click", () => this.doLogin());
  }

  private async doLogin(): Promise<void> {
    const btn = this.el.querySelector(".login-btn") as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = "...";
    try {
      await this.store.signIn();
      this.onLogin();
    } catch {
      btn.disabled = false;
      btn.textContent = "GitHub でログイン";
    }
  }
}
