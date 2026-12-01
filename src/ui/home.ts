// ホーム画面（マス目の盤面＋戦況）。
//
// デモ（12/4）までは背景地図を使わず、GridBoard（マス目）で盤面を描く。
// 地図版（MaplibreBoard）は残してあるが、ここからは呼ばない。
// 戻すときは GridBoard を MaplibreBoard に差し替える（import と new の2か所）。
import type { Store, Me, Member } from "../store/types";
import type { Board } from "../boards/types";
import type { GameState, Season, Team, MissileOutcome } from "../game/engine";
import type { Rules } from "../game/rules";
import { replay } from "../game/engine";
import { GridBoard } from "./grid-board";
import { CellSheet } from "./cell-sheet";
import { LocalStore } from "../store/local";
import { fmtSeasonRange } from "./format";
import { SEASON_STARTS_AT, SEASON_ENDS_AT } from "../config/settings";

// home から別画面（登録・戦績・メニュー）へ移るための入口。ルーターの navigate をつなぐ。
export type HomeNav = {
  openRegister(): void;
  openStats(): void;
  openMenu(): void;
  openHowto(): void;
};

export class HomeScreen {
  private el: HTMLElement;
  private boardView: GridBoard;
  private state: GameState;
  private cellSheet: CellSheet;
  private cellSheetOpen = false;
  private unsubscribe: (() => void) | null = null;
  private isDemo: boolean;
  // 演出の最中は盤面の再描画を止める（弾が飛ぶ前にマスの色が変わらないように）。
  private animating = false;

  constructor(
    private store: Store,
    private board: Board,
    private season: Season,
    private teams: Team[],
    private members: Member[],
    private me: Me,
    rules: Rules, // 盤面・マスのシートに渡すだけ（home 自身は保持しない）
    private nav: HomeNav,
  ) {
    this.isDemo = store instanceof LocalStore;
    this.state = replay(board, season, teams, [], [], members);
    this.el = document.createElement("div");
    this.el.className = "home-screen";

    this.boardView = new GridBoard(board, teams, rules, {
      onCellClick: (key) => this.onCellClick(key),
      onEmptyClick: () => this.closeCellSheet(),
    });
    this.cellSheet = new CellSheet(board, store, rules, teams, {
      onClaim: () => this.onClaimDone(),
      onMissile: (key, outcome, targetTeamId) => void this.onMissile(key, outcome, targetTeamId),
      onShield: (key) => void this.onShield(key),
      onClose: () => this.closeCellSheet(),
    });

    this.buildLayout();
    this.setupSubscription();
    this.refresh();

    // E2E テスト用フック（DEV モード・LocalStore のみ。本番ビルドでは消える）
    if (this.isDemo && import.meta.env.DEV) {
      const w = window as Window & {
        __testClickCell?: (key: string) => void;
        __fxMissile?: (key: string, outcome?: MissileOutcome, targetTeamId?: string) => Promise<void>;
        __fxShield?: (key: string) => Promise<void>;
      };
      w.__testClickCell = (key) => this.onCellClick(key);
      // 演出だけを繰り返し見る用（盤面やポイントは変えない）。コンソールから呼べる。
      // 例：await __fxMissile("5,11", "neutralized")／await __fxShield("5,1")
      w.__fxMissile = (key, outcome = "neutralized", targetTeamId) =>
        this.boardView.playMissile(key, this.me.team_id, targetTeamId ?? (this.me.team_id === "A" ? "B" : "A"), outcome);
      w.__fxShield = (key) => this.boardView.playShield(key, this.me.team_id);
    }
  }

  get element(): HTMLElement {
    return this.el;
  }

  // 単色 SVG アイコン（絵文字の代替）
  private static readonly ICON_STATS = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 19v-5M12 19V9M18 19V5"/></svg>`;
  private static readonly ICON_MENU = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg>`;

  private buildLayout(): void {
    const myTeam = this.teams.find((t) => t.id === this.me.team_id);
    const teamColor = myTeam?.color ?? "var(--team-a)";

    this.el.innerHTML = `
      <div class="status-bar" role="status" aria-live="polite">
        <div class="territory-stripe">
          <div class="stripe-a" style="background:var(--team-a)"></div>
          <div class="stripe-b" style="background:var(--team-b)"></div>
          <div class="stripe-none" hidden></div>
        </div>
        <div class="status-row">
          <div class="score score-a">
            <span class="score-cells num">0</span><span class="score-label"> マス・A</span><br>
            <span class="score-pts num">0</span><span class="score-label"> pt</span>
          </div>
          <div class="status-mid">
            <span class="season-text">第1シーズン</span>
            <span class="me-chip" style="color:${teamColor}">
              <span class="me-dot" style="background:${teamColor}"></span>
              <span class="me-name"></span>
            </span>
          </div>
          <div class="score score-b">
            <span class="score-cells num">0</span><span class="score-label"> マス・B</span><br>
            <span class="score-pts num">0</span><span class="score-label"> pt</span>
          </div>
        </div>
        ${this.isDemo ? `<div class="demo-label">
          <span class="demo-label-text">デモ（この端末だけ）</span>
          <button class="howto-btn" aria-label="遊び方">? 遊び方</button>
        </div>` : ""}
      </div>
      <div class="board-wrap"></div>
      <div class="bottom-controls">
        <button class="btn-icon stats-btn" aria-label="戦績">${HomeScreen.ICON_STATS}</button>
        <button class="btn-primary register-btn" style="background:${teamColor}">＋ 飛行ログを登録</button>
        <button class="btn-icon menu-btn" aria-label="メニュー">${HomeScreen.ICON_MENU}</button>
      </div>
      <div class="notification-area" aria-live="polite"></div>
    `;

    this.el.querySelector(".board-wrap")!.appendChild(this.boardView.element);

    this.el.appendChild(this.cellSheet.element);

    this.el.querySelector(".register-btn")!.addEventListener("click", () => this.nav.openRegister());
    this.el.querySelector(".stats-btn")!.addEventListener("click", () => this.nav.openStats());
    // メニューは独立した画面（#/menu）。シートではなく画面遷移にする。
    this.el.querySelector(".menu-btn")!.addEventListener("click", () => this.nav.openMenu());
    // 遊び方は独立した画面（#/howto）。デモの帯の右端から開ける（≡ の中まで探さなくて済むように）。
    this.el.querySelector(".howto-btn")?.addEventListener("click", () => this.nav.openHowto());
  }

  private async refresh(): Promise<void> {
    // 演出の最中は更新しない（演出が終わったあとに home 側から呼び直す）。
    if (this.animating) return;
    const me = await this.store.me();
    if (me) Object.assign(this.me, me);

    // メンバーの増減を人数補正に反映するため、最新のメンバー一覧を読み直す
    const { members } = await this.store.loadSeason();
    this.members = members;

    const { logs, moves } = await this.store.loadEvents(this.season.id);
    this.state = replay(this.board, this.season, this.teams, logs, moves, this.members);
    this.updateUI();
  }

  private updateUI(): void {
    this.boardView.update(this.state, this.me.team_id);
    this.updateStatus();
  }

  // 上の帯（割合の棒・マス数・ポイント・シーズン残り・自分の名前）を更新する。
  private updateStatus(): void {
    // 割合は「取ったマス（基地を除く）」で見る。始めは 0 対 0 なので「まだ動きはありません」。
    const baseKeys = new Set(Object.values(this.board.bases).flat());
    let claimedA = 0;
    let claimedB = 0;
    for (const [key, cell] of Object.entries(this.state.cells)) {
      if (baseKeys.has(key)) continue;
      if (cell.owner === "A") claimedA++;
      else if (cell.owner === "B") claimedB++;
    }

    const stripeA = this.el.querySelector(".stripe-a") as HTMLElement | null;
    const stripeB = this.el.querySelector(".stripe-b") as HTMLElement | null;
    const stripeNone = this.el.querySelector(".stripe-none") as HTMLElement | null;
    const total = claimedA + claimedB;
    if (total === 0) {
      // まだどちらも取っていない：灰色の棒1本
      if (stripeA) stripeA.hidden = true;
      if (stripeB) stripeB.hidden = true;
      if (stripeNone) {
        stripeNone.hidden = false;
        stripeNone.title = "まだ動きはありません";
      }
    } else {
      if (stripeA) { stripeA.hidden = false; stripeA.style.width = `${(claimedA / total) * 100}%`; }
      if (stripeB) { stripeB.hidden = false; stripeB.style.width = `${(claimedB / total) * 100}%`; }
      if (stripeNone) stripeNone.hidden = true;
    }

    const setText = (sel: string, val: string) => {
      const el = this.el.querySelector(sel);
      if (el) el.textContent = val;
    };
    setText(".score-a .score-cells", String(claimedA));
    setText(".score-a .score-pts", String(this.state.points.A ?? 0));
    setText(".score-b .score-cells", String(claimedB));
    setText(".score-b .score-pts", String(this.state.points.B ?? 0));
    setText(".me-name", this.me.display_name);

    // 第1シーズンの開催期間（settings の叩き台の日付から組み立てる）。
    // 「あと N 日」より、いつからいつまでかが分かる期間表示にする。
    setText(".season-text", `第1シーズン・${fmtSeasonRange(SEASON_STARTS_AT, SEASON_ENDS_AT)}`);
  }

  private onCellClick(key: string): void {
    this.boardView.selectCell(key);
    this.cellSheet.show(key, this.state, this.me.team_id);
    if (!this.cellSheetOpen) {
      this.cellSheetOpen = true;
      requestAnimationFrame(() => this.cellSheet.element.classList.add("open"));
    }
  }

  private closeCellSheet(): void {
    if (this.cellSheetOpen) {
      this.cellSheetOpen = false;
      this.cellSheet.element.classList.remove("open");
      this.boardView.selectCell(null);
    }
  }

  private onClaimDone(): void {
    this.closeCellSheet();
    this.refresh();
  }

  // ミサイル：保存 → 演出（弓なりに飛んで着弾）→ 盤面を更新、の順に行う。
  // 演出中は refresh を止めているので、着弾の演出が終わってからマスの色・盾の印が変わる。
  private async onMissile(key: string, outcome: MissileOutcome, targetTeamId: string): Promise<void> {
    this.closeCellSheet();
    this.animating = true;
    await this.store.missile(key);
    await this.boardView.playMissile(key, this.me.team_id, targetTeamId, outcome);
    this.animating = false;
    await this.refresh();
  }

  // シールド：保存 → ドームが立ち上がる演出 → 盤面を更新。
  private async onShield(key: string): Promise<void> {
    this.closeCellSheet();
    this.animating = true;
    await this.store.shield(key);
    await this.boardView.playShield(key, this.me.team_id);
    this.animating = false;
    await this.refresh();
  }

  private setupSubscription(): void {
    this.unsubscribe = this.store.subscribe(this.season.id, () => this.refresh());
  }

  destroy(): void {
    this.unsubscribe?.();
    this.boardView.destroy();
  }
}
