// オンボーディング画面で使う、ごく小さな DOM 組み立てヘルパー。
// 画面が innerHTML を使わず（文字列の組み立てで名前がユーザー入力と混ざる事故を避ける）、
// createElement で部品を組めるようにする。来年度の部員が読んでも流れが追えるよう、
// 「属性 → 子」の順で素直に作るだけにしてある。

type Attrs = Record<string, string | number | boolean | undefined>;
type Child = Node | string | null | undefined;

/** タグ・属性・子から要素を作る。class は className、他は setAttribute で付ける。 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  children: Child[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (key === "class") node.className = String(value);
    else if (key === "text") node.textContent = String(value);
    else node.setAttribute(key, String(value));
  }
  for (const child of children) {
    if (child == null) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

/** SVG 要素を作る（ドローンの絵やアイコンに使う。名前空間が HTML と違うので別関数）。 */
export function svgEl(tag: string, attrs: Record<string, string | number> = {}, children: Node[] = []): SVGElement {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  for (const child of children) node.append(child);
  return node;
}
