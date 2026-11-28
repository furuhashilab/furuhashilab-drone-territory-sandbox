// 登録シート：選ぶ → 確認 → 完了（ui-design.md 4.2）
import type { FlightRecord } from "../flightlog/types";
import { parseFlightLog } from "../flightlog/index";
import type { Store } from "../store/types";
import type { Team, Season, LogEvent } from "../game/engine";
import type { GameState } from "../game/engine";
import { precheckLog } from "../game/precheck";
import { GpxParseError } from "../flightlog/gpx";
import { NotDjiLogError } from "../flightlog/dji-summary";
import { FlightRecordJsonError } from "../flightlog/flightrecord-json";

type RegisterSheetCallbacks = {
  onComplete: (earnedPoints: number) => void;
  onClose: () => void;
};

export class RegisterSheet {
  private el: HTMLElement;
  private records: FlightRecord[] = [];
  private earnedTotal = 0;

  constructor(
    private store: Store,
    private season: Season,
    private teams: Team[],
    private state: GameState,
    private me: { id: string; team_id: string; role: string },
    private isDemo: boolean,
    private callbacks: RegisterSheetCallbacks,
  ) {
    this.el = this.build();
  }

  get element(): HTMLElement {
    return this.el;
  }

  private build(): HTMLElement {
    const el = document.createElement("div");
    el.className = "sheet register-sheet";
    this.renderPick(el);
    return el;
  }

  private renderPick(el: HTMLElement): void {
    // crypto.subtle は HTTPS（または localhost）でしか使えない（ui-design.md 6章・docs/iphone-testing.md）
    const isSecure = window.isSecureContext;
    el.innerHTML = `
      <div class="sheet-header">
        <span class="sheet-title">飛行ログを登録</span>
        <button class="btn-close" aria-label="閉じる">✕</button>
      </div>
      <div class="sheet-body">
        ${!isSecure ? `
        <div class="https-warning">
          <strong>HTTPS で開いてください</strong>
          <p>DJI のログの読み取りには HTTPS が必要です。<br>docs/iphone-testing.md の手順でトンネルを起動してください。</p>
        </div>` : ""}
        <label class="file-pick-area${!isSecure ? " file-pick-area--disabled" : ""}">
          <input type="file" class="file-input" multiple style="display:none"${!isSecure ? " disabled" : ""}>
          <span class="file-pick-label">ファイルを選ぶ</span>
          <span class="file-pick-sub">DJI Fly のログ、GPX が選べます<br>複数まとめて選べます</span>
        </label>
        <details class="dji-hint">
          <summary>▸ DJI のログはどこにある？</summary>
          <div class="dji-hint-body">
            <p>ブラウズ → この iPhone 内 → DJI Fly → FlightRecords</p>
            <p>飛んでいない短い記録も残るので、ファイルの大きいものを選ぶ。</p>
          </div>
        </details>
        ${isSecure && this.isDemo ? `
        <div class="sample-log-row">
          <button class="btn-sample">サンプルのログで試す</button>
        </div>` : ""}
      </div>
    `;
    el.querySelector(".btn-close")!.addEventListener("click", () => this.callbacks.onClose());
    if (isSecure) {
      const input = el.querySelector(".file-input") as HTMLInputElement;
      const pickArea = el.querySelector(".file-pick-area") as HTMLElement;
      pickArea.addEventListener("click", () => input.click());
      input.addEventListener("change", () => {
        if (input.files?.length) this.handleFiles(Array.from(input.files));
      });
      el.querySelector(".btn-sample")?.addEventListener("click", () => {
        this.handleFiles([this.makeSampleFile()]);
      });
    }
  }

  // 合成 GPX を File として返す。押すたびに開始時刻が変わるため sha256 も変わり、二重登録にならない
  private makeSampleFile(): File {
    const start = new Date();
    // synthetic_normal.gpx と同じ構造：13 点、10 秒間隔（120 秒 = 2 分）
    const trkpts = Array.from({ length: 13 }, (_, i) => {
      const t = new Date(start.getTime() + i * 10_000).toISOString();
      const lat = (35.0 + i * 0.0001).toFixed(7);
      const lon = (135.0 + i * 0.0001).toFixed(7);
      const ele = (100.0 + i * 2.5).toFixed(1);
      return `      <trkpt lat="${lat}" lon="${lon}"><ele>${ele}</ele><time>${t}</time></trkpt>`;
    }).join("\n");
    const gpx = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<!-- 合成データ（実際の飛行ログではありません）。デモ用のサンプルです。 -->`,
      `<gpx version="1.1" creator="furuhashilab-drone-territory-sandbox (synthetic)"`,
      `     xmlns="http://www.topografix.com/GPX/1/1">`,
      `  <trk><name>sample</name><trkseg>`,
      trkpts,
      `  </trkseg></trk>`,
      `</gpx>`,
    ].join("\n");
    return new File([gpx], `sample_${start.getTime()}.gpx`, { type: "application/gpx+xml" });
  }

  private async handleFiles(files: File[]): Promise<void> {
    try {
      this.records = await Promise.all(files.map((f) => parseFlightLog(f)));
      this.renderConfirm();
    } catch (err) {
      const msg =
        err instanceof GpxParseError || err instanceof NotDjiLogError || err instanceof FlightRecordJsonError
          ? err.message
          : "ファイルを読み取れませんでした";
      this.showError(msg);
    }
  }

  private showError(msg: string): void {
    const existing = this.el.querySelector(".parse-error");
    if (existing) existing.remove();
    const div = document.createElement("div");
    div.className = "parse-error";
    div.textContent = msg;
    this.el.querySelector(".sheet-body")?.prepend(div);
  }

  private renderConfirm(): void {
    const rules = this.season.rules;
    const myLogs = (this.state as unknown as { _logs?: LogEvent[] })._logs ?? [];
    const precheck = this.records.map((r) =>
      precheckLog(r, this.me.id, this.me.team_id, this.season, this.teams, myLogs, this.state, rules),
    );
    this.earnedTotal = precheck.reduce((s, p) => s + p.earnedPoints, 0);

    const fmtDuration = (sec: number): string => {
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${m}:${String(s).padStart(2, "0")}`;
    };
    const fmtTime = (isoStr: string): string =>
      new Date(isoStr).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });

    const rows = this.records.map((r, i) => {
      const p = precheck[i];
      // 開始〜終了の時刻（ui-design.md 4.2 ②）
      const dateStr = new Date(r.started_at).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric", weekday: "short" });
      const timeRange = `${fmtTime(r.started_at)} – ${fmtTime(r.ended_at)}`;
      const distanceStr = r.distance_m > 0 ? `${Math.round(r.distance_m)} m` : null;
      const heightStr = r.max_height_m !== null ? `${Math.round(r.max_height_m)} m` : null;
      const warnings = r.warnings.map((w) => `<p class="warning-text">${w}</p>`).join("");
      return `
        <div class="confirm-log-row">
          <div class="confirm-log-date">${dateStr}　${timeRange}</div>
          ${r.aircraft_name ? `<div class="confirm-log-aircraft">${r.aircraft_name}</div>` : ""}
          <div class="confirm-log-duration num">${fmtDuration(r.duration_sec)}</div>
          <div class="confirm-log-label">飛行時間</div>
          ${(distanceStr || heightStr) ? `
          <div class="confirm-log-stats">
            ${distanceStr ? `<span>距離 ${distanceStr}</span>` : ""}
            ${heightStr ? `<span>最高高度 ${heightStr}</span>` : ""}
          </div>` : ""}
          ${warnings}
          ${p.dailyCapApplied ? `<p class="cap-note">今日の上限 ${rules.dailyCapMinutes}分まで　残り ${p.remainingCapMinutes}分ぶんを数えます</p>` : ""}
          ${!p.canRegister ? `<p class="register-block">${this.blockReason(p)}</p>` : ""}
          <div class="confirm-breakdown">
            <div class="breakdown-row"><span>飛行 ${p.countedMinutes}分 × ${rules.pointsPerMinute}pt</span><span class="num">${p.countedMinutes * rules.pointsPerMinute}</span></div>
            ${this.multiplierRow(p.earnedPoints, p.countedMinutes, rules.pointsPerMinute)}
            <div class="breakdown-sep"></div>
            <div class="breakdown-row total"><span>チームに入るポイント</span><span class="num team-color">${p.earnedPoints} pt</span></div>
          </div>
        </div>
      `;
    }).join("");

    const allOk = precheck.every((p) => p.canRegister);

    this.el.innerHTML = `
      <div class="sheet-header">
        <button class="btn-close" aria-label="閉じる">✕</button>
      </div>
      <div class="sheet-body confirm-body">
        ${rows}
        ${allOk
          ? `<button class="btn-primary register-btn" style="background:${this.myTeamColor()}">登録する</button>`
          : `<button class="btn-primary register-btn disabled" disabled style="opacity:0.4;background:var(--surface-2);color:var(--text-sub)">登録できません</button>`
        }
        <button class="btn-text repick-btn">選び直す</button>
      </div>
    `;

    this.el.querySelector(".btn-close")!.addEventListener("click", () => this.callbacks.onClose());
    this.el.querySelector(".repick-btn")!.addEventListener("click", () => {
      this.renderPick(this.el);
    });
    if (allOk) {
      this.el.querySelector(".register-btn")!.addEventListener("click", () => this.doRegister());
    }

    // 飛行時間をカウントアップ（最初の1件のみ）
    if (this.records.length === 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.animateDuration(this.records[0].duration_sec);
    }
  }

  private blockReason(p: ReturnType<typeof precheckLog>): string {
    if (p.reason === "duplicate") return `登録済みのログです（${p.duplicateInfo?.user_id ?? ""}）`;
    if (p.reason === "overlap") return `${p.overlapInfo?.started_at ?? ""} のフライトと時間が重なっています`;
    if (p.reason === "invalid_duration") return "飛行時間を読み取れませんでした";
    if (p.reason === "outside_season") return "シーズンの期間外のフライトです";
    return "登録できません";
  }

  private multiplierRow(earnedPoints: number, countedMinutes: number, pointsPerMinute: number): string {
    const base = countedMinutes * pointsPerMinute;
    const diff = earnedPoints - base;
    if (diff === 0) return "";
    const team = this.teams.find((t) => t.id === this.me.team_id);
    if (!team) return "";
    return `<div class="breakdown-row"><span>${team.multiplier_num}人チーム補正 ×${team.multiplier_num}/${team.multiplier_den}</span><span class="num">+${diff}</span></div>`;
  }

  private myTeamColor(): string {
    return this.teams.find((t) => t.id === this.me.team_id)?.color ?? "var(--team-a)";
  }

  private animateDuration(totalSec: number): void {
    const el = this.el.querySelector(".confirm-log-duration");
    if (!el) return;
    const start = performance.now();
    const fmtDuration = (sec: number) => {
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${m}:${String(s).padStart(2, "0")}`;
    };
    const animate = (now: number) => {
      const elapsed = Math.min((now - start) / 600, 1);
      el.textContent = fmtDuration(elapsed * totalSec);
      if (elapsed < 1) requestAnimationFrame(animate);
    };
    requestAnimationFrame(animate);
  }

  private async doRegister(): Promise<void> {
    const btn = this.el.querySelector(".register-btn") as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = "✓";
    btn.style.transition = `all var(--t-base) var(--ease-spring)`;

    let totalEarned = 0;
    for (const record of this.records) {
      const result = await this.store.registerLog(record);
      if (result.ok) {
        totalEarned += precheckLog(
          record, this.me.id, this.me.team_id, this.season, this.teams, [], this.state, this.season.rules,
        ).earnedPoints;
      }
    }
    this.earnedTotal = totalEarned;
    this.renderDone();
  }

  private renderDone(): void {
    const color = this.myTeamColor();
    const teamPoints = (this.state.points[this.me.team_id] ?? 0) + this.earnedTotal;

    this.el.innerHTML = `
      <div class="sheet-body done-body">
        <div class="done-points num" style="color:${color}">
          <span class="done-plus">+${this.earnedTotal}</span>
          <span class="done-unit">pt</span>
        </div>
        <div class="done-team-total">Team ${this.me.team_id}　<span class="num">${teamPoints} pt</span></div>
        <button class="btn-primary go-claim-btn" style="background:${color}">陣地を取りに行く</button>
      </div>
    `;

    // +N をアニメーション
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const plusEl = this.el.querySelector(".done-plus")!;
      plusEl.animate([{ transform: "scale(0.5)", opacity: "0" }, { transform: "scale(1)", opacity: "1" }],
        { duration: 280, easing: "cubic-bezier(0.3, 1.4, 0.5, 1)", fill: "forwards" });
    }

    this.el.querySelector(".go-claim-btn")!.addEventListener("click", () => {
      this.callbacks.onComplete(this.earnedTotal);
    });
  }
}
