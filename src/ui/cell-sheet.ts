// マスのシート（ui-design.md 4.3）。
// マスの状態に合わせて、できること（取る・奪う・ミサイル・シールド）を出す。
// 判定はすべて engine を呼ぶ precheck に任せ、ここでは文言とボタンを組み立てるだけ。
import type { Board, CellKey } from "../boards/types";
import type { Store } from "../store/types";
import type { GameState, Team, MissileOutcome } from "../game/engine";
import type { Rules } from "../game/rules";
import { precheckCell, precheckMissile, precheckShield } from "../game/precheck";

type CellSheetCallbacks = {
  onClaim: () => void; // 取る・奪うが成功したあと（盤面の更新は home が行う）
  onMissile: (key: CellKey, outcome: MissileOutcome, targetTeamId: string) => void;
  onShield: (key: CellKey) => void;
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
    const claim = precheckCell(this.board, this.rules, key, myTeamId, state);
    const missile = precheckMissile(this.board, this.rules, key, myTeamId, state);
    const shield = precheckShield(this.board, this.rules, key, myTeamId, state);

    const room = this.board.rooms.find((r) => {
      const [row, col] = key.split(",").map(Number);
      return row >= r.row && row < r.row + r.rows && col >= r.col && col < r.col + r.cols;
    });
    const roomLabel = room?.label ?? "不明な部屋";
    const isBase = Object.values(this.board.bases).flat().includes(key);
    const owner = claim.owner;
    const myTeam = this.teams.find((t) => t.id === myTeamId);
    const myColor = myTeam?.color ?? "var(--team-a)";
    const myPoints = state.points[myTeamId] ?? 0;

    // 行（部屋名・状態）と、ボタン群を組み立てる。
    let statusLine = "";
    const buttons: string[] = [];

    const takenInfo = (): string => {
      const at = claim.takenAt
        ? new Date(claim.takenAt).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })
        : "";
      return `（${claim.takenBy ?? "?"}${at ? ` ・ ${at}` : ""}）`;
    };

    if (isBase) {
      // 基地（自分・相手どちらも）。奪えない・撃てない・張れない。
      statusLine = owner === myTeamId
        ? `Team ${myTeamId} の基地`
        : `Team ${owner ?? "?"} の基地（奪えません）`;
      if (owner !== myTeamId) {
        statusLine += "　— 基地は撃てません";
      }
    } else if (owner === null) {
      // 中立のマス：今までどおり「取る 5pt」
      statusLine = "空きマス";
      if (claim.canClaim) {
        buttons.push(btn("claim-btn", `取る　${claim.cost} pt`, myColor, false));
      } else if (claim.reason === "not_adjacent") {
        statusLine += "　・　自分たちの陣地のとなりだけ取れます";
      } else if (claim.reason === "insufficient_points") {
        buttons.push(btn("claim-btn", `取る　${claim.cost} pt`, myColor, true, claim.shortfall));
      }
    } else if (owner === myTeamId) {
      // 自分のマス：シールドの状態で出し分ける。
      if (shield.shield === "none") {
        statusLine = `Team ${myTeamId} のマス ${takenInfo()}`;
        buttons.push(btn("shield-btn", `シールドを張る　${shield.cost} pt`, myColor, !shield.canCast, shield.shortfall));
      } else if (shield.shield === "full") {
        statusLine = `Team ${myTeamId} のマス　シールド：あと2回で壊れる`;
      } else {
        statusLine = `Team ${myTeamId} のマス　シールド：ひび・あと1回で壊れる`;
      }
    } else {
      // 相手のマス：奪う（隣・シールドなし）とミサイル。
      statusLine = `Team ${owner} のマス ${takenInfo()}`;
      if (claim.reason === "shielded") {
        statusLine += "　— シールドがあるので、普通には奪えません";
      } else if (claim.canClaim) {
        buttons.push(btn("claim-btn", `奪う　${claim.cost} pt`, myColor, false));
      } else if (claim.reason === "insufficient_points") {
        buttons.push(btn("claim-btn", `奪う　${claim.cost} pt`, myColor, true, claim.shortfall));
      }
      // ミサイルは隣接不要。撃てる or ポイント不足のときに出す。
      if (missile.canFire) {
        buttons.push(btn("missile-btn", `ミサイル　${missile.cost} pt`, "var(--team-b)", false));
      } else if (missile.reason === "insufficient_points") {
        buttons.push(btn("missile-btn", `ミサイル　${missile.cost} pt`, "var(--team-b)", true, missile.shortfall));
      }
    }

    this.el.innerHTML = `
      <div class="cell-sheet-inner">
        <div class="cell-info">
          <span class="cell-room">${escapeHtml(roomLabel)}</span>
          <span class="cell-status">${escapeHtml(statusLine)}</span>
        </div>
        <div class="cell-points">Team ${myTeamId} のポイント <b class="num">${myPoints}</b> pt</div>
        <div class="cell-actions">${buttons.join("")}</div>
      </div>
    `;

    this.attachClaim(key);
    this.attachItem(".missile-btn", () => this.confirmMissile(key, missile.outcome!, owner!, missile.cost));
    this.attachItem(".shield-btn", () => this.confirmShield(key, roomLabel, shield.cost));
  }

  private attachClaim(key: CellKey): void {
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

  private attachItem(sel: string, onConfirm: () => void): void {
    const b = this.el.querySelector(sel);
    if (b && !b.hasAttribute("disabled")) {
      b.addEventListener("click", onConfirm);
    }
  }

  // ミサイル・シールドは、押すと確認を1回出してから実行する。
  private confirmMissile(key: CellKey, outcome: MissileOutcome, targetTeamId: string, cost: number): void {
    const target = this.teams.find((t) => t.id === targetTeamId);
    this.renderConfirm(
      `Team ${target?.id ?? targetTeamId} のマスにミサイルを撃ちますか？　${cost} pt`,
      "撃つ",
      "var(--team-b)",
      // 保存（store.missile）と演出・盤面更新は home が順番に行う（演出中は更新を止めるため）。
      () => this.callbacks.onMissile(key, outcome, targetTeamId),
      () => this.callbacks.onClose(),
    );
  }

  private confirmShield(key: CellKey, roomLabel: string, cost: number): void {
    const myTeam = this.teams[0];
    this.renderConfirm(
      `${roomLabel} のマスにシールドを張りますか？　${cost} pt`,
      "張る",
      myTeam?.color ?? "var(--team-a)",
      () => this.callbacks.onShield(key),
      () => this.callbacks.onClose(),
    );
  }

  private renderConfirm(message: string, okLabel: string, okColor: string, onOk: () => void, onCancel: () => void): void {
    const actions = this.el.querySelector(".cell-actions");
    if (!actions) return;
    actions.innerHTML = `
      <p class="cell-confirm-msg">${escapeHtml(message)}</p>
      <div class="cell-confirm-btns">
        <button class="btn-text cs-confirm-cancel" style="color:var(--text-sub)">やめる</button>
        <button class="btn-primary cs-confirm-ok" style="background:${okColor}">${escapeHtml(okLabel)}</button>
      </div>
    `;
    actions.querySelector(".cs-confirm-cancel")!.addEventListener("click", onCancel);
    actions.querySelector(".cs-confirm-ok")!.addEventListener("click", () => {
      (actions.querySelector(".cs-confirm-ok") as HTMLButtonElement).disabled = true;
      onOk();
    });
  }
}

// ボタンの HTML。disabled のときは薄くして、不足ポイント（あと N pt）を右に添える。
function btn(cls: string, label: string, color: string, disabled: boolean, shortfall = 0): string {
  if (disabled) {
    const short = shortfall > 0 ? `<span class="cell-shortfall">あと ${shortfall} pt</span>` : "";
    return `<button class="btn-primary ${cls}" disabled style="opacity:0.4;background:var(--surface-2);color:var(--text-sub)">${escapeHtml(label)}${short}</button>`;
  }
  return `<button class="btn-primary ${cls}" style="background:${color}">${escapeHtml(label)}</button>`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] ?? c));
}
