# Drone Territory v1.0 設計

- 作成日：2026-11-28
- 位置づけ：v1.0 本体を作るための設計。要件は `docs/requirements-v1.0.md`、画面は `docs/ui-design.md`。
- **この設計はチーム未承認の案**。12/5 のデモまでの実装方針として使い、12/1 以降の決定で変わりうる。未決定の点は「設定値」にしてあり、決まったら値を変えるだけで済むようにしている（16章）。

## 1. 方針

1. **iPhone の Safari だけで、飛行ログの登録から陣取りまで完結する。** サーバーは Supabase だけ。ログの解析はブラウザの中で行い、生ログは端末の外に出さない。
2. **記録だけを保存し、盤面とポイントは毎回計算し直す。** 保存するのは「誰がどのログを登録したか」「誰がどのマスを取ったか」の2種類の記録。ルールの実装は TypeScript の1か所だけに置く。
3. **既存の成果は仕様として引き継ぎ、他の人の作業場所は触らない。** 項目名・変換ルール・ルールの値・画面の流れを引き継ぐ。`poc/`・`worker/`・`samples/`・`docs/game-rules.md` は変更しない。

## 2. 既存の成果の引き継ぎ

| 既存の成果 | 場所 | v1.0 での扱い |
| --- | --- | --- |
| 開発ルール | `README.md`、`CONTRIBUTING.md`（main） | そのまま従う |
| B棟9階の盤面（部屋・マス・基地・外形・チーム色） | `poc/maplibre-game/index.html`（main） | 値をそのまま `src/boards/b9f.ts` にデータとして写す。PoC 自体は残す |
| FlightRecord の項目名 | `worker/internal/flightrecord/`（PR #17 / #18） | そのまま採用（`file_sha256`、`max_height_m` など）。型を `src/flightlog/types.ts` に写す |
| GPX の変換ルール | `worker/internal/gpx/gpx.go`（PR #17 / #18） | TypeScript に移植。エラー文言も同じにする |
| 値チェックの閾値と文言 | `flightrecord.go` の `Validate` | そのまま採用（3600 秒、25 m/s、150 m） |
| サンプルと期待値 | `samples/`（PR #15） | テストの正解データとして使う |
| `flightparse`（Go の CLI） | `worker/`（PR #17 / #18） | 残す。PC での確認用と、ブラウザ解析の照合相手。出力の JSON はそのまま登録できる |
| ルールの値・画面の流れ・シミュレーション結果 | `docs/game-rules.md` v0.3（PR #19） | 値をシーズンのルール設定の初期値にする |
| 統合プロトタイプの仮決め（上限をまたぐログ、端数、1日の区切り） | `poc/integrated/README.md`（PR #21） | そのまま採用 |
| 「記録を時刻順に並べ直して計算し直す」方式 | `poc/integrated/experiment.html`（PR #21） | 保存先を Supabase に替えて採用 |
| 背景地図が読めないときに無地へ切り替える処理 | PR #21 | 同じ考え方で実装 |
| キャンパス Ingress 版 | `poc/ingress-campus/`（PR #14） | 来年度候補。盤面をデータとして分けておき、後から足せるようにする |
| DJI ログのブラウザ内読み取り | `poc/dji-summary-spike/`（今回追加） | テストごと TypeScript に移植する |

未 Merge のブランチの中身は `git show origin/<ブランチ>:<パス>` で読める（例：`git show origin/fix/flightparse-syntax-error:worker/internal/gpx/gpx.go`）。

## 3. 触る場所・触らない場所

他の PR と衝突しないよう、新しく作るものは次の場所に限る。

| 新しく作る・変更する | 触らない（他の PR の作業場所） |
| --- | --- |
| `CLAUDE.md`、`package.json`、`index.html`、`vite.config.ts`、`tsconfig.json` などルート直下の新規ファイル | `poc/maplibre-game/`、`poc/ingress-campus/`、`poc/integrated/`、`poc/index.html` |
| `src/`、`public/`、`supabase/`、`tests/` | `worker/` |
| `docs/requirements-v1.0.md`、`docs/architecture.md`、`docs/ui-design.md`、`docs/handover.md` | `samples/` |
| `poc/dji-summary-spike/` | `docs/game-rules.md` |
| `.github/workflows/`（新規ファイル） | `.gitignore`（PR #15・#17 が変更中。`node_modules/`・`dist/`・`.env*` は main ですでに除外済みなので変更不要） |

`README.md` の更新（起動方法など）は、本体とは別の小さな PR にする。

## 4. 技術構成

| 層 | 採用 | 理由 |
| --- | --- | --- |
| 言語・ビルド | TypeScript、Vite | 型チェックとテストが使える。出力は静的ファイルだけ |
| 画面 | フレームワークなし（DOM と CSS） | 画面数が少ない。来年度の部員が追加の学習なしで読める |
| 地図 | MapLibre GL JS（決定済み） | |
| 認証・保存 | Supabase（決定済み）。Auth は GitHub ログイン、DB は Postgres、反映は Realtime | |
| 配信 | GitHub Pages（GitHub Actions でビルドして公開） | 静的ファイルだけで済む |
| テスト | Vitest（単体）、Playwright（スマホ幅での通し確認。入れられる場合） | |

依存はなるべく増やさない。追加してよいのは `maplibre-gl`、`@supabase/supabase-js` と開発用ツール。それ以外を足すときは PR に理由を書く。

## 5. ディレクトリ構成

```
src/
  main.ts               起動。Store を選び、画面を組み立てる
  config.ts             環境変数の読み取り
  flightlog/            ファイル → FlightRecord（画面にも保存先にも依存しない）
    types.ts            FlightRecord の型
    sniff.ts            中身から形式を判定
    gpx.ts              GPX → FlightRecord
    dji-summary.ts      DJI の生ログ → FlightRecord（概要のみ）
    flightrecord-json.ts  flightparse の出力 JSON → FlightRecord
    validate.ts         値チェック（警告）
    index.ts            parseFlightLog(file) の入口
  game/                 ルールの計算（画面にも保存先にも依存しない）
    rules.ts            ルール設定の型と初期値
    engine.ts           replay(記録) → 盤面・ポイント・履歴
    precheck.ts         登録・操作の前の判定（画面の表示用）
  boards/
    types.ts            盤面の型
    b9f.ts              B棟9階
  store/
    types.ts            Store インターフェース
    local.ts            端末内だけで動く実装（デモ・開発用）
    supabase.ts         Supabase を使う実装
  ui/                   画面（docs/ui-design.md）
  styles/               トークンと共通スタイル
supabase/
  migrations/           テーブル・制約・アクセス制御
  seed.example.sql      チームと部員の初期データの書き方（実名・実アカウントは入れない）
tests/
  fixtures/             合成のサンプルだけを置く（実ログは置かない）
```

`flightlog/` と `game/` は純粋な関数だけにする。ここが v1.0 の中身で、テストの大半はここに書く。

## 6. データの流れ

```
[ファイルを選ぶ] → flightlog.parseFlightLog → FlightRecord（端末内）
        │                                        │ 経路（track）と生ログは端末から出さない
        ▼                                        ▼
  game.precheck（重複・上限・ポイントの内訳を表示） → [登録する]
                                                     │
                                                     ▼
                                         Store.registerLog（flight_logs に1行）
[マスをタップ] → game.precheck → [取る] → Store.claim（moves に1行）
                                                     │
        ┌────────────────────────────────────────────┘
        ▼
  Store.loadEvents / subscribe → game.replay(盤面, ルール, 記録) → 盤面・ポイント・履歴 → 画面
```

## 7. 飛行ログの解析

### 7.1 FlightRecord

② の実装（PR #17）と同じ項目名にする。

```ts
type FlightRecord = {
  source: "gpx" | "dji";
  parse_level: "summary" | "full";
  started_at: string;          // UTC、RFC3339
  ended_at: string;            // UTC、RFC3339
  duration_sec: number;
  distance_m: number;
  max_height_m: number | null; // 離陸地点からの相対高度
  aircraft_name: string | null;
  aircraft_id: string | null;  // ブラウザ解析では常に null（7.4）
  file_sha256: string;         // 入力ファイル全体の SHA-256（crypto.subtle）
  track: { t: number; lat: number; lon: number; alt_rel: number }[];
  warnings: string[];
};
```

### 7.2 入口

`parseFlightLog(file: File): Promise<FlightRecord>`。形式は拡張子ではなく中身で判定する（② と同じ）。

| 中身の先頭（BOM と空白を飛ばした最初の文字） | 扱い |
| --- | --- |
| `<`（さらに `<?xml` か `<gpx` で始まること） | GPX |
| `{` | `flightparse` が出力した FlightRecord JSON。必須項目は `source`、`parse_level`、`started_at`、`ended_at`、`duration_sec`、`file_sha256`（PR #21 と同じ） |
| それ以外 | DJI の生ログ |

### 7.3 GPX

`gpx.go` と同じ結果になること。

- 飛行時間＝最後の点の時刻 − 最初の点の時刻
- 距離＝各点間の haversine の合計（R = 6,371,000 m）
- 最高高度＝最初の点の `<ele>` を 0 とした相対高度の最大値
- 点が2個未満、`<time>` のない点、解釈できない `<time>` はエラー（文言は `gpx.go` と同じ）
- `<ele>` のない点があれば `max_height_m` は null、警告を1つ足す

正解データ（`samples/gpx/synthetic_normal.gpx`、PR #15）：`started_at` 2026-06-20T01:00:00Z、`duration_sec` 120、`distance_m` 121.36828687107575、`max_height_m` 30、`track` 13点、`warnings` 空、`file_sha256` は `eeb98ebb` で始まる。`synthetic_no_time.gpx` は「1 番目のトラックポイントに <time> がありません」。

### 7.4 DJI の生ログ（概要のみ）

`poc/dji-summary-spike/dji-summary.mjs` を TypeScript に移植する。テスト（`test.mjs`、`make-log.mjs`）も一緒に移す。

- 概要は DJI の API キーなしで読める。ログ形式 version 13 以降（DJI Fly の現行）は、概要が「補助ブロック」の中にあり、XOR でかき混ぜてある。鍵はブロックの先頭1バイトから計算できる（CRC-64）。
- 読むのは開始時刻、飛行時間、距離、最高高度、機種コード、機体名、アプリの種類と版だけ。**機体シリアル、離陸地点の座標、住所は読み飛ばし、返さない。**
- 距離は version 14 では km で記録されている。1000 倍は倍精度で行う（pydjirecord の出力と一致させるため）。
- `video_time` は使わない（PR #15 の注意）。
- `aircraft_id` は null。② は機体シリアルを秘密の鍵で HMAC にかけているが、ブラウザに鍵を置くと誰でも読めてしまうため作らない。v1.0 は機体の補正をかけないので支障はない。
- 開始時刻が 2015 年より前や未来、飛行時間が負や24時間以上など、もっともらしくない値はエラーにする（別の種類のファイルを誤って読まないため）。

**確認の状況：合成ログでのテストは通っている。実機のログでの確認はまだ。** 並びと XOR の方式は `lvauvillier/dji-log-parser`（MIT）のソースに合わせた。実ログで値が合わない場合に直すのは `dji-summary.ts` だけ。

### 7.5 値チェック

`flightrecord.go` の `Validate` と同じ条件・同じ文言で `warnings` に足す（エラーにはしない）。

## 8. ゲームエンジン

### 8.1 ルール設定

シーズンごとに保存する（`seasons.rules`）。初期値は v0.3 の B棟9階版。

```ts
type Rules = {
  version: string;             // 例 "v0.3-b9f"
  pointsPerMinute: number;     // 1
  dailyCapMinutes: number;     // 30
  startPoints: number;         // 25
  costNeutral: number;         // 5
  costSteal: number;           // 10
  roomBonus: number;           // 15
  roomBonusMode: "once_per_team_room" | "none" | "every_time";
  roomCompletionIgnoresBases: boolean;
  adjacency: 4 | 8;
};
```

人数補正はチームごとに分数で持つ（`teams.multiplier_num` / `multiplier_den`。3人チームは 4 / 3）。小数（1.3333）で持つと `15 × 1.3333 = 19.99…` が切り捨てで 19 になるため。

### 8.2 計算し直し（replay）

`replay(board, season, teams, logs, moves) → GameState`。同じ入力からは必ず同じ結果になること。

1. 初期状態：基地のマスは各チームのもの。各チームのポイントは `startPoints`。
2. ログ登録と陣取り操作を、**サーバーが付けた時刻（`created_at`）の順**に1列に並べる。同時刻なら ID の順。
3. ログ登録の処理
   - 無効にされたログ（`voided_at` あり）は飛ばす。
   - `started_at` がシーズン期間の外なら 0pt（理由を記録）。
   - 分数＝`floor(duration_sec / 60)`。1分未満は 0。
   - 日付＝`started_at` の日本時間の日付。その人のその日の「数えた分数」の合計が `dailyCapMinutes` を超えないよう、**残りの分だけ数える**。
   - ポイント＝`floor(数えた分数 × pointsPerMinute × num / den)`。**ログ1件ごとに切り捨て**。整数で計算する。
   - チームは登録時点の所属（`flight_logs.team_id`）。
4. 陣取り操作の処理。次のどれかに当たれば**無効として飛ばす**（理由を記録）。
   - マスが存在しない、基地である、すでに自チームのもの
   - 自チームのマスに接していない（`adjacency` が 4 なら上下左右、8 なら斜めも）
   - コスト（空きマスは `costNeutral`、相手のマスは `costSteal`）にポイントが足りない
   - `created_at` がシーズン期間の外
5. 有効ならポイントを引き、マスの持ち主・取った人・日時を更新する。
6. 部屋の判定：そのマスの部屋が全部自チームになったら制圧。`roomBonusMode` が `once_per_team_room` なら、そのチームがその部屋で初めて制圧したときだけ `roomBonus` を足す。
7. ポイントの増減は1件ずつ履歴に積む（誰が・いつ・何で・何pt）。これが「ポイント履歴」になる。

返すもの：マスごとの持ち主・取った人・日時、チームごとのポイントとマス数、部屋の制圧状況、ポイント履歴、人ごとの集計（飛行時間・入ったポイント・取ったマス数）、無効になった操作とその理由。

この方式の効果：

- **同時操作に強い。** 2人が同時に最後の 5pt を使っても、後の1件が無効になるだけで、全員の画面が同じ結果になる。
- **ログを無効にすると、盤面も自動で直る。** そのポイントで取ったマスは、計算し直しのときに「ポイント不足で無効」になる。
- **ルールの実装が1か所。** SQL 側に同じルールを書かない。

規模は7人・数週間で、記録は多くても数百件。毎回全部を計算し直しても一瞬で終わる。

### 8.3 廊下の扱い（PoC から引き継いだ挙動）

廊下（`hall`）には両チームの基地（各2マス）が含まれる。基地は奪えないので、「全マスを取ったら制圧」のままだと**廊下は誰も制圧できない**。main の PoC も同じ挙動。`roomCompletionIgnoresBases` を true にすると、基地を除いた全マスで制圧になる。初期値は PoC と同じ false。

### 8.4 登録・操作の前の判定（precheck）

画面で結果を先に見せるための関数。エンジンと同じ規則を使う（規則を二重に書かず、エンジンの関数を呼ぶ）。

- ログ：登録済み（同じ `file_sha256`。誰がいつ登録したかも返す）、同じ人の時間帯の重なり（`[started_at, ended_at)` が1秒でも重なる。端がちょうど同じなら可）、シーズン期間外、今日の残り枠、入るポイントの内訳
- マス：取れるか、コスト、取れない理由

## 9. 保存（Store）

画面とエンジンは `Store` インターフェースだけを見る。実装は2つ。

| 実装 | 使う場面 | 保存先 |
| --- | --- | --- |
| `LocalStore` | Supabase の設定がないとき、または URL に `?demo` があるとき。開発、テスト、デモの予備 | その端末の localStorage。画面に「デモ（この端末だけ）」と常に表示する。架空の部員7人を切り替えて操作できる |
| `SupabaseStore` | 本番 | Supabase |

```ts
interface Store {
  me(): Promise<Me | null>;                 // ログイン中の人（部員でなければ member: false）
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  loadSeason(): Promise<{ season: Season; teams: Team[]; members: Member[] }>;
  loadEvents(seasonId: number): Promise<{ logs: LogEvent[]; moves: MoveEvent[] }>;
  registerLog(record: FlightRecord): Promise<Result>; // track は送らない
  claim(cellKey: string): Promise<Result>;
  subscribe(seasonId: number, onChange: () => void): () => void;
  voidLog(logId: string, reason: string): Promise<Result>; // 管理者役のみ
}
```

`Result` の失敗理由は `duplicate`、`overlap`、`not_member`、`season_closed`、`offline`、`unknown`。画面はこの理由を日本語の文にして出す。

**12/5 のデモは `LocalStore` だけで成立する。** Supabase の接続が間に合わなくても、登録から陣取りまで見せられる。

## 10. Supabase のスキーマ

### 10.1 テーブル

**`teams`**

| 項目 | 型 | 内容 |
| --- | --- | --- |
| `id` | text、主キー | `A` / `B` |
| `name` | text | 表示名 |
| `color` | text | `#378ADD` / `#D85A30`（PoC と同じ） |
| `multiplier_num`、`multiplier_den` | integer | 人数補正。3人チームは 4 / 3、4人チームは 1 / 1 |

**`allowed_members`**（参加できる人の一覧。管理者役が管理）

| 項目 | 型 | 内容 |
| --- | --- | --- |
| `github_login` | text、主キー | GitHub のユーザー名（小文字） |
| `display_name` | text | 画面に出す名前（20文字まで） |
| `team_id` | text | 所属チーム |
| `role` | text | `member` / `admin` |

**`profiles`**（ログインした部員）

| 項目 | 型 | 内容 |
| --- | --- | --- |
| `id` | uuid、主キー | Supabase Auth のユーザー ID |
| `github_login`、`display_name`、`team_id`、`role` | | `allowed_members` から写す |
| `created_at` | timestamptz | |

**`seasons`**

| 項目 | 型 | 内容 |
| --- | --- | --- |
| `id` | integer、主キー | |
| `name` | text | 例「第1シーズン」 |
| `starts_at`、`ends_at` | timestamptz | 期間 |
| `board_id` | text | `b9f` |
| `rules` | jsonb | 8.1 のルール設定 |

盤面のリセットは、新しいシーズンを作ることで行う（記録は消さない）。

**`flight_logs`**（ログ登録記録）

| 項目 | 型 | 内容 |
| --- | --- | --- |
| `id` | uuid、主キー | |
| `season_id` | integer | サーバーが現在のシーズンを入れる |
| `user_id` | uuid | サーバーがログイン中の人を入れる |
| `team_id` | text | サーバーがその人の所属を入れる |
| `file_sha256` | text | 無効でないログの中で一意 |
| `source`、`parse_level` | text | |
| `started_at`、`ended_at` | timestamptz | |
| `duration_sec` | numeric | |
| `distance_m`、`max_height_m` | numeric、null 可 | 表示用 |
| `aircraft_name` | text、null 可 | |
| `warnings` | jsonb | |
| `parser` | text | 解析の種類と版（例 `dji-summary-js@1`、`gpx-js@1`、`flightparse-json`）。解析を直したとき、読み直すべきログが分かる |
| `created_at` | timestamptz | サーバーの時刻 |
| `voided_at`、`voided_by`、`void_reason` | | 管理者役が無効にしたとき |

**保存しないもの：生ログの本体、経路（`track`）、機体シリアル、座標。** ポイントや「数えた分数」も保存しない（計算で求める）。

**`moves`**（陣取り操作履歴）

| 項目 | 型 | 内容 |
| --- | --- | --- |
| `id` | uuid、主キー | |
| `season_id`、`user_id`、`team_id` | | サーバーが入れる |
| `action` | text | v1.0 は `claim` のみ（空きマスか奪取かは計算で決まる）。盤面が増えたら種類を足す |
| `cell_key` | text | B棟9階は `"行,列"` |
| `created_at` | timestamptz | サーバーの時刻 |

### 10.2 データベース側で守ること

- `flight_logs`：`file_sha256` は、無効でないログの中で一意（部分一意インデックス）。無効にしたログは登録し直せる。
- `flight_logs`：同じ `user_id` で、無効でないログの時間帯 `[started_at, ended_at)` が重ならない（排他制約。`btree_gist` 拡張を使う）。
- `flight_logs`・`moves`：挿入時に `user_id`・`team_id`・`season_id`・`created_at` をサーバーが上書きする（端末が送った値は使わない）。部員でない、または開催中のシーズンがない場合は拒否する。
- 画面側のエラー対応：一意制約の違反（Postgres のコード 23505）は「登録済み」、排他制約の違反（23P01）は「時間が重なっています」。

### 10.3 アクセス制御（行単位）

全テーブルで有効にする。

| テーブル | 読める人 | 書ける人 |
| --- | --- | --- |
| `teams`、`seasons`、`profiles` | 部員 | 管理者役（v1.0 は Supabase の管理画面から） |
| `allowed_members` | 管理者役 | 管理者役 |
| `flight_logs`、`moves` | 部員（全員の記録が見える。全員に見えることが不正の抑止になる） | 部員が自分の記録を追加するだけ。変更・削除は不可 |
| `flight_logs` の無効化 | — | 管理者役だけが呼べる関数（`void_flight_log`） |

ログインしていない人は何も読めない。見学者に見せる必要が出たら、読み取り専用の公開を別途決める（未決定）。

### 10.4 この設計で防げること・防げないこと

- 防げる：同じファイルの二重登録、同じ人の時間が重なるログ、他人になりすました記録、部員以外の書き込み、時刻の偽装（順序はサーバーの時刻で決まる）、規則に反するマス取り（計算し直しで無効になる）。
- **防げない：飛行時間そのものの偽り。** 飛行時間は端末で読んだ値なので、画面のコードを書き換えれば好きな値を送れる。GPX の書き換えも同じ。DB 側でポイントを計算しても、元の値が端末から来る以上は防げない。v1.0 では、全員の記録が全員に見えることと、管理者役による無効化で対処する（② の README の方針と同じ）。

## 11. 認証

- Supabase Auth の GitHub ログインを使う。GitHub 側の OAuth アプリは `furuhashilab` の Organization で作る。
- 画面遷移はハッシュ（`#/...`）で行うため、ログインの戻り先と衝突しないよう PKCE 方式を使う。
- ログイン後に `ensure_profile` 関数を呼ぶ。`allowed_members` に載っていれば `profiles` を作る。載っていなければ「参加メンバーではありません」と表示して何もさせない。
- **照合には、利用者が自分で書き換えられる `user_metadata` を使わない。** Supabase が GitHub から受け取った値（`auth.identities` の GitHub の行）で照合する。
- Supabase の Auth・Realtime・クライアントの使い方は、実装時に現行の公式ドキュメントで確認する。

## 12. 他の人の操作の反映

- `flight_logs` と `moves` の追加を Realtime で受け取り、計算し直して画面に反映する。
- 取りこぼしに備え、画面が前面に戻ったときと、30秒ごとに読み直す。
- 自分の操作は先に画面へ反映し、サーバーの結果で確定する。計算し直しで無効になったら、元に戻して理由を出す。

## 13. 配信と環境変数

| 変数 | 内容 |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase のプロジェクトの URL |
| `VITE_SUPABASE_ANON_KEY` | 公開用のキー（ブラウザに配る前提のもの。アクセス制御が有効であることが条件） |
| `VITE_BASE_PATH` | GitHub Pages のパス（例 `/furuhashilab-drone-territory-sandbox/`）。リポジトリを移したら変える |

- `.env.local` に書き、Git に含めない。`.env.example` には項目名だけを書く。
- **全権限のキー（service_role）は、リポジトリにも画面のコードにも置かない。**
- 変数がなければ `LocalStore` で動く。

## 14. テスト

`npm run check`（型チェック、lint、単体テスト、ビルド）が通ることを各 PR の条件にする。

| 対象 | 確かめること |
| --- | --- |
| `flightlog/gpx` | 7.3 の正解データと一致。異常系の文言 |
| `flightlog/dji-summary` | spike のテスト一式（CRC-64 の既知の値、version 10 / 12 / 13 / 14、XOR、壊れたファイル、シリアル・座標・住所を返さないこと） |
| `flightlog/flightrecord-json` | `flightparse` の出力例を読める。必須項目が欠けたらエラー |
| `game/engine` | 1分未満は 0pt／15分で 3人チームは 20pt／1日30分の上限（残り分だけ数える、日本時間の日付またぎ）／隣接 4 と 8／基地は奪えない／ポイント不足は無効／同時刻の2操作は ID 順で片方だけ有効／部屋ボーナスは1回だけ（奪い返しても増えない）／ログを無効にすると後の操作が無効になる／シーズン期間外のログは 0pt |
| 画面 | スマホ幅（390×844）で、ファイル選択 → 確認 → 登録 → マス取得が通る（`LocalStore`） |

テスト用のデータは合成のものだけを使う。実ログをリポジトリに置かない。

## 15. 人がやること（Claude Code にはできないこと）

| やること | いつまでに |
| --- | --- |
| iPhone の実ログで、DJI の読み取り結果が DJI Fly の表示と合うか確かめる | 部員が本番のログを登録し始める前 |
| Supabase のプロジェクトを作る（すでにあるか④に確認） | Supabase 接続の作業の前 |
| GitHub の OAuth アプリを作り、Supabase に登録する | 同上 |
| `allowed_members` に部員7人の GitHub ユーザー名・表示名・チームを入れる | シーズン開始前 |
| GitHub Pages を有効にする（リポジトリの設定） | 公開の前 |
| iPhone の実機で画面を確認する | デモの前 |
| Android で DJI Fly のログを選べるか確かめる | シーズン開始前 |

## 16. 未決定のまま「設定値」にしたもの

チームで決まったら、値を変えるだけで済む。決まるまでは初期値で動かす。

| 論点 | 設定 | 初期値 | 根拠 |
| --- | --- | --- | --- |
| 盤面（U-01） | `seasons.board_id` | `b9f` | #22 の提案（デモは B棟9階） |
| ポイントとコスト（U-04） | `seasons.rules` | v0.3 の値 | `docs/game-rules.md` 4-2 |
| 部屋ボーナス（U-05） | `roomBonusMode` | `once_per_team_room` | #22 の提案 |
| 斜めのマス（U-06） | `adjacency` | 4 | main の PoC と v0.3。PR #21 は 8 |
| 廊下の制圧（8.3） | `roomCompletionIgnoresBases` | false | main の PoC の挙動 |
| 1日の上限（U-07） | `dailyCapMinutes` | 30 | v0.3 |
| チーム分け（U-14） | `allowed_members`、`teams` | 未設定 | — |
| シーズン期間（U-15） | `seasons.starts_at`、`ends_at` | 未設定 | — |

設定値にできず、設計として決めたもの（変えるには作り直しが要る）：iPhone の Safari を主対象にすること、ブラウザ内で解析すること、記録から計算し直す方式、GitHub ログイン、ビルドありの TypeScript。
