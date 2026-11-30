// register 画面（登録）。
//
// 1つの画面の中で「選ぶ → 確認 → 完了」を切り替える（別画面にしない）。
// 「今回の1本がどれだけ効いたか」をその場で見せる画面。記録を見返すのは戦績の役目。
//
// 数字はすべて engine（precheckLog / replay）の計算結果を使う。画面側で点数を計算し直さない。
import type { RouterContext } from "../router";
import { LocalStore } from "../../store/local";
import type { Me } from "../../store/types";
import type { FlightRecord } from "../../flightlog/types";
import { parseFlightLog } from "../../flightlog/index";
import type { LogEvent, Season, Team, GameState, MemberJoin } from "../../game/engine";
import { replay, maxNeutralClaims } from "../../game/engine";
import { precheckLog } from "../../game/precheck";
import type { LogPrecheck } from "../../game/precheck";
import { b9f } from "../../boards/b9f";
import { FLIGHT_MILESTONE_HOURS } from "../../config/settings";
import { fmtClock, fmtHM, fmtDateJa, fmtTimeJa } from "../format";
import { sumSec, thisWeek, thisWeekSec } from "../stats-data";
import type { TimedFlight } from "../stats-data";

// 飛行ログとして読めなかったファイル（名前とサイズだけ扱う。中身は読まない・出さない）。
export type UnreadableFile = { name: string; size: number };

/**
 * 複数選択したファイルの解析結果を「読めたログ」と「読めなかったファイル」に仕分ける。
 * 1本の失敗で全体を止めないための要（Promise.allSettled の結果を渡す）。
 * 画面から切り出してテストしやすくしてある。
 */
export function splitParseResults(
  files: { name: string; size: number }[],
  settled: PromiseSettledResult<FlightRecord>[],
): { records: FlightRecord[]; unreadable: UnreadableFile[] } {
  const records: FlightRecord[] = [];
  const unreadable: UnreadableFile[] = [];
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") records.push(r.value);
    else unreadable.push({ name: files[i].name, size: files[i].size });
  });
  return { records, unreadable };
}

// 確認・完了で共通して使う計算済みの値（登録の前後で数字が動かないよう一度だけ作る）。
type RichView = {
  headerText: string;
  flightSec: number;        // 今回の飛行時間（合計）
  countedMin: number;       // ポイントに数えた分
  earned: number;           // チームに入るポイント
  capped: boolean;          // 日の上限にかかったか
  multNum: number;
  multDen: number;
  weekBeforeSec: number;
  weekAfterSec: number;
  totalBeforeSec: number;
  totalAfterSec: number;
  prevMilestoneMin: number;
  nextMilestoneMin: number | null;
  badge: string | null;     // 「自己ベスト」「今週いちばん長いフライト」など
  teamId: string;
  teamColor: string;
  teamPointsBefore: number;
  teamPointsAfter: number;
  claimableCells: number;   // 「N マス取りに行く」
  invalids: { text: string }[];
  skipped: UnreadableFile[];  // 飛行ログではないため候補から外したファイル
  registerable: FlightRecord[];
};

// 「あなたの記録」の進み具合（今週・通算・ひとこと）を計算する純粋関数。
// 画面から切り出してテストしやすくしてある。
export type FlightProgress = {
  weekBeforeSec: number;  // 登録前の今週の飛行秒数
  weekAfterSec: number;   // 登録後の今週の飛行秒数
  totalBeforeSec: number; // 登録前の通算の飛行秒数
  totalAfterSec: number;  // 登録後の通算の飛行秒数
  badge: string | null;   // ひとこと（「自己ベスト」「今週いちばん長いフライト」or なし）
};

/**
 * 今週・通算の飛行時間と「ひとこと」を計算する。
 * 「今週」の決め方は stats-data の thisWeek と同じ（日本時間・started_at >= 週の始まり）。
 * ここが修正の肝：今週でない日付のログは「今週」を増やさない（通算だけ増える）。
 * - 自己ベスト ＝ 全期間でいちばん長い（日付は問わない）
 * - 今週いちばん ＝ 今週のログの中でいちばん長い（今週でない新ログは対象外）
 * now はテストのために差し込めるようにしてある（既定は現在時刻）。
 */
export function computeFlightProgress(
  myLogs: TimedFlight[],      // すでに登録済みの自分のログ（無効を除く）
  newFlights: TimedFlight[],  // これから登録する記録
  now: Date = new Date(),
): FlightProgress {
  const totalBeforeSec = sumSec(myLogs);
  const weekBeforeSec = thisWeekSec(myLogs, now);
  const totalAfterSec = totalBeforeSec + sumSec(newFlights);
  const weekAfterSec = weekBeforeSec + thisWeekSec(newFlights, now);

  const longest = (flights: TimedFlight[]) =>
    flights.reduce((m, f) => Math.max(m, Math.max(0, f.duration_sec)), 0);
  const longestNewSec = longest(newFlights);
  const longestNewThisWeekSec = longest(thisWeek(newFlights, now));
  const maxAllSec = longest(myLogs);
  const maxWeekSec = longest(thisWeek(myLogs, now));

  let badge: string | null = null;
  if (longestNewSec > 0 && longestNewSec >= maxAllSec) badge = "自己ベスト";
  else if (longestNewThisWeekSec > 0 && longestNewThisWeekSec >= maxWeekSec) badge = "今週いちばん長いフライト";

  return { weekBeforeSec, weekAfterSec, totalBeforeSec, totalAfterSec, badge };
}

class RegisterScreen {
  readonly element: HTMLElement;
  private store = new LocalStore();
  private me: Me | null = null;
  private season!: Season;
  private teams: Team[] = [];
  private memberJoins: MemberJoin[] = [];
  private myLogs: LogEvent[] = [];
  private state!: GameState;
  private rich: RichView | null = null;

  constructor(private ctx: RouterContext) {
    this.element = document.createElement("div");
    this.element.className = "register-screen";
  }

  async init(): Promise<void> {
    this.me = await this.store.me();
    const { season, teams, members } = await this.store.loadSeason();
    this.season = season;
    this.teams = teams;
    this.memberJoins = members.map((m) => ({ id: m.id, team_id: m.team_id, joined_at: m.joined_at }));
    await this.reload();
    this.renderPick();
    // 下から出る動き
    requestAnimationFrame(() => this.element.classList.add("open"));
  }

  // 保存されているログ・盤面を読み直す（登録後に「続けて登録する」でも最新を見るため）。
  private async reload(): Promise<void> {
    const { logs, moves } = await this.store.loadEvents(this.season.id);
    this.state = replay(b9f, this.season, this.teams, logs, moves, this.memberJoins);
    this.myLogs = this.me ? logs.filter((l) => !l.voided_at && l.user_id === this.me!.id) : [];
  }

  private myTeamColor(): string {
    return this.teams.find((t) => t.id === this.me?.team_id)?.color ?? "var(--team-a)";
  }

  // ---- 選ぶ ----
  private renderPick(): void {
    this.rich = null;
    const isSecure = window.isSecureContext;
    const isDemo = this.store instanceof LocalStore;
    this.element.innerHTML = `
      <div class="reg-backdrop"></div>
      <div class="reg-sheet">
        <div class="reg-head">
          <span class="reg-title">飛行ログを登録</span>
          <button class="btn-close reg-close" aria-label="閉じる">✕</button>
        </div>
        <div class="reg-body">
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
              <p>ブラウズ → この iPhone 内 → DJI Fly のフォルダ（「Record」で検索すると早い）。</p>
              <p>名前が <b>].txt</b> で終わるものを選ぶ。末尾に数字が付いたもの（…txt_1601005 など）は管理用ファイルなので選ばない。</p>
              <p>飛んでいない短い記録も残るので、ファイルの大きいものを選ぶ。</p>
            </div>
          </details>
          ${isSecure && isDemo ? `
          <div class="sample-log-row"><button class="btn-sample">サンプルのログで試す</button></div>` : ""}
        </div>
      </div>
    `;
    this.element.querySelector(".reg-close")!.addEventListener("click", () => this.close());
    if (isSecure) {
      const input = this.element.querySelector(".file-input") as HTMLInputElement;
      // ラベル（.file-pick-area）が input を内包しているので、タップはラベルのネイティブ動作だけで
      // ファイル選択が開く。ここで input.click() を重ねて呼ぶと、input が click を2回受け取り、
      // iOS Safari では2回目が選択を開き直して、選択確定後の change を握りつぶす。
      // その結果「ファイルは選べるのに登録に進めない（何も起きない）」状態になるため、手動の
      // click は呼ばず、ラベルのネイティブ動作だけに任せる。
      input.addEventListener("change", () => {
        if (input.files?.length) void this.handleFiles(Array.from(input.files));
      });
      this.element.querySelector(".btn-sample")?.addEventListener("click", () => {
        void this.handleFiles([this.makeSampleFile()]);
      });
    }
  }

  // 合成 GPX を File として返す。押すたびに開始時刻が変わるため sha256 も変わり二重登録にならない。
  private makeSampleFile(): File {
    const start = new Date();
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
    // 1本ずつ独立して読む。Promise.all だと1本の失敗で全体が止まり、読めたログまで捨ててしまうため
    // allSettled を使い、読めたものは候補に、読めなかったものは一覧に回す（1本の失敗で全滅させない）。
    const settled = await Promise.allSettled(files.map((f) => parseFlightLog(f)));
    const { records, unreadable } = splitParseResults(files, settled);

    // 1本も読めなかったら、選ぶ画面にとどまって理由を出す（黙って何も起きない状態をなくす）。
    if (records.length === 0) {
      this.showPickError(unreadable);
      return;
    }

    this.rich = this.computeRich(records, unreadable);
    this.renderRich(false);
  }

  // 飛行ログとして読めなかったファイルを、選ぶ画面の上に出す。中身は出さず、名前とサイズだけ。
  private showPickError(unreadable: UnreadableFile[]): void {
    this.element.querySelector(".parse-error")?.remove();
    const div = document.createElement("div");
    div.className = "parse-error";
    div.innerHTML = `
      <p class="parse-error-title">このファイルは飛行ログではありません</p>
      <p>名前が <b>].txt</b> で終わるファイルを選んでください（例：FlightRecord_2026-06-21_[09-13-35].txt）。<br>
      末尾に数字が付いたもの（…txt_1601005 など）は管理用ファイルなので選ばないでください。</p>
      <ul class="parse-error-list">${unreadable.map((f) => `<li>${escapeHtml(f.name)}（${fmtBytes(f.size)}）</li>`).join("")}</ul>
    `;
    this.element.querySelector(".reg-body")?.prepend(div);
  }

  // ---- 計算（engine の結果だけを使う） ----
  private computeRich(records: FlightRecord[], skipped: UnreadableFile[] = []): RichView {
    const me = this.me!;
    const rules = this.season.rules;
    const prechecks = records.map((r) =>
      precheckLog(r, me.id, me.team_id, this.season, this.teams, this.myLogs, this.state, rules, this.memberJoins),
    );

    const registerable: FlightRecord[] = [];
    const validChecks: LogPrecheck[] = [];
    const invalids: { text: string }[] = [];
    records.forEach((r, i) => {
      const p = prechecks[i];
      if (p.canRegister) {
        registerable.push(r);
        validChecks.push(p);
      } else {
        invalids.push({ text: this.blockReason(r, p) });
      }
    });

    const flightSec = registerable.reduce((s, r) => s + r.duration_sec, 0);
    const countedMin = validChecks.reduce((s, p) => s + p.countedMinutes, 0);
    const earned = validChecks.reduce((s, p) => s + p.earnedPoints, 0);
    const capped = validChecks.some((p) => p.dailyCapApplied);
    const mult = validChecks[0] ?? { multiplierNum: 1, multiplierDen: 1 };

    // 今週・通算の飛行時間と「ひとこと」（飛んだ秒数。上限で削らない＝「飛んだ時間」）。
    // 今週の判定は stats と同じ共通関数に任せる（今週でないログは今週を増やさない）。
    const { weekBeforeSec, weekAfterSec, totalBeforeSec, totalAfterSec, badge } =
      computeFlightProgress(this.myLogs, registerable);

    // 通算の「次の節目」（分）。今の通算を超える最初の節目を探す。
    const milestonesMin = FLIGHT_MILESTONE_HOURS.map((h) => h * 60);
    const totalAfterMin = Math.floor(totalAfterSec / 60);
    const nextMilestoneMin = milestonesMin.find((m) => m > totalAfterMin) ?? null;
    const prevMilestoneMin = [...milestonesMin].reverse().find((m) => m <= totalAfterMin) ?? 0;

    const first = records[0];
    const headerText = first
      ? `${fmtDateJa(first.started_at)} ${fmtTimeJa(first.started_at)} – ${fmtTimeJa(first.ended_at)}${first.aircraft_name ? `　${first.aircraft_name}` : ""}${records.length > 1 ? `　他${records.length - 1}件` : ""}`
      : "";

    const teamPointsBefore = this.state.points[me.team_id] ?? 0;
    const teamPointsAfter = teamPointsBefore + earned;

    return {
      headerText,
      flightSec,
      countedMin,
      earned,
      capped,
      multNum: mult.multiplierNum,
      multDen: mult.multiplierDen,
      weekBeforeSec,
      weekAfterSec,
      totalBeforeSec,
      totalAfterSec,
      prevMilestoneMin,
      nextMilestoneMin,
      badge,
      teamId: me.team_id,
      teamColor: this.myTeamColor(),
      teamPointsBefore,
      teamPointsAfter,
      claimableCells: maxNeutralClaims(teamPointsAfter, rules),
      invalids,
      skipped,
      registerable,
    };
  }

  private blockReason(r: FlightRecord, p: LogPrecheck): string {
    const when = fmtTimeJa(r.started_at);
    if (p.reason === "duplicate") return `${when} のログは登録済みです`;
    if (p.reason === "overlap") return `${when} のフライトが他と時間が重なっています`;
    if (p.reason === "invalid_duration") return `${when} の飛行時間を読み取れませんでした`;
    if (p.reason === "outside_season") return `${when} のフライトはシーズン期間外です`;
    // チームに参加する前の飛行はポイントにならない（参加日の0時JSTより前）。
    if (p.reason === "before_join") return `${when} のフライトはチームに参加する前なので、ポイントになりません`;
    return `${when} のログは登録できません`;
  }

  // ---- 確認 / 完了（同じ見た目で、下のボタンと棒の見せ方だけ変える） ----
  private renderRich(done: boolean): void {
    const v = this.rich!;
    const rules = this.season.rules;
    const color = v.teamColor;

    // 棒：通算（節目の区間で割る）、今週（登録後の値を 100% にする）
    const totalRange = (v.nextMilestoneMin ?? (Math.ceil(v.totalAfterSec / 60) || 1)) - v.prevMilestoneMin;
    const totalBeforePct = this.pct((v.totalBeforeSec / 60 - v.prevMilestoneMin), totalRange);
    const totalAfterPct = this.pct((v.totalAfterSec / 60 - v.prevMilestoneMin), totalRange);
    const weekAfterMin = Math.max(1, v.weekAfterSec / 60);
    const weekBeforePct = this.pct(v.weekBeforeSec / 60, weekAfterMin);
    const weekAfterPct = this.pct(v.weekAfterSec / 60, weekAfterMin);

    // 倍率・上限の一言（engine が返した倍率をそのまま出す）
    const multText = v.multNum === v.multDen
      ? `${v.countedMin}分 × ${rules.pointsPerMinute}pt`
      : `${v.countedMin}分 × ${v.multNum}/${v.multDen}`;
    const capText = v.capped ? `　（${rules.dailyCapMinutes}分まで）` : "";

    const nextText = v.nextMilestoneMin !== null
      ? `次の節目 <b>${fmtHM(v.nextMilestoneMin)}</b> まで あと${v.nextMilestoneMin - Math.floor(v.totalAfterSec / 60)}分`
      : "すべての節目を達成";

    const invalidsHtml = v.invalids.length
      ? `<div class="reg-invalids">${v.invalids.map((x) => `<p>${x.text}</p>`).join("")}</div>`
      : "";

    // 飛行ログとして読めずにとばしたファイル（複数選択のとき、読めたログだけ候補にする）。
    const skippedHtml = v.skipped.length
      ? `<div class="reg-invalids reg-skipped">
          <p>${v.skipped.length}件は飛行ログではないため、とばしました。</p>
          <ul>${v.skipped.map((f) => `<li>${escapeHtml(f.name)}（${fmtBytes(f.size)}）</li>`).join("")}</ul>
        </div>`
      : "";

    const canRegister = v.registerable.length > 0;

    this.element.innerHTML = `
      <div class="reg-backdrop"></div>
      <div class="reg-sheet reg-sheet--rich">
        <div class="reg-head">
          <p class="reg-header-text">${v.headerText}</p>
          <button class="btn-close reg-close" aria-label="閉じる">✕</button>
        </div>
        <div class="reg-body reg-rich-body">

          <section class="reg-card reg-you" aria-label="あなたの記録">
            <div class="reg-card-title">
              ${ICON_PERSON} あなたの記録
            </div>
            <div class="reg-duration-row">
              <span class="reg-duration num">${fmtClock(v.flightSec)}</span>
              <span class="reg-duration-label">今回の飛行時間</span>
            </div>

            <div class="reg-progress">
              <div class="reg-progress-head"><span>今週</span>
                <span><span class="num">${fmtHM(v.weekBeforeSec / 60)}</span> → <b class="num">${fmtHM(v.weekAfterSec / 60)}</b></span>
              </div>
              <div class="reg-bar">
                <div class="reg-bar-new ${done ? "grown" : "hatched"}" style="width:${weekAfterPct}%;${barStyle(color, done)}"></div>
                <div class="reg-bar-before" style="width:${weekBeforePct}%;background:${color}"></div>
              </div>
            </div>

            <div class="reg-progress">
              <div class="reg-progress-head"><span>通算</span>
                <span><span class="num">${fmtHM(v.totalBeforeSec / 60)}</span> → <b class="num">${fmtHM(v.totalAfterSec / 60)}</b></span>
              </div>
              <div class="reg-bar">
                <div class="reg-bar-new ${done ? "grown" : "hatched"}" style="width:${totalAfterPct}%;${barStyle(color, done)}"></div>
                <div class="reg-bar-before" style="width:${totalBeforePct}%;background:${color}"></div>
              </div>
              <div class="reg-milestone"><span>${fmtHM(v.prevMilestoneMin)}</span><span>${nextText}</span></div>
            </div>

            ${v.badge ? `<div class="reg-badge" style="color:${color}">${ICON_STAR} ${v.badge}</div>` : ""}
          </section>

          <div class="reg-arrow" aria-hidden="true">${ICON_DOWN} 飛んだ時間が、チームのポイントになる</div>

          <section class="reg-card reg-team" aria-label="チームへ" style="background:${tint(color)}">
            <div class="reg-team-left">
              <span class="reg-team-name" style="color:${color}"><span class="reg-dot" style="background:${color}"></span> Team ${v.teamId} へ</span>
              <span class="reg-earned num" style="color:${color}">+${v.earned} <span class="reg-earned-unit">pt</span></span>
              <span class="reg-earned-sub">${multText}${capText}</span>
            </div>
            <div class="reg-team-right">
              <span>チームのポイント</span>
              <span class="num"><span>${v.teamPointsBefore}</span> → <b>${v.teamPointsAfter}</b> pt</span>
              <span>マス <b>${v.claimableCells}</b>つ分</span>
            </div>
          </section>

          ${invalidsHtml}
          ${skippedHtml}

          <div class="reg-actions">
            ${done ? `
              <span class="reg-done-label" style="color:${color}">${ICON_CHECK} 登録しました</span>
              <button class="btn-primary reg-go-home" style="background:${color}">${v.claimableCells > 0 ? `${v.claimableCells}マス取りに行く` : "盤面を見る"}</button>
              <button class="btn-text reg-again">続けて登録する</button>
            ` : `
              <button class="btn-primary reg-register-btn${canRegister ? "" : " disabled"}" ${canRegister ? `style="background:${color}"` : "disabled style=\"opacity:.4;background:var(--surface-2);color:var(--text-sub)\""}>${canRegister ? "登録する" : "登録できません"}</button>
              <button class="btn-text reg-repick">選び直す</button>
            `}
          </div>
        </div>
      </div>
    `;

    this.element.querySelector(".reg-close")!.addEventListener("click", () => this.close());
    if (done) {
      this.element.querySelector(".reg-go-home")!.addEventListener("click", () => this.close());
      this.element.querySelector(".reg-again")!.addEventListener("click", () => void this.continueRegister());
    } else {
      this.element.querySelector(".reg-repick")!.addEventListener("click", () => this.renderPick());
      if (canRegister) {
        this.element.querySelector(".reg-register-btn")!.addEventListener("click", () => void this.doRegister());
      }
    }
  }

  private pct(value: number, range: number): number {
    if (range <= 0) return 0;
    return Math.max(0, Math.min(100, (value / range) * 100));
  }

  private async doRegister(): Promise<void> {
    const btn = this.element.querySelector(".reg-register-btn") as HTMLButtonElement | null;
    if (btn) btn.disabled = true;
    for (const record of this.rich!.registerable) {
      await this.store.registerLog(record);
    }
    // 保存後の最新を読み直したうえで、完了表示は「登録前に計算した値」で見せる
    await this.reload();
    this.renderRich(true);
  }

  private async continueRegister(): Promise<void> {
    await this.reload();
    this.renderPick();
  }

  private close(): void {
    this.ctx.navigate("home");
  }
}

// --- アイコン（単色 SVG） ---
const ICON_PERSON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>`;
const ICON_STAR = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/></svg>`;
const ICON_DOWN = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>`;
const ICON_CHECK = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

// 棒の新しい部分の見た目：登録前は斜線（見込み）、登録後は塗りつぶし。
function barStyle(color: string, done: boolean): string {
  return done
    ? `background:${color}`
    : `background:repeating-linear-gradient(135deg, ${color} 0 5px, ${color}80 5px 10px)`;
}

// チーム色のうすい背景（16進6桁に 1F のアルファを足す）。
function tint(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? `${color}1F` : "var(--surface-2)";
}

// ファイルサイズを読みやすく（275 B / 1.1 MB など）。
function fmtBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

// ファイル名を画面に出すときの最低限のエスケープ（名前は利用者のファイル由来なので）。
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

let screen: RegisterScreen | null = null;

export function mount(root: HTMLElement, ctx: RouterContext): void {
  screen = new RegisterScreen(ctx);
  root.appendChild(screen.element);
  void screen.init();
}

export function unmount(): void {
  screen?.element.remove();
  screen = null;
}
