// intro 画面（紹介ページ）。初めて開いたときだけ出る（2回目からはルーターが home へ送る）。
// 夜のカメラ越しに盤面を見る意匠。暗い配色は onboarding.css の .ob-root で固定する。
// 動きは prefers-reduced-motion で止まる（アニメーションは app.css 側で一括無効化される）。
import type { RouterContext } from "../router";
import { el, svgEl } from "../onboarding/dom";
import "../onboarding/onboarding.css";

let root: HTMLElement | null = null;

/** カメラ越しの傾いた盤面（飾り）。手前をドローンが飛ぶ。 */
function buildHero(): HTMLElement {
  const hero = el("div", { class: "ob-hero" });

  // 四隅のかぎ括弧
  for (const pos of ["tl", "tr", "bl", "br"]) {
    hero.append(el("div", { class: `ob-hero-corner ${pos}` }));
  }

  // REC / ALT 表示（数値はサンプル）
  const hud = el("div", { class: "ob-hud" }, [
    el("span", { class: "ob-hud-rec" }, [el("span", { class: "ob-rec-dot" }), "REC 00:15:06"]),
    el("span", {}, ["ALT 12 m"]),
  ]);
  hero.append(hud);

  // 傾けた盤面（6×8 の飾り。実データではなく雰囲気用）。
  const stage = el("div", { class: "ob-hero-stage" });
  const board = el("div", { class: "ob-tilt-board" });
  board.style.gridTemplateColumns = "repeat(8, 1fr)";
  const painted: Record<number, "a" | "b"> = { 0: "a", 1: "a", 8: "a", 16: "a", 7: "b", 15: "b", 23: "b", 31: "b" };
  for (let i = 0; i < 48; i++) {
    const cls = painted[i] ? ` is-${painted[i]}` : "";
    board.append(el("div", { class: `ob-tilt-cell${cls}` }));
  }
  stage.append(board, buildDroneShadow(), buildDrone());
  hero.append(stage);

  // 見出し
  const foot = el("div", { class: "ob-hero-foot" }, [
    el("p", { class: "ob-hero-kicker" }, ["古橋研究室 ドローン部"]),
    el("h1", { class: "ob-hero-title" }, ["飛ぶほど、自分たちの領土が広がる。"]),
    el("p", { class: "ob-hero-lead" }, [
      "練習で飛ばした時間が、そのまま陣地になる。2チームで競う、ドローン部の陣取りゲーム。",
    ]),
  ]);
  hero.append(foot);
  return hero;
}

/** ドローンの絵（SVG）。プロペラが回る。 */
function buildDrone(): SVGElement {
  const s = svgEl("svg", { class: "ob-drone", viewBox: "0 0 120 70" });
  // 腕（X字）
  s.append(svgEl("line", { x1: "30", y1: "22", x2: "90", y2: "48", stroke: "var(--text-sub)", "stroke-width": "4", "stroke-linecap": "round" }));
  s.append(svgEl("line", { x1: "90", y1: "22", x2: "30", y2: "48", stroke: "var(--text-sub)", "stroke-width": "4", "stroke-linecap": "round" }));
  // 本体
  s.append(svgEl("rect", { x: "48", y: "28", width: "24", height: "14", rx: "5", fill: "var(--text)" }));
  // 4つのプロペラ（回る）
  for (const [cx, cy] of [[30, 22], [90, 22], [30, 48], [90, 48]]) {
    const g = svgEl("g", { class: "ob-rotor" });
    g.append(svgEl("ellipse", { cx: String(cx), cy: String(cy), rx: "16", ry: "4", fill: "var(--team-a)", opacity: "0.7" }));
    g.append(svgEl("circle", { cx: String(cx), cy: String(cy), r: "3", fill: "var(--text)" }));
    s.append(g);
  }
  return s;
}

function buildDroneShadow(): HTMLElement {
  return el("div", { class: "ob-drone-shadow" });
}

/** ルールの3枚のカード（文言は紹介ページのとおり）。 */
function buildRuleCards(): HTMLElement {
  const data = [
    { icon: "🛩️", title: "飛ばして、ログを登録", body: "DJI Fly の飛行ログを選ぶだけ。飛んだ時間が自動で読み取られる。" },
    { icon: "🟦", title: "5分飛ぶと、1マス", body: "塗れるのは、自分たちの陣地のとなりだけ。光っているマスをタップ。" },
    { icon: "🚩", title: "マスが多いチームの勝ち", body: "ポイントはチームで共有。誰が飛んでも、チームの陣地になる。" },
  ];
  const wrap = el("div", {});
  for (const d of data) {
    wrap.append(
      el("div", { class: "ob-rule-card" }, [
        el("div", { class: "ob-rule-icon" }, [d.icon]),
        el("div", { class: "ob-rule-text" }, [el("h3", {}, [d.title]), el("p", {}, [d.body])]),
      ]),
    );
  }
  return wrap;
}

/** 草のカレンダーのプレビュー（見た目のサンプル）。 */
function buildGrassPreview(): HTMLElement {
  const grid = el("div", { class: "ob-grass-grid" });
  // 4週間ぶんのサンプル。濃さは透明度で表す（色は team-a のみ）。
  const levels = [0, 0.2, 0.4, 0.6, 0.85, 1];
  for (let i = 0; i < 28; i++) {
    const cell = el("div", { class: "ob-grass-cell" });
    const lv = levels[(i * 7 + 3) % levels.length];
    if (lv > 0) {
      cell.style.background = "var(--team-a)";
      cell.style.opacity = String(lv);
    }
    grid.append(cell);
  }
  return el("div", { class: "ob-grass-card" }, [
    el("p", { class: "ob-grass-label" }, ["チームの今シーズン"]),
    el("p", { class: "ob-grass-total num" }, ["12 時間 40 分"]),
    grid,
    el("div", { class: "ob-grass-foot" }, [el("span", {}, ["4週間前"]), el("span", {}, ["今日"])]),
  ]);
}

export function mount(parent: HTMLElement, ctx: RouterContext): void {
  root = el("div", { class: "ob-root ob-intro", "data-screen": "intro" });
  const page = el("div", { class: "ob-page" });

  // ヒーロー
  page.append(buildHero());

  // 最初の行動ボタン
  const startBtn = el("button", { class: "ob-btn ob-btn--primary", type: "button" }, ["はじめる"]);
  startBtn.addEventListener("click", () => ctx.navigate("team"));
  const howBtn = el("button", { class: "ob-btn ob-btn--ghost", type: "button" }, ["遊び方を見る"]);
  page.append(el("div", { class: "ob-cta-group" }, [startBtn, howBtn]));

  // ルール説明
  const rules = el("div", { class: "ob-section", id: "ob-rules" }, [
    el("h2", { class: "ob-section-title" }, ["遊び方は、3つだけ。"]),
    buildRuleCards(),
  ]);
  page.append(rules);
  howBtn.addEventListener("click", () => rules.scrollIntoView({ behavior: "smooth", block: "start" }));

  // 草カレンダー
  page.append(
    el("div", { class: "ob-section" }, [
      el("h2", { class: "ob-section-title" }, ["飛んだ時間が、積み上がる。"]),
      el("p", { class: "ob-section-lead" }, ["1回の練習は短くても、続ければ盤面とカレンダーに残る。"]),
      buildGrassPreview(),
    ]),
  );

  // チーム紹介（人数・倍率はサンプル表示）
  page.append(
    el("div", { class: "ob-section" }, [
      el("h2", { class: "ob-section-title" }, ["2チームで、競う。"]),
      el("div", { class: "ob-team-intro" }, [
        el("div", { class: "ob-team-intro-card a" }, [
          el("div", { class: "ob-team-intro-name" }, ["Team A"]),
          el("div", { class: "ob-team-intro-sub" }, ["青チーム"]),
        ]),
        el("div", { class: "ob-team-intro-card b" }, [
          el("div", { class: "ob-team-intro-name" }, ["Team B"]),
          el("div", { class: "ob-team-intro-sub" }, ["橙チーム"]),
        ]),
      ]),
      el("p", { class: "ob-section-lead", style: "margin-top:16px" }, [
        "人数の少ないチームは、飛んだ時間を多めに数える。1日に数えるのは1人30分まで。",
      ]),
    ]),
  );

  // 最後のボタン
  const finalBtn = el("button", { class: "ob-btn ob-btn--primary", type: "button" }, ["チームを選んで、はじめる"]);
  finalBtn.addEventListener("click", () => ctx.navigate("team"));
  page.append(
    el("div", { class: "ob-final" }, [
      el("h2", { class: "ob-final-title" }, ["さあ、今日も飛ぼう。"]),
      finalBtn,
      el("p", { class: "ob-final-note" }, ["2回目からは盤面がすぐ開きます。遊び方はメニューからいつでも見られます。"]),
    ]),
  );

  root.append(page);
  parent.append(root);
}

export function unmount(): void {
  root?.remove();
  root = null;
}
