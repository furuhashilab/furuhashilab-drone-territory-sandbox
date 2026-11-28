// 盤面の演出（ミサイル・シールド）。SVG と Web Animations API（CSS）だけで作る。
// 外部ライブラリ・外部通信は使わない（CLAUDE.md）。
//
// 演出はどれも 1.5秒以内。端末で「視差効果を減らす」（prefers-reduced-motion）が
// オンのときは、何も描かずすぐ解決する（呼び出し側が結果だけを即座に出す）。
//
// 色は tokens.css の変数か、チームの色（青・橙）だけを使う。新しい色は足さない。
// 座標はすべて盤面（GridBoard の inner）のローカル px。盤面を回して描いていても、
// 呼び出し側が回転後の中心座標を渡すので、演出の向きと位置もその回転に合う。
import type { MissileOutcome } from "../game/engine";

export type Pt = { x: number; y: number };

const SVGNS = "http://www.w3.org/2000/svg";

// シールドの「力場」の線の色。盾は自分の色のマスの上に出るので、チーム色だと同色で見えない。
// 常設の盾マーク（grid-board の CSS）と同じく var(--surface) を基調にして、どの色のマスでも見えるようにする。
// var(--surface) は tokens.css の変数（明＝白系／暗＝濃色）。チーム色は淡いにじみ（fill）だけに使う。
const FIELD_INK = "var(--surface)";

// 二次ベジェ（始点 p0・制御点 p1・終点 p2）上の点を返す（弓なりの弾道に使う）。
function bezier(p0: Pt, p1: Pt, p2: Pt, t: number): Pt {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}

// 正六角形（とがった上）の頂点を polygon 用の文字列で返す。
function hexPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 90);
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(" ");
}

function el(tag: string, attrs: Record<string, string>): SVGElement {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

// SVG 要素は transform の基準が原点(0,0)なので、scale / rotate は自分の中心を基準にする。
// transform-box: fill-box で「要素自身の囲み」を基準にし、中心を原点にする。
function centered<T extends SVGElement>(e: T): T {
  e.style.transformBox = "fill-box";
  e.style.transformOrigin = "center";
  return e;
}

// 盤面いっぱいの SVG を作って layer に重ねる。pointer-events は通さない（盤面の操作を邪魔しない）。
function makeSvg(layer: HTMLElement): SVGSVGElement {
  const w = layer.clientWidth || layer.offsetWidth;
  const h = layer.clientHeight || layer.offsetHeight;
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("width", String(w));
  svg.setAttribute("height", String(h));
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("class", "fx-layer");
  svg.style.position = "absolute";
  svg.style.left = "0";
  svg.style.top = "0";
  svg.style.pointerEvents = "none";
  svg.style.overflow = "visible";
  svg.style.zIndex = "6";
  layer.appendChild(svg);
  return svg;
}

// WAAPI の animate を Promise にする。finished が無い環境でも setTimeout で必ず解決する。
function animate(node: Element, keyframes: Keyframe[], opts: KeyframeAnimationOptions): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    try {
      const anim = node.animate(keyframes, opts);
      anim.addEventListener?.("finish", finish);
      anim.addEventListener?.("cancel", finish);
    } catch {
      finish();
      return;
    }
    const total = (Number(opts.duration) || 0) + (Number(opts.delay) || 0) + 30;
    setTimeout(finish, total);
  });
}

/**
 * ミサイルの演出。
 * 1. 狙ったマスに照準の輪が出る。
 * 2. 自チームの基地から弓なりの弾道で弾が飛び、狙ったマスに落ちる。
 * 3. 着弾：
 *    - シールドなし：小さな爆発と煙 → （呼び出し側が）相手の色から中立の色に変える。
 *    - シールドあり：表面で弾かれる光が走り、ひびが入る。
 *    - ひび → 壊れる：六角形の破片になって散る。
 */
export function playMissileFx(opts: {
  layer: HTMLElement;
  from: Pt;
  to: Pt;
  cell: number;
  outcome: MissileOutcome;
  attackerColor: string;
  targetColor: string;
  reduced: boolean;
}): Promise<void> {
  const { layer, from, to, cell, outcome, attackerColor, targetColor, reduced } = opts;
  if (reduced) return Promise.resolve();

  const svg = makeSvg(layer);
  const r = cell * 0.42;

  // 弓なりの制御点：始点と終点の中間を、距離に応じて上へ持ち上げる。
  const mid: Pt = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const ctrl: Pt = { x: mid.x, y: mid.y - Math.max(cell * 1.5, dist * 0.4) };

  // 弾道の線（うっすら引いて、弾が進むのに合わせて現れる）。
  const pathD = `M ${from.x} ${from.y} Q ${ctrl.x} ${ctrl.y} ${to.x} ${to.y}`;
  const trail = el("path", {
    d: pathD, fill: "none", stroke: attackerColor,
    "stroke-width": "2", "stroke-linecap": "round", opacity: "0.45",
  });
  const len = dist * 1.3;
  trail.setAttribute("stroke-dasharray", String(len));
  trail.setAttribute("stroke-dashoffset", String(len));
  svg.appendChild(trail);

  const FLY = 680; // 飛ぶ時間

  // 照準の輪（着弾の少し前に出す）。
  const reticle = centered(el("circle", {
    cx: String(to.x), cy: String(to.y), r: String(r),
    fill: "none", stroke: attackerColor, "stroke-width": "2.5", opacity: "0",
  }));
  svg.appendChild(reticle);

  // 弾（光る点）。
  const bullet = el("circle", {
    cx: "0", cy: "0", r: String(Math.max(3, cell * 0.14)),
    fill: attackerColor,
  });
  bullet.style.filter = "drop-shadow(0 0 6px currentColor)";
  (bullet as SVGElement).style.color = attackerColor;
  svg.appendChild(bullet);

  // 弾の位置を弓なりにサンプルして動かす。
  const steps = 24;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const p = bezier(from, ctrl, to, i / steps);
    frames.push({ transform: `translate(${p.x}px, ${p.y}px)`, offset: i / steps });
  }

  const flights: Promise<void>[] = [
    animate(bullet, frames, { duration: FLY, easing: "cubic-bezier(0.4, 0, 0.9, 0.9)", fill: "forwards" }),
    animate(trail, [{ strokeDashoffset: len }, { strokeDashoffset: len - dist }], { duration: FLY, easing: "ease-out", fill: "forwards" }),
    animate(reticle, [{ opacity: 0, transform: "none" }, { opacity: 0.9 }], { duration: 240, delay: FLY - 220, easing: "ease-out", fill: "forwards" }),
  ];

  return Promise.all(flights).then(() => {
    bullet.remove();
    // 照準は着弾でふっと消す。
    void animate(reticle, [{ opacity: 0.9 }, { opacity: 0, transform: "scale(1.3)" }], { duration: 260, easing: "ease-out", fill: "forwards" });
    void animate(trail, [{ opacity: 0.45 }, { opacity: 0 }], { duration: 300, fill: "forwards" });
    const impact =
      outcome === "neutralized" ? explode(svg, to, r, attackerColor)
      : outcome === "cracked" ? shieldHit(svg, to, r, targetColor, false)
      : shieldHit(svg, to, r, targetColor, true);
    return impact.then(() => { svg.remove(); });
  });
}

// シールドなしへの着弾：爆発（広がる輪）と煙（いくつかの粒）。
function explode(svg: SVGSVGElement, at: Pt, r: number, color: string): Promise<void> {
  const ring = centered(el("circle", { cx: String(at.x), cy: String(at.y), r: String(r * 0.3), fill: "none", stroke: color, "stroke-width": "3" }));
  svg.appendChild(ring);
  const puffs: SVGElement[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (Math.PI * 2 * i) / 5;
    const puff = centered(el("circle", { cx: String(at.x), cy: String(at.y), r: String(r * 0.22), fill: "var(--text-sub)", opacity: "0.5" }));
    svg.appendChild(puff);
    puffs.push(puff);
    const dx = Math.cos(a) * r * 0.9;
    const dy = Math.sin(a) * r * 0.9;
    void animate(puff, [
      { transform: "translate(0,0) scale(0.6)", opacity: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(1.2)`, opacity: 0 },
    ], { duration: 460, easing: "ease-out", fill: "forwards" });
  }
  return animate(ring, [
    { transform: "scale(0.3)", opacity: 1 },
    { transform: "scale(1.8)", opacity: 0 },
  ], { duration: 420, easing: "ease-out", fill: "forwards" });
}

// シールドへの着弾：表面で弾かれる光とひび。broken=true なら六角形が破片になって散る。
// シールドの見た目は力場の色（FIELD_INK）で描く＝自分の色のマスの上でも見える。
function shieldHit(svg: SVGSVGElement, at: Pt, r: number, color: string, broken: boolean): Promise<void> {
  void color;
  const ink = FIELD_INK;
  // 弾かれる光（六角のドーム輪郭が一瞬強く光る）。
  const dome = centered(el("polygon", { points: hexPoints(at.x, at.y, r), fill: "none", stroke: ink, "stroke-width": "3", opacity: "0" }));
  svg.appendChild(dome);
  void animate(dome, [
    { opacity: 0, transform: "scale(0.9)" },
    { opacity: 1, transform: "scale(1.05)" },
    { opacity: broken ? 0 : 0.0, transform: "scale(1)" },
  ], { duration: 360, easing: "ease-out", fill: "forwards" });

  if (!broken) {
    // ひびの線（中心から外へ数本）。
    for (let i = 0; i < 3; i++) {
      const a = (Math.PI * 2 * i) / 3 + 0.4;
      const x2 = at.x + Math.cos(a) * r * 0.9;
      const y2 = at.y + Math.sin(a) * r * 0.9;
      const crack = el("path", { d: `M ${at.x} ${at.y} L ${(at.x + x2) / 2 + 3} ${(at.y + y2) / 2} L ${x2} ${y2}`, fill: "none", stroke: ink, "stroke-width": "1.6", opacity: "0" });
      svg.appendChild(crack);
      void animate(crack, [{ opacity: 0 }, { opacity: 0.9 }, { opacity: 0.7 }], { duration: 300, delay: 120, fill: "forwards" });
    }
    return animate(dome, [{}, {}], { duration: 480 });
  }

  // 壊れる：六角形の破片（三角）が外へ飛んで消える。
  const shards: SVGElement[] = [];
  for (let i = 0; i < 6; i++) {
    const a1 = (Math.PI / 180) * (60 * i - 90);
    const a2 = (Math.PI / 180) * (60 * (i + 1) - 90);
    const p1 = `${(at.x + r * Math.cos(a1)).toFixed(1)},${(at.y + r * Math.sin(a1)).toFixed(1)}`;
    const p2 = `${(at.x + r * Math.cos(a2)).toFixed(1)},${(at.y + r * Math.sin(a2)).toFixed(1)}`;
    const shard = centered(el("polygon", { points: `${at.x},${at.y} ${p1} ${p2}`, fill: ink, opacity: "0.6" }));
    svg.appendChild(shard);
    shards.push(shard);
    const am = (a1 + a2) / 2;
    const dx = Math.cos(am) * r * 1.4;
    const dy = Math.sin(am) * r * 1.4;
    void animate(shard, [
      { transform: "translate(0,0) rotate(0deg)", opacity: 0.6 },
      { transform: `translate(${dx}px, ${dy}px) rotate(${(i % 2 ? 1 : -1) * 90}deg)`, opacity: 0 },
    ], { duration: 520, easing: "ease-out", fill: "forwards" });
  }
  return new Promise((res) => setTimeout(res, 540));
}

/**
 * シールドの演出：
 * - 選んだマスの中心から光の輪が広がる。
 * - 六角形の格子でできた半透明のドームが立ち上がる（SF の防御フィールド風）。
 * 立ち上がったあとの「表面を流れる薄い光」は、盤面の常設の盾マーク側（CSS）で控えめに出す。
 */
export function playShieldFx(opts: {
  layer: HTMLElement;
  at: Pt;
  cell: number;
  color: string;
  reduced: boolean;
}): Promise<void> {
  const { layer, at, cell, color, reduced } = opts;
  if (reduced) return Promise.resolve();

  const svg = makeSvg(layer);
  const r = cell * 0.46;
  const ink = FIELD_INK; // 力場の線（どの色のマスでも見える）。color はチーム色の淡いにじみに使う。

  // 広がる光の輪。
  const ring = centered(el("circle", { cx: String(at.x), cy: String(at.y), r: String(r), fill: "none", stroke: ink, "stroke-width": "3" }));
  svg.appendChild(ring);
  void animate(ring, [
    { transform: "scale(0.2)", opacity: 0.9 },
    { transform: "scale(1.6)", opacity: 0 },
  ], { duration: 560, easing: "ease-out", fill: "forwards" });

  // 六角格子のドーム（外枠＋内側の格子線）。下から立ち上がるように scaleY で見せる。
  const group = el("g", { opacity: "0" }) as SVGGElement;
  // ドームは下（マスの底）から立ち上がるので、基準をマス下端にする（view-box 座標）。
  group.style.transformBox = "view-box";
  group.style.transformOrigin = `${at.x}px ${at.y + r}px`;
  const outer = el("polygon", { points: hexPoints(at.x, at.y, r), fill: color, "fill-opacity": "0.2", stroke: ink, "stroke-width": "2.2" });
  group.appendChild(outer);
  // 内側の格子（小さい六角と、中心から頂点への線）。
  group.appendChild(el("polygon", { points: hexPoints(at.x, at.y, r * 0.6), fill: "none", stroke: ink, "stroke-width": "1", "stroke-opacity": "0.7" }));
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 90);
    group.appendChild(el("line", {
      x1: String(at.x), y1: String(at.y),
      x2: String(at.x + r * Math.cos(a)), y2: String(at.y + r * Math.sin(a)),
      stroke: ink, "stroke-width": "0.8", "stroke-opacity": "0.6",
    }));
  }
  svg.appendChild(group);

  return animate(group, [
    { opacity: 0, transform: "translateY(6px) scaleY(0.2)" },
    { opacity: 1, transform: "translateY(0) scaleY(1.06)", offset: 0.75 },
    { opacity: 1, transform: "translateY(0) scaleY(1)" },
  ], { duration: 640, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "forwards" }).then(() => {
    // 立ち上がったドームは少し残してからフェードアウト（常設の印に引き継ぐ）。
    return animate(group, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: 140, fill: "forwards" })
      .then(() => { svg.remove(); });
  });
}
