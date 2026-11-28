# DJI ログの概要をブラウザだけで読む（spike）

DJI の飛行ログ（`FlightRecord_*.txt`）の概要を、サーバーも DJI の API キーも使わずに、ブラウザの中だけで読めるかを確かめた試作品です。v1.0 本体では `src/flightlog/dji-summary.ts` に移植します（`docs/architecture.md` 7.4）。

## 分かったこと

- 概要（開始時刻・飛行時間・距離・最高高度・機種・機体名）は、DJI の API キーなしで読める。キーが要るのは経路などの本体データだけ。
- ログ形式 version 13 以降（DJI Fly の現行）は、概要が「補助ブロック」の中にあり、XOR でかき混ぜてある。鍵はブロックの先頭1バイトから CRC-64 で計算できる。
- 距離は version 14 では km で記録されている。
- 並びと XOR の方式は [lvauvillier/dji-log-parser](https://github.com/lvauvillier/dji-log-parser)（MIT）のソースに合わせた。ライブラリ自体は使っていない。

## 確認の状況

| 確認 | 結果 |
| --- | --- |
| 合成ログ（version 10 / 12 / 13 / 14）でのテスト | 通過（`node test.mjs`） |
| CRC-64 の既知の値との一致 | 通過 |
| 幅 390px の画面でファイルを選んで表示 | 通過 |
| 外部への通信がないこと、シリアル・座標・住所を表示しないこと | 確認済み |
| **実機の DJI ログ** | **未確認** |

実機での確かめ方：iPhone で `index.html`（または公開した確認ページ）を開き、DJI Fly の FlightRecords からログを選ぶ。出た日時・飛行時間・距離が、DJI Fly の飛行記録の画面と同じかを比べる。`samples/dji/neo_2026-06-20_summary.json` の元ログを選ぶと、pydjirecord の結果と自動で照合する。

## ファイル

| ファイル | 内容 |
| --- | --- |
| `dji-summary.mjs` | 解析（`readDjiSummary`、`toFlightRecord`、`sniff`、値チェック） |
| `make-log.mjs` | テスト用の合成ログを作る。シリアル・座標・住所は明らかなダミー値 |
| `test.mjs` | テスト。`node test.mjs` |
| `page.src.html`、`build.mjs` | 確認ページの元と、解析コードを埋め込む処理。`node build.mjs` で `index.html` を作る |
| `index.html` | 確認ページ（生成物）。選んだファイルは端末の中で読むだけで、どこにも送らない |

## 注意

- 実際の飛行ログをこのフォルダに置かない。コミットもしない（ログには機体シリアルと離陸地点の座標が入っている）。
- 返す値に、機体シリアル・座標・住所は含めていない。移植するときも読み飛ばしたままにする。
