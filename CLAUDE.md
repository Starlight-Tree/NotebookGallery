# NotebookGallery

コンペや学習課題（Kaggle・Nishika・Learn など）のノートブックを、出力つきで見せるポートフォリオ用の静的サイト。現行は管理画面が無く、`notebooks/` に出力つきの `.ipynb` を入れて、リポジトリで直に管理する。
**2026-12-10 にユーザーが決定: ログインは要らないので、公開するのは静的サイトで、置き場は GitHub Pages（https://starlight-tree.github.io/NotebookGallery/ 。`main` へのプッシュで `.github/workflows/pages.yml` が公開する）。旧 URL（workers.dev）は `worker/` が転送する。アプリ版（`frontend/`・`backend/`・`renderer/`・`deploy/`。2026-12-05〜10 に公開していた。設計は [docs/architecture.md](docs/architecture.md)）は公開していない。`gallery/` は、静的サイトと `renderer/` が共有する。**

## 構成
- `notebooks/` — 出力つきの `.ipynb`（Colab の「GitHub にコピーを保存」で入れてよい）。入れるだけで一覧に載る。
  同じ名前の `.jpg`（例 `vegetable-price.jpg`。幅 640px 前後・100KB 以下）を置くと、一覧のカードの画像になる（無ければ、最初の出力の図）。アプリ版は seed が取り込む。`vegetable-price.jpg` は FLUX.1-schnell（Apache-2.0）で生成した写真風の画像（2026-12-06。素材の転載ではない）。`titanic.jpg`・`digit-recognizer.jpg`・`palmer-penguins.jpg` は、持ち主の note の記事（タイタニック号の生存予測・手書き数字の識別・ペンギンデータの二項分類）の見出し画像を切り出したもの。`automated-machine-learning.jpg` は、Gemini の画像生成（gemini-3.1-flash-image。2026-12-06）で作った写真風の画像（サーバーの上に決定木が光る）。`grid-search.jpg`・`cifar10-vgg16-transfer-learning.jpg`・`l1-l2-regularization.jpg`・`gcn.jpg` は、Vertex AI の gemini-3.1-flash-lite-image（2026-12-07）で作った写真風の画像（各ノートブックの題材を写真にしたもの。21:9 で生成して 768×288 に切り出した）。`l1-l2-regularization.jpg` は、ノートブックの「2 次元の重み空間」の図（左が L1 の菱形、右が L2 の円。損失の等高線が縁に接する）を光る絵にしたデザイン調のヒーロー画像（2026-12-08。キーワード: Designed hero image, L1 and L2 regularization, weight space, glowing elliptical loss contour lines touching a diamond-shaped constraint outline and a circle-shaped constraint outline。最初のダイヤモンドとガラス玉の写真は、ノートブックを知らないと意味が通らないので差し替えた）。`gcn.jpg` は、壁に留めた論文のページを、7 色の画びょうのかたまり（色＝Cora の 7 カテゴリ）と糸（引用）でつないだ写真（5 枚目の絵を元に、「汚い」ので糸とピンを減らして整理させた 6 枚目。上下の壁は切った）。朝露のクモの巣・コルクボード・色つきの球・色紙のカードの 4 案は、見送った。`cifar10-vgg16-transfer-learning.jpg` は、机に散らばった写真を低い角度で撮った絵だと、一覧の大きさ（横長の帯）で写真の中身が読めないため、真上から見た写真の整った並び（猫・馬・カエル・船・飛行機・トラック。キーワードだけで 1 枚、約 5 円）に撮り直した（2026-12-08。中央の 1 段が帯に入るように切り出した）。`kmeans.jpg` は、同じ Vertex のモデルに、キーワード（Designed hero image, K-means clustering, ellipse fitting, modern graphic design, elegant, cinematic）に「depth of field, glowing light streaks, 離れた光る点の塊, 塊ごとに 1 つのネオンの楕円の輪郭, 大きさと in-plane rotation が違う」を足して作ったデザイン調のヒーロー画像（2026-12-08。暗い背景に、奥行きとぼかしのある光る点の塊を、大きさ・向きの違う楕円が囲む）。見送った案: 机の上のビー玉と針金の写真（細かく指示した 2 案。楕円・外れ値が出ず内容に合わない）、「data visualization」だけの図解風（平面的）、「tilt angles」と書いて楕円が立体の円盤になった版（「tilt」は 3 次元の傾きと取られる。画面内の向きは「in-plane rotation」と書く）、「flat top-down view」を足して奥行きとぼかしが消えた版、楕円が同じ大きさ・同じ向きで中央に寄った版（編集で 1 つだけ直した版もあったが、ユーザーが前の版を選んだ）。細かく指示するより、キーワードだけのほうが内容に合った。
- `notebooks.yml` — サイト名・`repo`・プラットフォーム・手法・課題の種類（`task`。Classification・Regression・Clustering など。見出しは英語で書く。時系列の予測も数値を当てる課題なので Regression に入れる）・コンペのリンク。無くても載る（名前順で最後）。一覧は、`task` ごとの見出しの下に、カードを 3 枚ずつの横一列で並べる（幅 900px 以上。4 枚以上の段は、左右の矢印・横スワイプで無限に回る。幅が狭いときは折り返す。動かす部分は `gallery/static/list.js` と `frontend/src/components/Rail.tsx`。題は 1 行で、長いときは「…」にして、触れると全文を出す＝`list.js`・`TitleTip.tsx`）。見出しの並びは `tasks:`、書いていない種類はその後ろ、`task` が無いものは最後の「Other」。アプリ版は `backend/seed/manifest.json` の `task` と、`frontend/src/lib/group.ts` の `TASK_ORDER` が同じ役目（3 か所の並びをそろえる）。
- `gallery/` — ビルド。`build.py`（描画）、`check.py`（公開前の確認）、`templates/`、`static/`。
- `dist/` — 生成物。Git に入れない。

## コマンド（開発コンテナの中）
- `python -m gallery check` — 公開してはいけない文字列（メール・Drive のパス・鍵・Colab の実行者情報）が無いか。
- `python -m gallery build` — check のあと `dist/` を作る。
- `python -m http.server 8000 -d dist` — 確認（ホストは http://127.0.0.1:8000）。
- `pytest` / `ruff check .` / `ruff format --check .`
- `python scripts/import_script.py notebooks/x.ipynb < 元.py` — Colab の .py を、出力なしの .ipynb にする。

## 守ること
- コンペ・課題のデータ（CSV など）は入れない・再配布しない。コンペにはリンクだけ。`.gitignore` で除いている。
- ノートブックを足すときは、先に `check` を通す。値は表示されない。見つかったら、ノートブック側を直す。
- 表示は出力だけ。スコアや順位は載せない。説明・タブ・ボタンは増やさない（最小のまま。公開側のページの話。アプリの管理の画面は別）。例外は、一覧の段を送る左右の矢印だけ（2026-12-07 にユーザーが決定）。
- 見た目は DocuNavi の配色（`gallery/static/style.css` の変数）。ファビコンは全アプリ共通の `icon.svg`（`cmp` で一致を保つ）。
- ノートブックのページは、Colab のセルの見た目と構造にそろえる（左に `[n]`、入力と出力を 1 つの枠にまとめる。右上は丸い 2 つのボタン: ダウンロード（`dist/<slug>/` に置いた check 済みの原本）と Colab）。ボタン・タブはこれ以上増やさない。タブ名は `NotebookGallery` で固定。ヘッダーのロゴは `icon.svg`（ファビコンと同じ）。
- コミットに `Co-Authored-By` の行を付けない。push は毎回、別の承認（`main` へのプッシュは、そのまま公開になる）。
