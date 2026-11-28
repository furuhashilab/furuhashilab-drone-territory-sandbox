// 「いまの現況」を表す部品：チーム画面に置く現況バーと、それを押すと開く現況シート。
// どちらも見るだけ（操作はできない）。言葉は model.ts、集計は summary の結果を使う。
import { el } from "./dom";
import { openSheet } from "./sheet";
import { buildMiniBoard } from "./board-mini";
import { statusHeadline, statusDetail, headcountsOf, hasActivity, teamMultiplierLabel } from "./model";
import type { BoardSummary } from "../../game/summary";
import type { TeamId } from "../../store/me";

/** A と B のマス数の割合を、青と橙の1本の棒で表す。 */
function buildStripe(summary: BoardSummary): HTMLElement {
  const stripe = el("div", { class: "ob-stripe" });
  const a = el("div", { class: "ob-stripe-a" });
  const b = el("div", { class: "ob-stripe-b" });
  // マス数を flex-grow の比率にする。両方 0 のときは半々にする（0 だと潰れるため）。
  const total = summary.cells.A + summary.cells.B;
  a.style.flexGrow = String(total === 0 ? 1 : summary.cells.A);
  b.style.flexGrow = String(total === 0 ? 1 : summary.cells.B);
  stripe.append(a, b);
  return stripe;
}

/** リードしているチームの色（同点・動きなしは既定色）。 */
function leadColor(summary: BoardSummary): string | undefined {
  if (!hasActivity(summary) || summary.lead === "draw") return undefined;
  return summary.lead === "A" ? "var(--team-a)" : "var(--team-b)";
}

/** 人数が少ないチームの倍率の文言。同人数なら null。 */
function minorityMultiplierNote(summary: BoardSummary): string | null {
  const hc = headcountsOf(summary);
  const minor: TeamId = summary.members.A <= summary.members.B ? "A" : "B";
  const label = teamMultiplierLabel(hc, minor);
  if (!label) return null;
  return `人数が少ないチームは、飛行時間を ${label} で数えます。`;
}

/** チーム画面の現況バー（バー全体がボタン）。押すと現況シートを開く。 */
export function buildStatusBar(summary: BoardSummary, onOpen: () => void): HTMLElement {
  const bar = el("button", { class: "ob-status-bar", type: "button" });

  const top = el("div", { class: "ob-status-top" });
  const headline = el("span", { class: "ob-status-headline" }, [
    "いまの現況：",
    (() => {
      const s = el("span", {}, [statusHeadline(summary)]);
      const c = leadColor(summary);
      if (c) s.style.color = c;
      s.style.fontWeight = "700";
      return s;
    })(),
  ]);
  const seeBoard = el("span", { class: "ob-status-see" }, ["盤面を見る ›"]);
  top.append(headline, seeBoard);

  const bottom = el("div", { class: "ob-status-bottom" });
  bottom.append(
    el("span", {}, [el("span", { class: "num" }, [String(summary.cells.A)]), " マス A"]),
    el("span", { class: "ob-status-days" }, [`残り${summary.seasonDaysLeft}日`]),
    el("span", {}, ["B ", el("span", { class: "num" }, [String(summary.cells.B)]), " マス"]),
  );

  bar.append(top, buildStripe(summary), bottom);
  bar.addEventListener("click", onOpen);
  return bar;
}

/** 現況シート（全画面）。見るだけ。 */
export function openStatusSheet(parent: HTMLElement, summary: BoardSummary): void {
  const { close, panel } = openSheet(parent, "full", { className: "ob-status-sheet" });

  // 見出し
  const head = el("div", { class: "ob-sheet-head" }, [
    el("h2", { class: "ob-sheet-title" }, ["いまの現況"]),
    el("span", { class: "ob-sheet-sub" }, [`シーズン残り${summary.seasonDaysLeft}日`]),
  ]);

  // 優勢の言葉
  const detail = el("p", { class: "ob-status-detail" }, [statusDetail(summary)]);
  const dc = leadColor(summary);
  if (dc) detail.style.color = dc;

  // スコア（マス数・人数）
  const scores = el("div", { class: "ob-score-row" }, [
    el("div", { class: "ob-score" }, [
      el("span", { class: "num ob-score-num" }, [String(summary.cells.A)]),
      el("span", { class: "ob-score-label" }, [`マス・${summary.members.A}人 A`]),
    ]),
    el("div", { class: "ob-score ob-score--right" }, [
      el("span", { class: "num ob-score-num" }, [String(summary.cells.B)]),
      el("span", { class: "ob-score-label" }, [`マス・${summary.members.B}人 B`]),
    ]),
  ]);

  const card = el("div", { class: "ob-status-card" }, [detail, buildStripe(summary), scores]);

  const note = minorityMultiplierNote(summary);
  if (note) card.append(el("p", { class: "ob-note" }, [note]));

  // 盤面の小さなマス目
  const boardWrap = el("div", { class: "ob-mini-wrap" }, [buildMiniBoard(summary)]);

  // 戻るボタン
  const backBtn = el("button", { class: "ob-btn ob-btn--ghost", type: "button" }, ["チーム選びに戻る"]);
  backBtn.addEventListener("click", close);

  panel.append(head, card, boardWrap, backBtn);
}
