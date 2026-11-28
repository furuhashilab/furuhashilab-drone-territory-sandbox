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
