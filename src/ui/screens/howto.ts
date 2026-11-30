// howto 画面（遊び方）。
//
// もとはメニューの中の「地の文」と「現在のルールの表」の2つに分かれていて、
// 入口も分かりにくかった。これを独立した画面（#/howto）にして、盤面の帯とメニューの
// 一番上から開けるようにする。
//
// 見た目は menu と同じ明るい画面。上に「遊び方」と閉じるボタン（✕ → ctx.back()）。
// 中身は紹介ページ（intro）のルールカードと同じ形（アイコン＋見出し＋1行）のカード。
// 数字はすべて season.rules から取り、画面に直接書かない（ルールを変えたらここも変わる）。
import type { RouterContext } from "../router";
import type { Rules } from "../../game/rules";
import { LocalStore } from "../../store/local";
import { SHIELD_MARK_SVG } from "../grid-board";

let root: HTMLElement | null = null;

// カード1枚の材料。body・note は無いカード（勝敗の説明など）もあるので任意。
// title・body は数字に番号用フォント（.num）を当てたいので HTML 文字列にする。
// 中身はこのファイルが組み立てる固定文と rules の数値だけで、外から来る文字は入らない。
type Card = {
  icon: string;
  title: string;
  body?: string;
  note?: string; // 見出し・本文の下に出す小さな注
  extra?: HTMLElement; // シールドの印の並びなど、文字以外の補足
};

// 数字は番号用フォント（tokens.css の --font-num。デザインの Outfit に当たる）で見せる。
const num = (n: number): string => `<span class="num">${n}</span>`;

/** 盤面と同じ盾の印を、無傷 → ひび → なし の3つ並べた補足。説明と盤面で見た目をそろえる。 */
function buildShieldDemo(): HTMLElement {
  // 盾は自分の色のマスの上に出るので、盤面と同じくチーム色のマスの上に印を重ねる。
  const items: { label: string; cracked?: boolean; none?: boolean }[] = [
    { label: "無傷" },
    { label: "ひび", cracked: true },
    { label: "なし", none: true },
  ];
  const wrap = document.createElement("div");
  wrap.className = "howto-shield-demo";
  for (const it of items) {
    const item = document.createElement("div");
    item.className = "howto-shield-item";
    // マス（チーム色）。none 以外は盾の印を重ねる。
    const cell = document.createElement("div");
    cell.className = "howto-shield-cell";
    if (!it.none) {
      const mark = document.createElement("div");
      mark.className = it.cracked ? "grid-shield cracked" : "grid-shield";
      mark.innerHTML = SHIELD_MARK_SVG;
      cell.appendChild(mark);
    }
    const label = document.createElement("div");
    label.className = "howto-shield-label";
    label.textContent = it.label;
    item.append(cell, label);
    wrap.appendChild(item);
  }
  return wrap;
}

/**
 * 遊び方カード6枚を作って返す。
 * 数字は引数の rules からだけ組み立てる（画面に直接書かない）。純粋な関数なのでテストから呼べる。
 */
export function buildHowtoCards(rules: Rules): HTMLElement {
  const cards: Card[] = [
    {
      icon: "🛩️",
      title: "飛ぶと、ポイント",
      body: `1分 = ${num(rules.pointsPerMinute)}pt。1日${num(rules.dailyCapMinutes)}分を上限にします`,
      note: "人数が少ないチームには、倍率がかかります",
    },
    {
      icon: "🟦",
      title: "となりのマスを取る",
      body: `空きマス ${num(rules.costNeutral)}pt、相手のマス ${num(rules.costSteal)}pt`,
    },
    {
      icon: "🚪",
      title: `部屋を取りきると +${num(rules.roomBonus)}pt`,
      body: "チームごとに、部屋ごと1回",
    },
    {
      icon: "🛡️",
      title: `シールド ${num(rules.shieldCost)}pt`,
      body: "ミサイル以外では奪われない鉄壁。壊すにはミサイル2発",
      extra: buildShieldDemo(),
    },
    {
      icon: "🚀",
      title: `ミサイル ${num(rules.missileCost)}pt`,
      body: "離れていても撃てる。シールドがなければ中立に戻る",
    },
    {
      icon: "🚩",
      title: "マスが多いチームの勝ち",
    },
  ];

  const wrap = document.createElement("div");
  wrap.className = "howto-cards";
  for (const c of cards) {
    const card = document.createElement("div");
    card.className = "howto-card";

    const icon = document.createElement("div");
    icon.className = "howto-icon";
    icon.textContent = c.icon;

    const text = document.createElement("div");
    text.className = "howto-text";
    const h = document.createElement("h3");
    h.innerHTML = c.title; // 数字に .num を当てるため HTML（中身は固定文＋数値のみ）
    text.appendChild(h);
    if (c.body) {
      const p = document.createElement("p");
      p.innerHTML = c.body; // 同上
      text.appendChild(p);
    }
    if (c.note) {
      const note = document.createElement("p");
      note.className = "howto-note";
      note.textContent = c.note;
      text.appendChild(note);
    }
    if (c.extra) text.appendChild(c.extra);

    card.append(icon, text);
    wrap.appendChild(card);
  }
  return wrap;
}

export async function mount(parent: HTMLElement, ctx: RouterContext): Promise<void> {
  // ルールの数字はシーズン設定から取る（LocalStore。Supabase 版でも同じ形で読める）。
  const { season } = await new LocalStore().loadSeason();

  root = document.createElement("div");
  root.className = "howto-screen";
  root.dataset.screen = "howto";

  const header = document.createElement("div");
  header.className = "sheet-header";
  header.innerHTML = `
    <span class="sheet-title">遊び方</span>
    <button class="btn-close howto-close" aria-label="閉じる">✕</button>
  `;

  const body = document.createElement("div");
  body.className = "sheet-body howto-body";
  body.appendChild(buildHowtoCards(season.rules));

  root.append(header, body);
  parent.append(root);

  // 閉じる：1つ前の画面に戻る（盤面から来たら盤面、メニューから来たらメニュー）。
  root.querySelector(".howto-close")!.addEventListener("click", () => ctx.back());
}

export function unmount(): void {
  root?.remove();
  root = null;
}
