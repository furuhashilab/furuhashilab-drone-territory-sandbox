// マス目盤面（地図なし）。
//
// デモ（12/4）までは背景地図を使わず、マス目だけで盤面を描く。
// 外部タイル・拡大率・通信に頼らないので、オフラインでも必ず出る。
// 地図版は src/ui/maplibre-board.ts に残してあり、home から呼ぶ行を差し替えれば戻せる。
//
// マスの行・列は board-layout.ts（getBoardSummary と同じ出どころ）を使う。
// マスの ID とつながりは engine と同じ "行,列" のまま。ここでは変えない。
import type { Board, CellKey } from "../boards/types";
import type { GameState, Team } from "../game/engine";
import type { Rules } from "../game/rules";
import { BOARD_LAYOUT, isBase, roomName } from "../game/board-layout";
import { precheckCell } from "../game/precheck";

type GridBoardCallbacks = {
  onCellClick: (key: CellKey) => void;
  onEmptyClick?: () => void;
};

// マスの最小・最大の大きさ（px）。
// 24px は指で押せる下限（ui-design.md）。全体が収まるなら大きくし、上限で止める。
const MIN_CELL = 24;
const MAX_CELL = 44;

export class GridBoard {
  private el: HTMLElement; // 外枠（はみ出すときはここがスクロールする）
  private inner: HTMLElement; // 盤面そのもの（px 固定）
  private cellEls = new Map<CellKey, HTMLElement>();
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
    }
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
