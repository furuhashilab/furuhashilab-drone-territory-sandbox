// 参加の確認シート（下から出る）。チームは一度決めたら変えられないので、
// 参加の直前にもう一度だけ確認する。
import { el } from "./dom";
import { openSheet } from "./sheet";
import { teamColorVar } from "./model";
import type { TeamId } from "../../store/me";

/**
 * 「Team X で参加しますか？」の確認シートを出す。
 * 参加する → onConfirm（joinTeam を呼んで name へ進むのは呼び出し側）。
 * 戻って選び直す → 何も保存せずに閉じる。
 */
export function openConfirmSheet(
  parent: HTMLElement,
  team: TeamId,
  handlers: { onConfirm: () => void },
): void {
  const { close, panel } = openSheet(parent, "bottom", { className: "ob-confirm-sheet" });

  const title = el("h2", { class: "ob-confirm-title" }, [`Team ${team} で参加しますか？`]);
  const warn = el("p", { class: "ob-confirm-warn" }, [
    "参加したあとは、チームを変更できません。このチームで、シーズンの最後まで飛びます。",
  ]);

  const confirmBtn = el("button", { class: "ob-btn ob-btn--primary", type: "button" }, ["参加する"]);
  confirmBtn.style.background = teamColorVar(team);
  confirmBtn.addEventListener("click", () => {
    // 先にシートを閉じてから参加処理（画面遷移）に進む
    close();
    handlers.onConfirm();
  });

  const cancelBtn = el("button", { class: "ob-btn ob-btn--ghost", type: "button" }, ["戻って選び直す"]);
  cancelBtn.addEventListener("click", close);

  panel.append(title, warn, confirmBtn, cancelBtn);
}
