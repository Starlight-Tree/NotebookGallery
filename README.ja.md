# NotebookGallery

[English](README.md) | 日本語

コンペ（Kaggle・Nishika）のノートブックを、出力つきで見せる小さな静的サイトです。実行済みの `.ipynb` を `notebooks/` に入れるだけで一覧に載ります。各ページは Colab のノートブックの見た目と構造にそろえ、Colab で開くボタンとノートブックをダウンロードするボタンを付けています。

**[Live demo](https://notebookgallery.starlight-tree.workers.dev)**（Cloudflare Workers の静的アセット）

## しくみ

- `notebooks/` に、実行済み（出力つき）のノートブックを入れます。Colab の「GitHub にコピーを保存」で、そのまま入れられます。
- `notebooks.yml` は任意です。サイト名、「Colab で開く」に使うリポジトリ、ノートブックごとの種別・手法・コンペのリンクを書きます。書いていないノートブックも、書いたものの後ろに載ります。
- `python -m gallery build` で、ページを `dist/` に作ります（Python・Jinja2・nbformat・Pygments）。HTML の出力は nh3 で無害化し、スクリプトを含む出力（LIME など）は、切り離した iframe に表示します。
- セルのタグ `hide-cell`・`hide-input`・`hide-output` で、セル・コード・出力を隠せます。
- 載せるのは出力だけです。スコアや順位は載せません。

## 公開前の確認

`python -m gallery check` が、ビルドのたびに先に動き、公開してはいけない文字列（メールアドレス・Drive のパス・鍵・Colab の実行者情報）が見つかるとビルドを止めます。誤検出は、`notebooks.yml` のノートブックごとに `allow:` で許可できます。

コンペのデータ（CSV など）は入れず、再配布もしません。`.gitignore` で除いており、各ページはコンペのページへのリンクだけを載せます。

## 開発

すべて開発コンテナ（`.devcontainer/`）の中で行います。

```bash
python -m gallery build                 # check のあと dist/ に作る
python -m http.server 8000 -d dist      # 確認: http://127.0.0.1:8000
pytest
ruff check . && ruff format --check .
python scripts/import_script.py notebooks/x.ipynb < 元.py   # Colab の .py を、出力なしのノートブックにする
```

## デプロイ

`wrangler.jsonc` が `dist/` を Cloudflare の静的アセットとして配ります。先にビルドして、`npx wrangler deploy` を実行します。

## ライセンス

[MIT](LICENSE)
