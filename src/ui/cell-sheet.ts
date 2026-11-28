// マスのシート（ui-design.md 4.3）
import type { Board, CellKey } from "../boards/types";
import type { Store } from "../store/types";
import type { GameState, Team } from "../game/engine";
import type { Rules } from "../game/rules";
import { precheckCell } from "../game/precheck";

type CellSheetCallbacks = {
  onClaim: () => void;
  onClose: () => void;
};

export class CellSheet {
  private el: HTMLElement;

  constructor(
    private board: Board,
    private store: Store,
    private rules: Rules,
    private teams: Team[],
    private callbacks: CellSheetCallbacks,
  ) {
    this.el = document.createElement("div");
    this.el.className = "sheet cell-sheet";
  }

  get element(): HTMLElement {
    return this.el;
  }

  show(key: CellKey, state: GameState, myTeamId: string): void {
    const check = precheckCell(this.board, this.rules, key, myTeamId, state);
    const room = this.board.rooms.find((r) => {
      const [row, col] = key.split(",").map(Number);
      return row >= r.row && row < r.row + r.rows && col >= r.col && col < r.col + r.cols;
    });
    const roomLabel = room?.label ?? "不明な部屋";
    const isBase = Object.values(this.board.bases).flat().includes(key);
    const ownerTeam = this.teams.find((t) => t.id === check.owner);
    const myTeam = this.teams.find((t) => t.id === myTeamId);

    let content = "";

    if (isBase || check.reason === "base") {
      content = `
        <div class="cell-info">
          <span class="cell-room">${roomLabel}</span>
          <span class="cell-status">Team ${check.owner ?? "?"} の基地（奪えません）</span>
        </div>
      `;
    } else if (check.reason === "own") {
      const takenAt = check.takenAt
        ? new Date(check.takenAt).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })
        : "";
      content = `
        <div class="cell-info">
          <span class="cell-room">${roomLabel}</span>
          <span class="cell-status">Team ${myTeamId} のマス（${check.takenBy ?? "?"} ・ ${takenAt}）</span>
        </div>
      `;
    } else if (check.reason === "not_adjacent") {
      content = `
        <div class="cell-info">
          <span class="cell-room">${roomLabel}　・　${ownerTeam ? `Team ${ownerTeam.id} のマス` : "空きマス"}</span>
          <span class="cell-status warn">自分たちの陣地のとなりだけ取れます</span>
        </div>
      `;
    } else if (check.reason === "insufficient_points") {
      content = `
        <div class="cell-info">
          <span class="cell-room">${roomLabel}</span>
          <span class="cell-status warn">あと ${check.shortfall} pt 足りません</span>
        </div>
        <button class="btn-primary claim-btn" style="opacity:0.4;background:var(--surface-2);color:var(--text-sub)" disabled>
          ${ownerTeam ? `奪う　${check.cost} pt` : `このマスを取る　${check.cost} pt`}
        </button>
      `;
    } else if (check.canClaim) {
      const ownerInfo = ownerTeam
        ? `Team ${ownerTeam.id} のマス（${check.takenBy ?? "?"} ・ ${check.takenAt ? new Date(check.takenAt).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : ""}）`
        : "空きマス";
      content = `
        <div class="cell-info">
          <span class="cell-room">${roomLabel}　・　${ownerInfo}</span>
        </div>
        <button class="btn-primary claim-btn" style="background:${myTeam?.color ?? "var(--team-a)"}">
          ${ownerTeam ? `奪う　${check.cost} pt` : `このマスを取る　${check.cost} pt`}
        </button>
      `;
    }

    this.el.innerHTML = `
      <div class="cell-sheet-inner">
        ${content}
      </div>
    `;

    const claimBtn = this.el.querySelector(".claim-btn");
    if (claimBtn && !claimBtn.hasAttribute("disabled")) {
      claimBtn.addEventListener("click", async () => {
        (claimBtn as HTMLButtonElement).disabled = true;
        const result = await this.store.claim(key);
        if (result.ok) this.callbacks.onClaim();
        else (claimBtn as HTMLButtonElement).disabled = false;
      });
    }
  }
}
