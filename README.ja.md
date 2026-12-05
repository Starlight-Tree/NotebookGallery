# NotebookGallery

[English](README.md) | 日本語

コンペ（Kaggle・Nishika）や学習課題のノートブックを、出力つきで見せる小さな静的ポートフォリオです。実行済みの `.ipynb` から、Python（Jinja2・nbformat・Pygments）で作ります。各ページは Colab のノートブックの見た目と構造にそろえ、Colab で開くボタンとダウンロードするボタンを付けています。載せるのは出力だけです。スコアも順位もコンペや課題のデータも載せません。

**[Live demo](https://notebookgallery.starlight-tree.workers.dev)**（Cloudflare の Worker が Cloud Run へ転送し、データは Prisma Postgres に入っています）

| 一覧（カード） | 一覧（表） |
|---|---|
| <a href="docs/screenshots/01-list.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/01-list-dark.jpg"><img alt="ノートブックの一覧（カード）。各カードにノートブックの最初の図" src="docs/screenshots/01-list.jpg"></picture></a> | <a href="docs/screenshots/02-table.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/02-table-dark.jpg"><img alt="ノートブックの一覧（表）。題材・プラットフォーム・手法" src="docs/screenshots/02-table.jpg"></picture></a> |

| ノートブックのページ | 出力 |
|---|---|
| <a href="docs/screenshots/03-notebook.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/03-notebook-dark.jpg"><img alt="ノートブックのページ: ダウンロードと Colab のボタン、最初のセル" src="docs/screenshots/03-notebook.jpg"></picture></a> | <a href="docs/screenshots/04-outputs.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/04-outputs-dark.jpg"><img alt="出力がグラフのセルと、その前後のセル" src="docs/screenshots/04-outputs.jpg"></picture></a> |

## 特徴

- **ノートブックがそのままページに:** `notebooks/` の `.ipynb` が、Colab のセルのようなページになります。左に実行番号、入力と出力を 1 つの枠にまとめ、色つきのコード・表・グラフ・文字の出力を出します。
- **一覧:** ノートブックの最初の図つきのカードか、題材・プラットフォーム・手法の表。選んだ表示は覚えています。
- **ボタン:** Colab で開く、または元の `.ipynb`（下の確認を通したもの）をダウンロードします。
- **ヘッダーとダークモード:** マウスのある環境では、ヘッダーは上端にポインターが来るまで隠れます。ダークモードは OS の設定に従い、ヘッダーにボタンがあります。
- **安全な出力:** HTML の出力は nh3 で無害化し、スクリプトを含む出力（LIME など）は、切り離した iframe に表示します。
- **セルのタグ:** `hide-cell`・`hide-input`・`hide-output` で、セル・コード・出力を隠せます。
- **公開前の確認:** `python -m gallery check` が、ビルドのたびに先に動き、メールアドレス・Drive のパス・鍵・Colab の実行者情報が見つかるとビルドを止めます。誤検出は、`notebooks.yml` のノートブックごとに `allow:` で許可できます。
- **コンペ・課題のデータは入れない:** CSV などは入れず、再配布もしません（`.gitignore` で除外）。コンペのノートブックには、コンペのページへのリンクだけを載せます。

## クイックスタート

```bash
python -m gallery build                 # check のあと dist/ に作る
python -m http.server 8000 -d dist      # 確認
```

- サイト: <http://127.0.0.1:8000>。
- ノートブックを足すには、実行済みの `.ipynb` を `notebooks/` に入れます（Colab の「GitHub にコピーを保存」で入れられます）。一覧に載ります。`notebooks.yml` は任意です。サイト名、「Colab で開く」に使うリポジトリ、ノートブックごとのプラットフォーム・手法・コンペのリンクを書きます。
- `python scripts/import_script.py notebooks/x.ipynb < 元.py` で、Colab の `.py` を、出力なしのノートブックにします。

テスト: 開発コンテナ（`.devcontainer/`）で、`pytest` と `ruff check . && ruff format --check .` を実行します。

## アーキテクチャ

### ローカル

```mermaid
flowchart LR
    N["notebooks/*.ipynb<br/>（出力つき）"] --> K["gallery check<br/>（鍵・メール・Drive のパス）"]
    K --> B["gallery build<br/>（Jinja2・nbformat・Pygments・nh3）"]
    Y["notebooks.yml"] --> B
    B --> D["dist/<br/>（静的な HTML・図・.ipynb）"]
    D --> P["http.server :8000"]
```

`gallery check` はビルドのたびに先に動きます。ビルドは、確認を通した各ノートブックを、ダウンロードボタン用に `dist/` へも写します。

### 本番（Cloudflare Workers）

```mermaid
flowchart LR
    BR[ブラウザー] --> W["Cloudflare Workers<br/>静的アセット（workers.dev）"]
    D["dist/"] -- "wrangler deploy" --> W
```

[wrangler.jsonc](wrangler.jsonc) が `dist/` を静的アセットとして配るので、動かすサーバーのコードはありません。先にビルドして、`npx wrangler deploy` を実行します。

## アプリ版（開発中）

このリポジトリには、ログインのある版も入っています。Go の API、Python の renderer（静的サイトと `gallery/render.py` を共有）、Better Auth の Next.js の画面、Postgres を、Docker Compose で動かします。まだ公開していません。上の Live demo は、静的サイトのままです。

- 公開のページの見た目は、静的サイトと同じです。ノートブックは持ち主が入れます（`docker compose run --rm seed`）。アップロードはありません。
- ログインすると、自分のノートブックと、公開前の検査の結果（見つかった種類とセルの番号だけ。値は出しません）を見られます。未許可の検査結果が残っているノートブックは、公開されません。
- テストアカウント（デモ用。メールアドレス / パスワード）。`npm run seed:account` で作ります。

  ```text
  demo@example.com
  ```

  ```text
  StarlightDemo2026
  ```

```bash
docker compose run --rm migrate                                  # マイグレーションを適用（データベースも起動）
docker compose up -d --wait                                      # データベース・renderer・API・画面（http://localhost:3400）
docker exec notebookgallery-frontend npm run seed:account        # テストアカウントを作る
docker compose run --rm seed                                     # notebooks/ の 5 本を入れる
```

設計と作る順番: [docs/architecture.md](docs/architecture.md)。

## ドキュメント

文書は日本語です。

| 文書 | 内容 |
|---|---|
| [notebooks.yml](notebooks.yml) | サイト名、Colab のリンクに使うリポジトリ、ノートブックごとのプラットフォーム・手法・リンク |
| [CLAUDE.md](CLAUDE.md) | 開発の決まり（AI エージェント向け） |

## このリポジトリについて

ポートフォリオとして公開している個人のプロジェクトで、2026 年 12 月に作りました。ノートブックは、Kaggle と Nishika のコンペと、学習課題に取り組んだ私自身のものです。秘密の情報も、コンペや課題のデータも含みません。パターンによる秘密の検査は、完全な保証ではありません。

## ライセンス

[MIT](LICENSE)
