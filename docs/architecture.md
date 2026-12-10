# 完成形（アプリ化）の設計

**2026-12-10 にユーザーが決定: ログインは要らないので、公開は静的サイト（GitHub Pages）に戻す。アプリ版は公開しない。** 以下は、アプリ版の設計の記録。

2026-12-05 に、静的サイトから「ログインのあるアプリ」へ進めると決めた（ユーザー決定）。同日、**アップロード機能は持たないと決めた**（ユーザー決定。ノートブックは持ち主が直に入れ、使う人もいないため。使わない機能は入れない）。この文書は、その完成形と作る順番の正本。構成と流儀は JobNavi にそろえる（Go の API・Next.js・Postgres・Docker Compose・Better Auth）。実装の状態は、各節の「状態」を更新する。

## 目的

- ポートフォリオとして、「ノートブックを安全に取り込み、見せる」アプリそのものを見せる。認証と CRUD は他のアプリでも見せているので、ここだけの強みを前に出す: **公開前の秘密の検査**と**安全な描画**（nh3 による無害化・スクリプトを含む出力の隔離）。
- 誰でもログインなしで、公開されたノートブックを見られる。ノートブックは、持ち主がリポジトリに置いて seed で取り込む（画面・API からのアップロードは無い）。ログインしたユーザーは、自分のノートブックと、公開前の検査の結果を見られる（**書き込みは無い**: 編集・削除・検査の許可は持たない。**公開／非公開の区別も持たない**: 検査を通ったものは、すべて誰にでも見える。ユーザー決定 2026-12-08）。
- 採用側が入れるよう、テストアカウントを用意する（BookStore と同じ扱い。パスワードは README に載せてよい値）。

## 構成

```mermaid
flowchart LR
    B[Browser] --> F["Next.js<br/>frontend (:3400)"]
    F -->|"サーバー側から呼ぶ（JWT）"| A["Go API<br/>backend (:8400)"]
    A --> DB[("Postgres 17")]
    A -->|"取り込み・描画を依頼"| R["Python renderer<br/>renderer (:8401, 内部のみ)"]
    A -->|"原本・描画結果・図"| S[("Storage<br/>folder / Cloudflare R2")]
```

| 場所 | 役割 | 備考 |
|---|---|---|
| `frontend/` | 画面（Next.js + TypeScript）。ログイン（Better Auth）はこのサーバーの中で動く | ブラウザーは API を直接呼ばない |
| `backend/` | API（Go。標準ライブラリ + pgx）。認証の検証・ノートブックの CRUD・権限・保存・マイグレーション・seed | 権限は毎回 SQL で確かめる。他人のものは 404 |
| `renderer/` | 取り込みと描画（Python）。今の `gallery/`（nbformat・nh3・Pygments・Jinja2・`check.py`）を部品にする | API からだけ呼べる。公開しない |
| `db/` | 初期スキーマと番号つきの SQL マイグレーション（適用済みの sha256 で改ざんを検出） | |
| `gallery/`・`notebooks/`・`notebooks.yml` | **現行の静的サイト**。アプリへ切り替えるまで公開を維持し、切り替え後は `renderer/` と seed の元データになる | |

## 利用者の流れ

1. 誰でも: 公開ノートブックの一覧（カード）と、各ページを見る。ダウンロード（検査済みの原本）もできる。
2. ログイン（メールとパスワード。テストアカウントあり）。
3. 取り込み（seed。出力つきの `.ipynb`）→ **検査**（メール・Drive のパス・鍵・Colab の実行者情報。値は表示せず、種類とセルの番号だけ）→ 公開。
4. 管理（見るだけ）: 自分のノートブックの一覧と、検査の結果（種類とセルの番号）。
5. 検査で見つかったものは、公開されない。直して取り込み直すか、誤検出として確かめたものを seed の manifest の `allow` に書く（許可の印は、DB に残る）。

## データ

- `auth_user` `auth_session` `auth_account` `auth_verification` `auth_jwks`: Better Auth の表（JobNavi と同じく接頭辞 `auth_`。アプリのデータは API だけが触る）。
- `notebooks`: `id`・`owner_id`・`slug`（一意）・`title`・`platform`・`method`・`task`（課題の種類。一覧の見出し。空なら「Other」）・`competition_url`・`colab_path`（GitHub のパス。あるときだけ「Colab で開く」を出す）・`status`（`uploaded` / `checked` / `rendered`）・`original_key`・`rendered_key`・時刻。
- `notebook_findings`: `notebook_id`・`kind`・`cell_index`・`allowed`。**値は保存しない。**
- 保存（Storage）: 原本の `.ipynb`、描画した HTML、図の画像。開発は folder、本番は Cloudflare R2。DB にはキーだけを置く。

## 安全（利用者のファイルは、すべて信用しない）

- 取り込み（seed）は、ノートブックの形式を renderer で確かめる。
- 描画の HTML は nh3 で無害化し、スクリプトを含む出力（LIME など）は、`sandbox` 属性つきの iframe（`allow-same-origin` なし）に隔離する。ページには厳しい CSP を付ける。
- 描画済みの HTML は、アプリの画面と別の経路で配る。利用者の文字をアプリの権限で動かさない。
- 認証: Better Auth のセッションは HttpOnly の Cookie。API へは短命の JWT（ES256）を渡し、API が JWKS で検証する。CSRF は、サーバーアクションの same-origin で防ぐ。
- 検査の結果は、公開の前提の条件。未許可の findings が 0 件のものだけ `status` が `rendered` になり、`rendered` のものだけ、持ち主以外にも見える（取り込みの処理が決める）。`checked` のものは持ち主だけが見られる。公開／非公開の列（`visibility`）は、2026-12-08 に外した（マイグレーション 0005）。
- 秘密（`BETTER_AUTH_SECRET`・R2・DB の接続）は環境変数。コード・文書・コミットに書かない。

## テストアカウント

- `demo@example.com`（パスワードは README に載せる。実際の値は seed で作る）。
- アップロードは無いので、入っているのは見本 12 本（seed）だけ。書き込みの経路が無いので、テストアカウントで見本を壊すことはできない。

## 実行する順番（動く最小の道を先に通す）

1. **土台**: `docker-compose.yml`（db・migrate・api・renderer・frontend）と、空の API・画面が立ち上がる状態。
2. **renderer**: `gallery/` から、「`.ipynb` を受け取り、HTML・図・findings を返す」部分を切り出す。今のテスト 14 件は通ったままにする。
3. **API**: マイグレーション・Better Auth の JWT の検証・取り込み（検査→描画→保存。seed が使う）・一覧と詳細の取得。
4. **画面**: ログイン・管理・公開の一覧・ノートブックのページ（今の見た目を引き継ぐ）。
5. **seed**: テストアカウントと、今の 12 本を取り込む。ここで**動く最小の道**が通る。
6. 管理（見るだけ）とダウンロード。
7. 文書（README・スクリーンショット・この文書の更新）と、デプロイ。

## デプロイ前に決める点（契約・作成は、完全なコマンドを示して承認を得る）

- 置き場: BookStore と同じ形（Cloudflare の Worker `notebookgallery` → Cloud Run。DB は Prisma Postgres、ファイルは R2）を既定とする。費用とアカウントの作成が要る。
- Google ログインは付けない（テストアカウントのパスワードで足りる）。
- 現行の静的サイト（`notebookgallery.starlight-tree.workers.dev`）は、切り替えのとき、同じ名前の Worker をアプリへ向け直す。**2026-12-05 に切り替え済み**（手順は `docs/deployment.md`）。URL は `/<slug>`（旧 `/n/<slug>` は転送する。`/login`・`/manage`・`/api` と同じ名前の slug は使えない）。

## 状態

- 2026-12-05: **手順 1（土台）が済んだ。** `docker compose up -d --build`（初回は先に `docker compose run --rm migrate`）で、db・api（:8400）・renderer（内部）・frontend（:3400）が立ち上がり、4 つとも healthy。Go のテスト（DB の適用・改ざんの検出・公開は描画済みだけ、を含む）と frontend の typecheck は通った。
- 次は手順 2（renderer）。現行の静的サイトは、公開済みで動いている。
