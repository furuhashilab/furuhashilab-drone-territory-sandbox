// マス目盤面（地図なし）。
//
// デモ（12/4）までは背景地図を使わず、マス目だけで盤面を描く。
// 外部タイル・拡大率・通信に頼らないので、オフラインでも必ず出る。
// 地図版は src/ui/maplibre-board.ts に残してあり、home から呼ぶ行を差し替えれば戻せる。
//
// マスの行・列は board-layout.ts（getBoardSummary と同じ出どころ）を使う。
// マスの ID とつながりは engine と同じ "行,列" のまま。ここでは変えない。
import type { Board, CellKey } from "../boards/types";
import type { GameState, Team, ShieldState, MissileOutcome } from "../game/engine";
import { shieldOf } from "../game/engine";
import type { Rules } from "../game/rules";
import { BOARD_LAYOUT, isBase, roomName } from "../game/board-layout";
import { precheckCell } from "../game/precheck";
import { playMissileFx, playShieldFx } from "./board-effects";
import type { Pt } from "./board-effects";

type GridBoardCallbacks = {
  onCellClick: (key: CellKey) => void;
  onEmptyClick?: () => void;
};

// マスの最小・最大の大きさ（px）。
// 24px は指で押せる下限（ui-design.md）。全体が収まるなら大きくし、上限で止める。
const MIN_CELL = 24;
const MAX_CELL = 44;

// 盾の印（SF の防御フィールド風）。六角形の外枠と内側の格子。
// ひびのときは .cracked を付けると、CSS 側でひびの線を見せ、光を弱めてちらつかせる。
// 色は CSS（currentColor）で与える＝ tokens.css の変数だけを使う。
// 遊び方画面（howto）でも同じ印を見せたいので export する（説明と盤面で見た目をそろえるため）。
export const SHIELD_MARK_SVG = `
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <polygon class="s-hex" points="12,2 21,7 21,17 12,22 3,17 3,7" />
    <polygon class="s-hex-in" points="12,6 17.2,9 17.2,15 12,18 6.8,15 6.8,9" />
    <path class="s-crack" d="M12 3 L13 11 L9 14 L14 21" />
  </svg>`;

// 「視差効果を減らす」がオンか。オンなら演出を出さず、結果だけをすぐ出す。
function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export class GridBoard {
  private el: HTMLElement; // 外枠（はみ出すときはここがスクロールする）
  private inner: HTMLElement; // 盤面そのもの（px 固定）
  private fxLayer: HTMLElement; // 演出（ミサイル・シールド）を重ねる層
  private cellEls = new Map<CellKey, HTMLElement>();
  private shieldEls = new Map<CellKey, HTMLElement>(); // マスごとの盾の印（あるときだけ作る）
  private roomEls: { box: HTMLElement; label: HTMLElement; room: Board["rooms"][number] }[] = [];
  private resizeObserver: ResizeObserver | null = null;
  private transposed = false;
  private cellPx = MIN_CELL;
  private selectedKey: CellKey | null = null;

  constructor(
    private board: Board,
    private teams: Team[],
    private rules: Rules,
    private callbacks: GridBoardCallbacks,
  ) {
    this.el = document.createElement("div");
    this.el.className = "grid-board";
    this.inner = document.createElement("div");
    this.inner.className = "grid-board-inner";
    this.el.appendChild(this.inner);
    // 演出の層はマスの上に重ねる（操作は通す＝pointer-events:none は CSS 側）。
    this.fxLayer = document.createElement("div");
    this.fxLayer.className = "grid-fx";
    this.inner.appendChild(this.fxLayer);

    this.buildDom();
    this.attachClicks();

    // 画面幅が変わったら並べ直す（iPhone 縦・PC 横の両方で全体が収まるように）。
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.relayout());
      this.resizeObserver.observe(this.el);
    }
    // 初回のレイアウト（ResizeObserver が無い環境・初期表示用）
    this.relayout();
  }

  get element(): HTMLElement {
    return this.el;
  }

  // マスと部屋（境界・部屋名）の要素を一度だけ作る。位置は relayout で決める。
  private buildDom(): void {
    // 部屋の境界（太い線）と部屋名（部屋の中に1回だけ）
    for (const room of this.board.rooms) {
      const box = document.createElement("div");
      box.className = "grid-room";
      const label = document.createElement("div");
      label.className = "grid-room-label";
      label.textContent = roomName(room.id);
      box.appendChild(label);
      this.inner.appendChild(box);
      this.roomEls.push({ box, label, room });
    }

    // マス（部屋より上に重ねる）
    for (const cell of Object.values(BOARD_LAYOUT)) {
      const d = document.createElement("div");
      d.className = "grid-cell";
      d.dataset.key = cell.id;
      if (isBase(cell.id)) {
        d.classList.add("is-base");
        // 基地（初期マス）の印
        const mark = document.createElement("span");
        mark.className = "grid-base-mark";
        d.appendChild(mark);
      }
      this.inner.appendChild(d);
      this.cellEls.set(cell.id, d);
    }
  }

  private attachClicks(): void {
    this.el.addEventListener("click", (ev) => {
      const target = ev.target as HTMLElement;
      const cellEl = target.closest(".grid-cell") as HTMLElement | null;
      if (cellEl?.dataset.key) {
        this.callbacks.onCellClick(cellEl.dataset.key);
      } else {
        this.callbacks.onEmptyClick?.();
      }
    });
  }

  // 画面サイズから、向き（縦長なら90度回す）とマスの大きさを決めて並べ直す。
  private relayout(): void {
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    const cols = this.board.totalCols; // 22
    const rows = this.board.totalRows; // 11

    // そのままの向き と 90度回した向き のうち、マスを大きくできる方を選ぶ。
    // iPhone の縦画面では回した向き（縦長）が、PC の横長画面ではそのままの向きが選ばれる。
    const fitNormal = w > 0 && h > 0 ? Math.min(w / cols, h / rows) : 0;
    const fitTransposed = w > 0 && h > 0 ? Math.min(w / rows, h / cols) : 0;
    this.transposed = fitTransposed > fitNormal;
    const bestFit = Math.max(fitNormal, fitTransposed);

    // 収まる大きさが 24px 以上なら全体を収める（上限 44px）。
    // 24px でも収まらないときだけ、指でスクロールできるようにする（拡大縮小はしない）。
    let pan = false;
    if (bestFit >= MIN_CELL) {
      this.cellPx = Math.min(bestFit, MAX_CELL);
    } else {
      this.cellPx = MIN_CELL;
      pan = bestFit > 0; // 実サイズが測れていて、かつ収まらないときだけパン
    }
    this.el.classList.toggle("pannable", pan);

    const cp = this.cellPx;
    const displayCols = this.transposed ? rows : cols;
    const displayRows = this.transposed ? cols : rows;
    this.inner.style.width = `${displayCols * cp}px`;
    this.inner.style.height = `${displayRows * cp}px`;

    // マスの位置
    for (const [key, d] of this.cellEls) {
      const layout = BOARD_LAYOUT[key];
      const x = (this.transposed ? layout.row : layout.col) * cp;
      const y = (this.transposed ? layout.col : layout.row) * cp;
      d.style.left = `${x}px`;
      d.style.top = `${y}px`;
      d.style.width = `${cp}px`;
      d.style.height = `${cp}px`;
    }

    // 部屋の境界と部屋名
    const fontPx = Math.max(12, Math.min(Math.round(cp * 0.5), 15));
    for (const { box, label, room } of this.roomEls) {
      const left = (this.transposed ? room.row : room.col) * cp;
      const top = (this.transposed ? room.col : room.row) * cp;
      const width = (this.transposed ? room.rows : room.cols) * cp;
      const height = (this.transposed ? room.cols : room.rows) * cp;
      box.style.left = `${left}px`;
      box.style.top = `${top}px`;
      box.style.width = `${width}px`;
      box.style.height = `${height}px`;
      // 部屋名は部屋の中に収める（はみ出さない＝隣の部屋名と重ならない）
      label.style.fontSize = `${fontPx}px`;
    }
  }

  // 盤面の状態（所有者・取れるマス）を反映する。レイアウトは変えない。
  update(state: GameState, myTeamId: string): void {
    const teamColor = (id: string | null): string =>
      this.teams.find((t) => t.id === id)?.color ?? "var(--cell-empty)";

    for (const [key, d] of this.cellEls) {
      const owner = state.cells[key]?.owner ?? null;
      const check = precheckCell(this.board, this.rules, key, myTeamId, state);
      const claimable = check.canClaim;

      d.classList.toggle("claimable", claimable);
      d.classList.toggle("owned", owner !== null);

      if (owner !== null) {
        // 取られたマスはチームの色
        d.style.background = teamColor(owner);
      } else if (claimable) {
        // 今取れるマス（空き）は、自チームの色をうすく見せてゆっくり光らせる
        d.style.background = teamColor(myTeamId);
      } else {
        // 空きマスはうすい灰色
        d.style.background = "var(--cell-empty)";
      }

      // 盾の印（無傷・ひびで見た目を変える）
      this.setShieldMark(key, d, shieldOf(state.cells[key]));
    }
  }

  // マスの盾の印を更新する。none なら消す。無傷と、ひび（弱く・ちらつく）で見た目を変える。
  private setShieldMark(key: CellKey, cellEl: HTMLElement, shield: ShieldState): void {
    if (shield === "none") {
      this.shieldEls.get(key)?.remove();
      this.shieldEls.delete(key);
      cellEl.classList.remove("has-shield", "shield-cracked");
      return;
    }
    let mark = this.shieldEls.get(key);
    if (!mark) {
      mark = document.createElement("span");
      mark.className = "grid-shield";
      mark.innerHTML = SHIELD_MARK_SVG;
      cellEl.appendChild(mark);
      this.shieldEls.set(key, mark);
    }
    mark.classList.toggle("cracked", shield === "cracked");
    cellEl.classList.add("has-shield");
    cellEl.classList.toggle("shield-cracked", shield === "cracked");
  }

  // マスの中心（盤面ローカル px）。盤面を回して描いていても、その向きに合った座標を返す。
  private cellCenter(key: CellKey): Pt {
    const layout = BOARD_LAYOUT[key];
    const cp = this.cellPx;
    const col = this.transposed ? layout.row : layout.col;
    const row = this.transposed ? layout.col : layout.row;
    return { x: col * cp + cp / 2, y: row * cp + cp / 2 };
  }

  private teamColorOf(id: string | null): string {
    return this.teams.find((t) => t.id === id)?.color ?? "var(--text-sub)";
  }

  /**
   * ミサイルの演出を再生する。自チームの基地から弓なりに飛び、狙ったマスに落ちる。
   * outcome で着弾の見た目が変わる。reduced-motion なら何もせずすぐ解決する。
   * 盤面の色や盾の印の更新は、呼び出し側（home）が再生後に update() で行う。
   */
  playMissile(targetKey: CellKey, attackerTeamId: string, targetTeamId: string | null, outcome: MissileOutcome): Promise<void> {
    const baseKey = this.board.bases[attackerTeamId]?.[0];
    const from = baseKey ? this.cellCenter(baseKey) : this.cellCenter(targetKey);
    return playMissileFx({
      layer: this.fxLayer,
      from,
      to: this.cellCenter(targetKey),
      cell: this.cellPx,
      outcome,
      attackerColor: this.teamColorOf(attackerTeamId),
      targetColor: this.teamColorOf(targetTeamId),
      reduced: prefersReducedMotion(),
    });
  }

  /** シールドを張る演出。六角格子の半透明ドームが立ち上がる。 */
  playShield(targetKey: CellKey, teamId: string): Promise<void> {
    return playShieldFx({
      layer: this.fxLayer,
      at: this.cellCenter(targetKey),
      cell: this.cellPx,
      color: this.teamColorOf(teamId),
      reduced: prefersReducedMotion(),
    });
  }

  // 選んでいるマスを強調する（null で解除）。
  selectCell(key: CellKey | null): void {
    if (this.selectedKey) {
      this.cellEls.get(this.selectedKey)?.classList.remove("selected");
    }
    this.selectedKey = key;
    if (key) this.cellEls.get(key)?.classList.add("selected");
  }

  destroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.el.remove();
  }
}
