// team 画面（チームを選ぶ）。
// チームは一度決めたら変えられないので、現況を見せ → 選び → 確認シートで念押し → joinTeam。
// 倍率は共通部分の関数（calcTeamMultiplier 由来の teamMultiplierLabel）から取り、画面で計算しない。
import type { RouterContext } from "../router";
import { el } from "../onboarding/dom";
import { teamMultiplierLabel, headcountsOf, teamColorVar } from "../onboarding/model";
import { buildStatusBar, openStatusSheet } from "../onboarding/status";
import { openConfirmSheet } from "../onboarding/confirm";
import { loadBoardSummary } from "../onboarding/current";
import "../onboarding/onboarding.css";
import { getMe, isTeamFull, remainingSlots, joinTeam } from "../../store/me";
import type { TeamId } from "../../store/me";
import { TEAM_CAPACITY } from "../../config/settings";
import type { BoardSummary } from "../../game/summary";

let root: HTMLElement | null = null;

/** 参加済みの人数の丸と、空き枠の点線の丸（上限まで）。 */
function buildDots(count: number): HTMLElement {
  const dots = el("div", { class: "ob-dots" });
  for (let i = 0; i < TEAM_CAPACITY.perTeam; i++) {
    dots.append(el("div", { class: `ob-dot ${i < count ? "filled" : "empty"}` }));
  }
  return dots;
}

/** 1枚のチームカードの中身の文言。満員・倍率を出し分ける。 */
function teamMeta(team: TeamId, summary: BoardSummary): string {
  const count = summary.members[team];
  if (isTeamFull(team)) return `満員（${count}人）`;
  const left = remainingSlots(team);
  let text = `いま ${count}人・あと${left}人`;
  const mult = teamMultiplierLabel(headcountsOf(summary), team);
  // 人数が少ない方のチームにだけ倍率が出る（同人数なら null）。
  if (mult) text += `・いまは飛行時間を ${mult} で数える`;
  return text;
}

export function mount(parent: HTMLElement, ctx: RouterContext): void {
  root = el("div", { class: "ob-root ob-team", "data-screen": "team" });
  const page = el("div", { class: "ob-page ob-page--fill" });
  root.append(page);
  parent.append(root);

  // すでに参加している場合（name から戻ってきたときなど）は「参加済み」の表示にする。
  const me = getMe();
  const joinedTeam: TeamId | null = me ? me.team : null;

  // 見出し
  const back = el("button", { class: "ob-back", type: "button", "aria-label": "紹介ページに戻る" }, ["‹"]);
  back.addEventListener("click", () => ctx.navigate("intro"));
  page.append(
    el("div", { class: "ob-head-row" }, [back, el("h1", { class: "ob-title" }, ["チームを選ぶ"])]),
    el("p", { class: "ob-subtext" }, [
      "いまの盤面を見て、シーズンの最後まで一緒に飛ぶチームを選んでください。",
    ]),
  );

  // いったん空のカード置き場・参加ボタンを置き、現況の読み込み後に中身を入れる
  const cardsWrap = el("div", { style: "display:flex;flex-direction:column;gap:12px" });
  const lock = el("div", { class: "ob-lock" }, [
    el("div", { class: "ob-lock-icon" }, ["🔒"]),
    el("div", {}, [
      el("p", { class: "ob-lock-title" }, ["チームは、あとから変更できません"]),
      el("p", { class: "ob-lock-sub" }, ["間違えたときは、管理者に相談してください。"]),
    ]),
  ]);
  const joinWrap = el("div", { class: "ob-join-wrap" });
  page.append(cardsWrap, lock, joinWrap);

  let selected: TeamId | null = joinedTeam;

  void loadBoardSummary().then((summary) => {
    if (!root) return; // 読み込み中に画面を離れていたら何もしない

    // ---- チームカード ----
    const cards: Record<TeamId, HTMLElement> = { A: buildCard("A"), B: buildCard("B") };
    cardsWrap.append(cards.A, cards.B);

    function buildCard(team: TeamId): HTMLButtonElement {
      const card = el("button", { class: `ob-team-card ${team.toLowerCase()}`, type: "button" }, [
        el("div", { class: "ob-team-card-top" }, [
          el("div", { class: "ob-team-card-name" }, [`Team ${team}`]),
          buildDots(summary.members[team]),
        ]),
        el("div", { class: "ob-team-card-meta" }, [teamMeta(team, summary)]),
      ]);
      card.addEventListener("click", () => {
        if (joinedTeam) return; // 参加後は選び直せない
        if (isTeamFull(team)) return; // 満員は選べない
        selected = team;
        refresh();
      });
      return card;
    }

    // ---- 参加ボタン ----
    const joinBtn = el("button", { class: "ob-btn", type: "button" });
    joinWrap.append(buildStatusBar(summary, () => openStatusSheet(root as HTMLElement, summary)), joinBtn);

    joinBtn.addEventListener("click", () => {
      if (joinedTeam) {
        // 参加済み：名前が未設定なら name、設定済みなら home へ
        ctx.navigate(me && me.display_name ? "home" : "name");
        return;
      }
      if (!selected) return;
      openConfirmSheet(root as HTMLElement, selected, {
        onConfirm: () => {
          joinTeam(selected as TeamId);
          ctx.navigate("name");
        },
      });
    });

    // ---- 選択状態をカードとボタンに反映 ----
    function refresh(): void {
      for (const team of ["A", "B"] as TeamId[]) {
        const card = cards[team];
        card.classList.toggle("selected", selected === team);
        card.classList.toggle("dim", selected !== null && selected !== team);
        card.classList.toggle("full", isTeamFull(team) && selected !== team);
      }

      if (joinedTeam) {
        joinBtn.className = "ob-btn ob-btn--primary";
        joinBtn.style.background = teamColorVar(joinedTeam);
        joinBtn.textContent = `Team ${joinedTeam} に参加済み（次へ）`;
      } else if (selected) {
        joinBtn.className = "ob-btn ob-btn--primary";
        joinBtn.style.background = teamColorVar(selected);
        joinBtn.textContent = `Team ${selected} で参加する`;
      } else {
        joinBtn.className = "ob-btn ob-btn--disabled";
        joinBtn.style.background = "";
        joinBtn.textContent = "チームを選んでください";
      }
    }
    refresh();
  });
}

export function unmount(): void {
  root?.remove();
  root = null;
}
