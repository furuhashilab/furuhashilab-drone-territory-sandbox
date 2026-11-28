// ホーム画面（地図＋戦況）（ui-design.md 4.1）
// MapLibre は段階3では省略し、SVG グリッドで代替する
import type { Store, Me, Member } from "../store/types";
import type { Board } from "../boards/types";
import type { GameState, Season, Team } from "../game/engine";
import type { Rules } from "../game/rules";
import { replay } from "../game/engine";
import { MaplibreBoard } from "./maplibre-board";
import { RegisterSheet } from "./register-sheet";
import { CellSheet } from "./cell-sheet";
import { StatsSheet } from "./stats-sheet";
import { MenuSheet } from "./menu-sheet";
import { LocalStore } from "../store/local";

export class HomeScreen {
  private el: HTMLElement;
  private boardView: MaplibreBoard;
  private state: GameState;
  private registerSheet: RegisterSheet | null = null;
  private cellSheet: CellSheet;
  private statsSheet: StatsSheet;
  private menuSheet: MenuSheet;
  private activeSheet: HTMLElement | null = null;
  private cellSheetOpen = false;
  private overlay: HTMLElement;
  private unsubscribe: (() => void) | null = null;
  private isDemo: boolean;

  constructor(
    private store: Store,
    private board: Board,
    private season: Season,
    private teams: Team[],
    private members: Member[],
    private me: Me,
    private rules: Rules,
  ) {
    this.isDemo = store instanceof LocalStore;
    this.state = replay(board, season, teams, [], [], members);
    this.el = document.createElement("div");
    this.el.className = "home-screen";
    this.overlay = this.buildOverlay();

    this.boardView = new MaplibreBoard(board, teams, rules, (key) => this.onCellClick(key), () => this.closeCellSheet());
    this.cellSheet = new CellSheet(board, store, rules, teams, {
      onClaim: () => this.onClaimDone(),
      onClose: () => this.closeSheet(),
    });
    this.statsSheet = new StatsSheet(teams, members);
    this.menuSheet = new MenuSheet(store, teams, {
      onClose: () => this.closeSheet(),
      onSwitchUser: () => this.refresh(),
      onSignOut: () => this.signOut(),
    });

    this.buildLayout();
    this.setupSubscription();
    this.refresh();

    // E2E テスト用フック（DEV モード・LocalStore のみ。本番ビルドでは消える）
    if (this.isDemo && import.meta.env.DEV) {
      (window as Window & { __testClickCell?: (key: string) => void }).__testClickCell =
        (key) => this.onCellClick(key);
    }
  }

  get element(): HTMLElement {
    return this.el;
  }

  private buildOverlay(): HTMLElement {
    const overlay = document.createElement("div");
    overlay.className = "sheet-overlay";
    overlay.addEventListener("click", () => this.closeSheet());
    return overlay;
  }

  // 単色 SVG アイコン（絵文字の代替）
  private static readonly ICON_STATS = `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <rect x="2" y="12" width="4" height="6" rx="1" fill="currentColor"/>
    <rect x="8" y="8" width="4" height="10" rx="1" fill="currentColor"/>
    <rect x="14" y="4" width="4" height="14" rx="1" fill="currentColor"/>
  </svg>`;
  private static readonly ICON_MENU = `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <rect x="2" y="4.5" width="16" height="2" rx="1" fill="currentColor"/>
    <rect x="2" y="9" width="16" height="2" rx="1" fill="currentColor"/>
    <rect x="2" y="13.5" width="16" height="2" rx="1" fill="currentColor"/>
  </svg>`;

  private buildLayout(): void {
    const myTeam = this.teams.find((t) => t.id === this.me.team_id);
    const teamColor = myTeam?.color ?? "var(--team-a)";
    const myTeamId = this.me.team_id;

    // 自チームの目印（小さな丸）
    const myDotA = myTeamId === "A" ? ' <span class="my-team-dot" aria-label="自分">●</span>' : "";
    const myDotB = myTeamId === "B" ? ' <span class="my-team-dot" aria-label="自分">●</span>' : "";

    this.el.innerHTML = `
      <div class="status-bar" role="status" aria-live="polite">
        <div class="territory-stripe">
          <div class="stripe-a" style="background:var(--team-a)"></div>
          <div class="stripe-b" style="background:var(--team-b)"></div>
        </div>
        <div class="team-scores">
          <div class="score-a">
            <span class="score-cells num">0</span><span class="score-label"> マス・A</span>${myDotA}<br>
            <span class="score-pts num">0</span><span class="score-label"> pt</span>
          </div>
          <div class="score-sep"></div>
          <div class="score-b">
            <span class="score-cells num">0</span><span class="score-label"> マス・B</span>${myDotB}<br>
            <span class="score-pts num">0</span><span class="score-label"> pt</span>
          </div>
        </div>
        ${this.isDemo ? '<div class="demo-label">デモ（この端末だけ）</div>' : ""}
      </div>
      <div class="board-wrap"></div>
      <div class="bottom-controls">
        <button class="btn-icon stats-btn" aria-label="戦績">${HomeScreen.ICON_STATS}</button>
        <button class="btn-primary register-btn" style="background:${teamColor}">＋ 飛行ログを登録</button>
        <button class="btn-icon menu-btn" aria-label="メニュー">${HomeScreen.ICON_MENU}</button>
      </div>
      <div class="notification-area" aria-live="polite"></div>
    `;

    // 盤面を追加
    this.el.querySelector(".board-wrap")!.appendChild(this.boardView.element);

    // シートを追加
    this.el.appendChild(this.overlay);
    this.el.appendChild(this.cellSheet.element);
    this.el.appendChild(this.statsSheet.element);
    this.el.appendChild(this.menuSheet.element);

    // ボタンのイベント
    this.el.querySelector(".register-btn")!.addEventListener("click", () => this.openRegisterSheet());
    this.el.querySelector(".stats-btn")!.addEventListener("click", () => this.openStatsSheet());
    this.el.querySelector(".menu-btn")!.addEventListener("click", () => this.openMenuSheet());
  }

  private async refresh(): Promise<void> {
    // 現在のユーザーを再読み込み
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
    this.updateScores();
  }

  private updateScores(): void {
    const totalCells = Object.values(this.state.cellCount).reduce((s, v) => s + v, 0) || 1;
    const countA = this.state.cellCount.A ?? 0;
    const countB = this.state.cellCount.B ?? 0;
    const pctA = countA / totalCells * 100;

    const stripeA = this.el.querySelector(".stripe-a") as HTMLElement | null;
    const stripeB = this.el.querySelector(".stripe-b") as HTMLElement | null;
    if (stripeA) stripeA.style.width = `${pctA}%`;
    if (stripeB) stripeB.style.width = `${100 - pctA}%`;

    const setText = (sel: string, val: string) => {
      const el = this.el.querySelector(sel);
      if (el) el.textContent = val;
    };
    setText(".score-a .score-cells", String(countA));
    setText(".score-a .score-pts", String(this.state.points.A ?? 0));
    setText(".score-b .score-cells", String(countB));
    setText(".score-b .score-pts", String(this.state.points.B ?? 0));
  }

  private onCellClick(key: string): void {
    // 登録・戦績・メニューが開いているときはマスを選べない
    if (this.activeSheet) return;
    // ハイライトとシート内容を更新（シートが既に開いているときはそのまま切り替える）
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

  private openRegisterSheet(): void {
    this.closeSheet();
    if (this.registerSheet) {
      this.el.removeChild(this.registerSheet.element);
    }
    this.registerSheet = new RegisterSheet(
      this.store,
      this.season,
      this.teams,
      this.state,
      this.me,
      this.isDemo,
      {
        onComplete: (pts) => {
          this.closeSheet();
          this.refresh();
          if (pts > 0) this.showNotification(`+${pts}pt 獲得！`);
        },
        onClose: () => this.closeSheet(),
      },
    );
    this.el.appendChild(this.registerSheet.element);
    this.openSheet(this.registerSheet.element);
  }

  private openStatsSheet(): void {
    this.closeSheet();
    this.statsSheet.show(this.state, this.me.id, this.me.team_id, this.rules);
    this.openSheet(this.statsSheet.element);
  }

  private openMenuSheet(): void {
    this.closeSheet();
    this.menuSheet.show(this.me, this.rules, this.isDemo);
    this.openSheet(this.menuSheet.element);
  }

  private openSheet(sheetEl: HTMLElement): void {
    // 登録・戦績・メニューを開くときはセルシートを閉じる
    this.closeCellSheet();
    this.activeSheet = sheetEl;
    this.overlay.classList.add("visible");
    // 次フレームで追加して transition を効かせる
    requestAnimationFrame(() => sheetEl.classList.add("open"));
  }

  private closeSheet(): void {
    if (this.activeSheet) {
      this.activeSheet.classList.remove("open");
      this.activeSheet = null;
    }
    this.overlay.classList.remove("visible");
  }

  private showNotification(msg: string): void {
    const area = this.el.querySelector(".notification-area");
    if (!area) return;
    const note = document.createElement("div");
    note.className = "notification";
    note.textContent = msg;
    area.appendChild(note);
    setTimeout(() => note.remove(), 2500);
  }

  private async signOut(): Promise<void> {
    await this.store.signOut();
    location.reload();
  }

  private setupSubscription(): void {
    this.unsubscribe = this.store.subscribe(this.season.id, () => this.refresh());
  }

  destroy(): void {
    this.unsubscribe?.();
    this.boardView.destroy();
  }
}
