// name 画面（名前を決める）。チームはすでに決まっている（戻ってもチームは変えられない）。
// 空・重複では進ませない。保存は me.ts の setDisplayName（重複チェックもそこが持つ）。
import type { RouterContext } from "../router";
import { el } from "../onboarding/dom";
import { initialOf, teamColorVar } from "../onboarding/model";
import "../onboarding/onboarding.css";
import { getMe, setDisplayName, MemberError } from "../../store/me";

const MAX = 12;

let root: HTMLElement | null = null;

export function mount(parent: HTMLElement, ctx: RouterContext): void {
  const me = getMe();
  if (!me) {
    // チーム未選択で直接来た場合の保険（通常はルーターが team へ送る）
    ctx.navigate("team");
    return;
  }
  const team = me.team;
  const color = teamColorVar(team);

  root = el("div", { class: "ob-root ob-name", "data-screen": "name" });
  const page = el("div", { class: "ob-page ob-page--fill" });
  root.append(page);
  parent.append(root);

  // 見出し行（戻る＋参加チームの表示）
  const back = el("button", { class: "ob-back", type: "button", "aria-label": "チーム選びに戻る" }, ["‹"]);
  back.addEventListener("click", () => ctx.navigate("team"));
  const pillDot = el("span", { class: "ob-team-pill-dot" });
  pillDot.style.background = color;
  page.append(
    el("div", { class: "ob-head-row" }, [
      back,
      el("div", { class: "ob-team-pill" }, [pillDot, el("span", { class: "ob-team-pill-text" }, [`Team ${team} に参加`])]),
    ]),
    el("h1", { class: "ob-title" }, ["あなたの名前を決めてください"]),
    el("p", { class: "ob-subtext" }, ["チームのメンバーに表示されます。本名でもニックネームでもOKです。"]),
  );

  // 入力欄
  const input = el("input", {
    class: "ob-input",
    type: "text",
    maxlength: MAX,
    placeholder: "例：ソラ",
    autocomplete: "off",
    "aria-label": "表示名",
  }) as HTMLInputElement;
  const counter = el("span", { class: "num" }, [`0 / ${MAX}文字`]);
  const hint = el("span", { class: "ob-field-hint" }, ["名前を入力してください"]);
  page.append(
    el("div", {}, [
      el("p", { class: "ob-field-label" }, ["表示名"]),
      input,
      el("div", { class: "ob-field-foot" }, [hint, counter]),
    ]),
  );

  // プレビュー
  const avatar = el("div", { class: "ob-avatar" }, ["?"]);
  avatar.style.background = color;
  const previewName = el("span", {}, ["（未入力）"]);
  const previewLine = el("div", { class: "ob-preview-line" }, [
    previewName,
    el("span", { class: "ob-preview-team" }, [`　・Team ${team}`]),
  ]);
  page.append(
    el("div", { class: "ob-preview" }, [
      avatar,
      el("div", { class: "ob-preview-text" }, [
        el("div", { class: "ob-preview-label" }, ["こう表示されます"]),
        previewLine,
      ]),
    ]),
  );

  // 注意書き
  page.append(el("p", { class: "ob-note" }, ["名前は、あとから設定で変えられます。（チームは変えられません）"]));

  // 送信ボタン
  const submit = el("button", { class: "ob-btn ob-btn--disabled", type: "button" }, ["この名前ではじめる"]);
  page.append(el("div", { style: "margin-top:auto" }, [submit]));

  // 入力に合わせて表示を更新する
  function update(): void {
    const value = input.value;
    const trimmed = value.trim();
    const length = Array.from(value).length;
    counter.textContent = `${length} / ${MAX}文字`;
    avatar.textContent = initialOf(value);
    previewName.textContent = trimmed || "（未入力）";

    // 入力中はエラーを消し、既定のヒントに戻す
    hint.classList.remove("error");
    hint.textContent = trimmed ? "" : "名前を入力してください";

    const ok = trimmed.length > 0;
    submit.className = ok ? "ob-btn ob-btn--primary" : "ob-btn ob-btn--disabled";
    submit.style.background = ok ? color : "";
  }
  input.addEventListener("input", update);

  submit.addEventListener("click", () => {
    const trimmed = input.value.trim();
    if (!trimmed) return; // 空では進めない
    try {
      setDisplayName(trimmed);
      ctx.navigate("home");
    } catch (err) {
      // 同じチームに同じ名前があるときなどは進ませず、入力欄の下に出す
      hint.classList.add("error");
      hint.textContent = err instanceof MemberError && err.code === "name_duplicate"
        ? "同じ名前の人がいます"
        : err instanceof MemberError
          ? err.message
          : "登録できませんでした";
    }
  });

  update();
}

export function unmount(): void {
  root?.remove();
  root = null;
}
