// 盤面グリッド（SVG で描画）
import type { Board, CellKey } from "../boards/types";
import { roomCells } from "../boards/types";
import type { GameState } from "../game/engine";
import type { Team } from "../game/engine";
import type { Rules } from "../game/rules";

export type CellClickHandler = (key: CellKey) => void;

export class BoardView {
  private svg: SVGSVGElement;
  private cellEls: Map<CellKey, SVGRectElement> = new Map();
  private pulseKeys: Set<CellKey> = new Set();
  private pulseAnimFrame = 0;

  constructor(
    private board: Board,
    private teams: Team[],
    private rules: Rules,
    private onCellClick: CellClickHandler,
  ) {
    this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.svg.setAttribute("class", "board-svg");
    this.svg.style.cssText = "width:100%;height:100%;display:block;";
    this.buildGrid();
  }

  get element(): SVGSVGElement {
    return this.svg;
  }

  private teamColor(teamId: string): string {
    return this.teams.find((t) => t.id === teamId)?.color ?? "#888";
  }

  private buildGrid(): void {
    const { totalCols, totalRows, rooms } = this.board;
    const viewW = totalCols * 32;
    const viewH = totalRows * 32;
    this.svg.setAttribute("viewBox", `0 0 ${viewW} ${viewH}`);

    // 部屋の背景
    for (const room of rooms) {
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", String(room.col * 32 + 1));
      rect.setAttribute("y", String(room.row * 32 + 1));
      rect.setAttribute("width", String(room.cols * 32 - 2));
      rect.setAttribute("height", String(room.rows * 32 - 2));
      rect.setAttribute("fill", "transparent");
      rect.setAttribute("stroke", "var(--line)");
      rect.setAttribute("stroke-width", "1.5");
      this.svg.appendChild(rect);

      // 部屋名
      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("x", String(room.col * 32 + room.cols * 16));
      text.setAttribute("y", String(room.row * 32 + room.rows * 16));
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("dominant-baseline", "middle");
      text.setAttribute("font-size", "9");
      text.setAttribute("fill", "var(--text-sub)");
      text.setAttribute("pointer-events", "none");
      text.textContent = room.label;
      this.svg.appendChild(text);
    }

    // セル
    for (const room of rooms) {
      for (const key of roomCells(this.board, room.id)) {
        const [r, c] = key.split(",").map(Number);
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", String(c * 32 + 1));
        rect.setAttribute("y", String(r * 32 + 1));
        rect.setAttribute("width", "30");
        rect.setAttribute("height", "30");
        rect.setAttribute("fill", "var(--cell-empty)");
        rect.setAttribute("stroke", "var(--line)");
        rect.setAttribute("stroke-width", "0.5");
        rect.setAttribute("rx", "2");
        rect.style.cursor = "pointer";
        rect.addEventListener("click", () => this.onCellClick(key));
        this.cellEls.set(key, rect);
        this.svg.appendChild(rect);
      }
    }
  }

  update(state: GameState, myTeamId: string): void {
    const bases = Object.values(this.board.bases).flat();
    this.pulseKeys.clear();

    for (const [key, rect] of this.cellEls) {
      const cell = state.cells[key];
      const owner = cell?.owner ?? null;
      const isBase = bases.includes(key);

      if (owner) {
        const color = this.teamColor(owner);
        rect.setAttribute("fill", color);
        rect.setAttribute("fill-opacity", isBase ? "0.9" : "0.75");
        if (isBase) {
          rect.setAttribute("stroke", color);
          rect.setAttribute("stroke-width", "2.5");
        } else {
          rect.setAttribute("stroke", "var(--line)");
          rect.setAttribute("stroke-width", "0.5");
        }
      } else {
        rect.setAttribute("fill", "var(--cell-empty)");
        rect.setAttribute("fill-opacity", "1");
        rect.setAttribute("stroke", "var(--line)");
        rect.setAttribute("stroke-width", "0.5");
      }

      // 取れるマスを判定
      if (!isBase && owner !== myTeamId) {
        const adj = this.adjacentKeys(key);
        const hasOwn = adj.some((k) => state.cells[k]?.owner === myTeamId);
        const cost = owner === null ? this.rules.costNeutral : this.rules.costSteal;
        const myPoints = state.points[myTeamId] ?? 0;
        if (hasOwn && myPoints >= cost) {
          this.pulseKeys.add(key);
        }
      }
    }

    this.startPulse(myTeamId);
  }

  private adjacentKeys(key: CellKey): CellKey[] {
    const [r, c] = key.split(",").map(Number);
    const deltas: [number, number][] = this.rules.adjacency === 4
      ? [[-1, 0], [1, 0], [0, -1], [0, 1]]
      : [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
    return deltas
      .map(([dr, dc]) => `${r + dr},${c + dc}` as CellKey)
      .filter((k) => this.cellEls.has(k));
  }

  private startPulse(myTeamId: string): void {
    cancelAnimationFrame(this.pulseAnimFrame);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const key of this.pulseKeys) {
        const rect = this.cellEls.get(key);
        if (rect) {
          rect.setAttribute("stroke", this.teamColor(myTeamId));
          rect.setAttribute("stroke-width", "2.5");
        }
      }
      return;
    }

    const color = this.teamColor(myTeamId);
    let startTime: number | null = null;
    const PERIOD = 1600;

    const animate = (ts: number) => {
      if (!startTime) startTime = ts;
      const phase = ((ts - startTime) % PERIOD) / PERIOD;
      const opacity = 0.25 + 0.3 * (0.5 - 0.5 * Math.cos(2 * Math.PI * phase));

      for (const [key, rect] of this.cellEls) {
        if (this.pulseKeys.has(key)) {
          rect.setAttribute("stroke", color);
          rect.setAttribute("stroke-width", "2.5");
          rect.setAttribute("stroke-opacity", String(opacity));
        } else {
          rect.setAttribute("stroke-opacity", "1");
        }
      }

      this.pulseAnimFrame = requestAnimationFrame(animate);
    };
    this.pulseAnimFrame = requestAnimationFrame(animate);
  }

  highlight(key: CellKey | null): void {
    for (const [k, rect] of this.cellEls) {
      if (k === key) {
        rect.setAttribute("stroke-width", "3");
        rect.setAttribute("stroke", "#fff");
      }
    }
  }

  destroy(): void {
    cancelAnimationFrame(this.pulseAnimFrame);
  }
}
