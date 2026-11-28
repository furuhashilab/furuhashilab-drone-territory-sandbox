# iPhone 実機で確認する方法

DJI ログの読み取りに `crypto.subtle` を使っているため、iPhone Safari で開くには **HTTPS** が必要。

## 方法 A：Cloudflare クイックトンネル（推奨）

**必要なもの**：Mac に `cloudflared` のみ（アカウント不要、無料）

### インストール（初回だけ）

```bash
brew install cloudflared
```

### 手順

ターミナルを2つ開く。

**ターミナル 1 — 開発サーバー起動**：

```bash
npm run dev
```

**ターミナル 2 — トンネル起動**：

```bash
npm run tunnel
```

ターミナル 2 に次のような行が出る：

```
Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):
https://xxxx-xxxx-xxxx.trycloudflare.com
```

この `https://xxxx-xxxx-xxxx.trycloudflare.com` を iPhone Safari で開く。

### 注意

- URL はトンネルを起動するたびに変わる
- PC と iPhone は同じネットワーク（Wi-Fi）でなくてよい
- トンネルは開発中だけ起動する（終わったら Ctrl-C で止める）
- Cloudflare の一時トンネル（trycloudflare.com）は稼働保証なし

---

---

## 方法 C：Vercel（デモまでの仮公開）

> **位置づけ**：個人アカウントの仮の置き場。誰でも URL を開けるようにするためのデモ用途に使う。
> 正式な公開先は **GitHub Pages**（方法 B）。デモが終わったら切り替える。

GitHub 連携は使わない。手元のフォルダから Vercel CLI で直接公開する。

### 初回セットアップ（1回だけ）

**1. Vercel CLI をインストール**

```bash
npm install -g vercel
```

**2. ログイン**

```bash
vercel login
```

ブラウザが開くので、個人の Vercel アカウントでログインする。

**3. プロジェクトをリンク**

```bash
vercel link
```

対話形式で質問に答える（プロジェクト名は自由、既存のプロジェクトを再利用する場合はそのまま選ぶ）。
完了すると `.vercel/project.json` が作られる。

**4. `.vercel/` を Git に入れないようにする**

`.gitignore` は他の PR が変更中のため触らない。代わりにローカルの除外リストに追加する。

```bash
echo ".vercel/" >> .git/info/exclude
```

### 公開する（デモのたびに）

```bash
npm run deploy
```

内部で `npm run build && vercel --prod` が動く。完了後にターミナルに URL が表示される。
その URL を iPhone Safari で開けばデモができる。

### 注意

- `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` を設定していない状態でビルドするため、LocalStore（デモ表示）で動く
- `VITE_BASE_PATH` は設定不要（Vercel ではドメイン直下で動く）
- Vercel の無料プランでは商用利用に制限あり。デモ期間が終わったら削除する

---

## 方法 B：GitHub Pages（本番公開用）

GitHub Pages に公開すると、部員全員が `https://furuhashilab.github.io/<repo名>/` から開ける。
**リポジトリの設定変更が必要**なので、今は実施していない。

### リポジトリオーナーがやること

1. GitHub 上でリポジトリを開き、**Settings → Pages** を開く
2. Source を **GitHub Actions** に変更する
3. `.github/workflows/` に Pages デプロイのワークフローを追加する（例：`actions/deploy-pages@v4`）

### ワークフロー例（追加するファイル：`.github/workflows/pages.yml`）

```yaml
name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: npm run build
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
      - id: deployment
        uses: actions/deploy-pages@v4
```

> **vite.config.ts の `base` 設定が必要**  
> GitHub Pages のサブパスに合わせて `base: '/<repo名>/'` を設定すること。
