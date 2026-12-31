# NotebookGallery

[English](README.md) | 日本語

コンペ（Kaggle・Nishika）や学習課題のノートブックを、出力つきで見せる小さな静的ポートフォリオです。実行済みの `.ipynb` から、Python（Jinja2・nbformat・Pygments）で作ります。各ページは Colab のノートブックの見た目と構造にそろえ、Colab で開くボタンとダウンロードするボタンを付けています。載せるのは出力だけです。スコアも順位もコンペや課題のデータも載せません。

**[Live demo](https://starlight-tree.github.io/NotebookGallery/)**（GitHub Pages）

| 一覧 |
|---|
| <a href="docs/screenshots/01-list.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/01-list-dark.jpg"><img alt="ノートブックの一覧。課題の種類ごとに、カードが 3 枚ずつ横一列に並び、横に動かせる" src="docs/screenshots/01-list.jpg"></picture></a> |

| ノートブックのページ | 出力 |
|---|---|
| <a href="docs/screenshots/03-notebook.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/03-notebook-dark.jpg"><img alt="ノートブックのページ: ダウンロードと Colab のボタン、最初のセル" src="docs/screenshots/03-notebook.jpg"></picture></a> | <a href="docs/screenshots/04-outputs.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/04-outputs-dark.jpg"><img alt="出力がグラフのセルと、その前後のセル" src="docs/screenshots/04-outputs.jpg"></picture></a> |

## 特徴

- **ノートブックがそのままページに:** `notebooks/` の `.ipynb` が、Colab のセルのようなページになります。左に実行番号、入力と出力を 1 つの枠にまとめ、色つきのコード・表・グラフ・文字の出力を出します。
- **一覧:** 課題の種類ごとの段に、画像つきのカードが並びます。画像は、ノートブックと同じ名前の `.jpg` で、無ければ最初の出力の図です。
- **ボタン:** Colab で開く、または元の `.ipynb`（下の確認を通したもの）をダウンロードします。
- **安全な出力:** HTML の出力は nh3 で無害化し、スクリプトを含む出力（LIME など）は、切り離した iframe に表示します。Colab の表は、表の部分だけを取り出して表示します。
- **セルのタグ:** `hide-cell`・`hide-input`・`hide-output` で、セル・コード・出力を隠せます。
- **公開前の確認:** `python -m gallery check` が、ビルドのたびに先に動き、メールアドレス・Drive のパス・鍵・Colab の実行者情報が見つかるとビルドを止めます。誤検出は、`notebooks.yml` のノートブックごとに `allow:` で許可できます。
- **コンペ・課題のデータは入れない:** CSV などは入れず、再配布もしません（`.gitignore` で除外）。コンペのノートブックには、コンペのページへのリンクだけを載せます。

## 開発方針

**AI 駆動開発です。AI への規則と、公開の前に必ず動く確認で進め方を縛っています。**

- **AI への規則:** [CLAUDE.md](CLAUDE.md) に、入れてはいけない物（コンペや課題のデータ・スコア）と、プッシュのたびに承認が要ること（プッシュがそのまま公開になるため）を書いています。
- **公開前の確認:** ビルドのたびに `python -m gallery check` が先に動き、公開してはいけない物が見つかるとビルドを止めます（見つける物は「特徴」）。
- **検証:** 開発コンテナで `pytest` と `ruff`。プッシュのたびに、GitHub Actions がテストとビルドを流します。

## クイックスタート

```bash
python -m gallery build                 # check のあと dist/ に作る
python -m http.server 8000 -d dist      # 確認
```

<http://127.0.0.1:8000> を開きます。

ノートブックを足すには、実行済みの `.ipynb` を Colab からダウンロードして `notebooks/` に入れ、`python -m gallery check` を通してからプッシュします。Colab の「GitHub にコピーを保存」は使いません（確認の前に、この公開リポジトリに入るため）。

## 仕組み

```mermaid
flowchart LR
    N["notebooks/*.ipynb<br/>（出力つき）"] --> K["gallery check<br/>（鍵・メール・<br/>Drive のパス）"]
    K --> B["gallery build<br/>（Jinja2・nbformat・<br/>Pygments・nh3）"]
    Y["notebooks.yml"] --> B
    B --> D["dist/<br/>（静的な HTML・<br/>図・.ipynb）"]
```

ビルドは、いつも確認から始まり、公開してはいけない物が見つかると止まります。そのあと、各ノートブックをページにし、確認を通した `.ipynb` を、ダウンロードボタン用に `dist/` へ写します。

## アーキテクチャ

### ローカル

`python -m gallery build` が `dist/` を作り、`python -m http.server` が配ります。動かすサーバーのコードはありません。

### 本番（GitHub Pages）

```mermaid
flowchart LR
    P["main へプッシュ"] --> A["GitHub Actions<br/>（pytest・gallery build）"]
    A -- "dist/" --> G["GitHub Pages"]
    BR[ブラウザー] --> G
```

`main` へプッシュするたびに、[pages.yml](.github/workflows/pages.yml) がテスト・ビルド・公開をします。

## ドキュメント

文書は日本語です。

### まず読む

| 文書 | 内容 |
|---|---|
| [notebooks.yml](notebooks.yml) | サイト名、「Colab で開く」に使うリポジトリ、ノートブックごとのプラットフォーム・手法・課題の種類・コンペのリンク |

### 設計

| 文書 | 内容 |
|---|---|
| [docs/deployment.md](docs/deployment.md) | 公開の設定（GitHub Pages） |
| [CLAUDE.md](CLAUDE.md) | AI コーディングエージェント向けの規則 |

## このリポジトリについて

ポートフォリオとして公開している個人のプロジェクトで、2026 年 12 月に作りました。ノートブックは、Kaggle と Nishika のコンペと、学習課題に取り組んだ私自身のものです。秘密の情報も、コンペや課題のデータも含みません。パターンによる秘密の検査は、完全な保証ではありません。

## ライセンス

[MIT](LICENSE)
