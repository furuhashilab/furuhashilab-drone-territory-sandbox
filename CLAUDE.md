# Drone Territory — Claude Code 向けの作業ガイド

古橋研究室ドローン部の Web ゲーム。ドローンの飛行ログをポイントに変え、2チーム（3人対4人）で地図上の陣地を取り合う。v1.0 の目標は、部員7人が iPhone で実際に遊べること。来年度の部員が開発を引き継ぐので、読みやすさを優先する。

## 最初に読むもの

1. `docs/architecture.md` — 設計。何をどこに作るか、データの持ち方、テストの正解データ
2. `docs/ui-design.md` — 画面。トークン、各画面の仕様、動き、iPhone の注意点
3. `docs/requirements-v1.0.md` — 要件と、チームで未決定の論点（U-01〜U-19）
4. `CONTRIBUTING.md` — ブランチ・PR のルール

## 必ず守ること

- **実際の飛行ログ、機体シリアル、飛行座標、離陸地点の高度を、リポジトリ・PR・Issue・コミットメッセージに入れない。** テストに使うのは合成データだけ（`poc/dji-summary-spike/make-log.mjs`、`samples/gpx/` の合成 GPX）。
- **キーを入れない。** Supabase のキーは `.env.local`。`.env.example` には項目名だけ。全権限のキー（service_role）はどこにも書かない。
- **他の人の作業場所を変更しない。** `poc/maplibre-game/`、`poc/ingress-campus/`、`poc/integrated/`、`poc/index.html`、`worker/`、`samples/`、`docs/game-rules.md`、`.gitignore`。読むのは自由（未 Merge のものは `git show origin/<ブランチ>:<パス>`）。変更が必要だと思ったら、変更せずに理由を報告する。
- **`main` に直接 Push しない。** 作業はブランチで行い、PR にする。Merge は人が行う（作成者以外の Approve が必要）。
- **未決定のことを勝手に決定済みにしない。** チームで決まっていない点は `docs/architecture.md` 16章の設定値にしてある。新しく判断が要る点が出たら、設定値にできるならそうして同じ表に足し、できなければ手を止めて質問する。
- **ルールと解析を二重に書かない。** ポイントや陣取りの規則は `src/game/` だけ、ファイルの解析は `src/flightlog/` だけ。SQL や画面のコードに同じ規則を書かない。
- **画面の色・文字・余白は `src/styles/tokens.css` からだけ使う。** チームの色（青・橙）以外の色を足さない。

## 作業の順番

1つの段階を1つ以上の小さな PR にする（目安：レビューが15分で終わる量）。段階3が終わった時点で、Supabase なしでデモができる。

| 段階 | 内容 | 完了の条件 |
| --- | --- | --- |
| 0 | 土台：Vite＋TypeScript、Vitest、lint、`npm run check`、CI | `npm run check` が通る。CI が PR で動く |
| 1 | `src/flightlog/`：GPX、DJI の概要、FlightRecord JSON、値チェック | `docs/architecture.md` 7章の正解データと一致。spike のテストを全部移してある |
| 2 | `src/game/`、`src/boards/b9f.ts`：計算し直し、事前の判定 | 14章のテスト項目が全部ある |
| 3 | 画面（`LocalStore`）：ホーム、登録シート、マスのシート、戦績、メニュー | 幅 390px で、ファイル選択 → 確認 → 登録 → マス取得が通る。`docs/ui-design.md` 6章を満たす |
| 4 | Supabase：マイグレーション、アクセス制御、`SupabaseStore`、ログイン、反映 | 2つのブラウザで、片方の操作がもう片方に出る。部員以外は書き込めない |
| 5 | 管理（ログの無効化）、ルール表示、DJI ログの手順 | 無効にすると、ポイントと盤面が直る |
| 6 | 引き継ぎ：`docs/handover.md`、README の起動方法（別 PR） | 初めての人が README の手順で起動できる |

## コマンド

段階0で次を用意し、以後はこれを使う。

```bash
npm run dev      # 開発サーバー（Supabase の設定がなければ LocalStore で動く）
npm run check    # 型チェック・lint・単体テスト・ビルド。PR の前に必ず通す
npm run test     # 単体テストだけ
```

spike の確認：`node poc/dji-summary-spike/test.mjs`

## 書き方

- 応答、コメント、ドキュメント、コミットメッセージ、PR は日本語。識別子は英語。
- コメントは「なぜそうしたか」を書く。来年度の部員が読む前提で、専門用語は初出で説明する。
- 関数は小さく、`flightlog/` と `game/` は副作用のない関数にする。
- 依存を増やさない。足すときは PR に理由を書く。
- PR のタイトルは `[担当領域] 変更内容`（領域は `map`、`flight-log`、`ui-game`、`infra`、`docs`）。本文は `.github/pull_request_template.md` に沿って書く。
- 画面を変えた PR には、幅 390px のスクリーンショットを付ける。

## 外部サービス

- Supabase（Auth、Realtime、クライアント）と MapLibre の使い方は、記憶に頼らず現行の公式ドキュメントで確かめる。
- Supabase のプロジェクト作成、GitHub の OAuth アプリ作成、GitHub Pages の有効化、部員の一覧の登録は人が行う（`docs/architecture.md` 15章）。必要になったら、手順を書いて頼む。

## いまの状況（2026-11-28）

- `main` にあるのは README、CONTRIBUTING、B棟9階の PoC だけ。本体は未着手。
- 未 Merge の PR：#14（キャンパス版 PoC）、#15（サンプル）、#17・#18（Go の変換ツール）、#19（ルール叩き台）、#21（統合プロトタイプ、Draft）。
- 12/1（火）にチームの決定会、12/5（土）にデモ。デモまでは1人で進める。
- DJI ログのブラウザ内読み取りは、合成ログのテストは通っているが、**実機のログでは未確認**。値が合わなければ `src/flightlog/dji-summary.ts` を直す。
