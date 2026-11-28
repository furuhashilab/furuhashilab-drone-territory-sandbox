// 画面の上に重ねて出すシート（下から出るシート・全画面のシート）の土台。
// app.css の .sheet と同じ考え方（オーバーレイ＋transform、open クラスで出す）だが、
// オンボーディングは常に暗い配色のため、暗い配色トークンを持つ .ob-root の内側に
// 置く必要がある。そのため共通の .sheet には寄せず、.ob- 専用のクラスで用意する。
import { el } from "./dom";

export type OpenSheet = {
  /** シートを閉じてDOMから取り除く。 */
  close(): void;
  /** パネル本体（中身を足すときに使う）。 */
  panel: HTMLElement;
};

/**
 * parent の内側にオーバーレイとパネルを出す。
 * variant="bottom" は下から出るシート、variant="full" は全画面のシート。
 * オーバーレイのタップで閉じる（dismissable=false なら閉じない）。
 */
export function openSheet(
  parent: HTMLElement,
  variant: "bottom" | "full",
  opts: { className?: string; dismissable?: boolean; onClose?: () => void } = {},
): OpenSheet {
  const dismissable = opts.dismissable ?? true;

  const overlay = el("div", { class: "ob-overlay" });
  const panel = el("div", {
    class: `ob-sheet ob-sheet--${variant}${opts.className ? " " + opts.className : ""}`,
    role: "dialog",
    "aria-modal": "true",
  });

  let closed = false;
  function close(): void {
    if (closed) return;
    closed = true;
    overlay.classList.remove("visible");
    panel.classList.remove("open");
    // 退場アニメーションを待ってから取り除く
    window.setTimeout(() => {
      overlay.remove();
      panel.remove();
    }, 300);
    opts.onClose?.();
  }

  if (dismissable) overlay.addEventListener("click", close);

  parent.append(overlay, panel);
  // 次フレームで open を付けると transition が効く
  requestAnimationFrame(() => {
    overlay.classList.add("visible");
    panel.classList.add("open");
  });

  return { close, panel };
}
