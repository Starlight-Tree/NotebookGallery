# デプロイ

## 今の公開（静的サイト・GitHub Pages。2026-12-10 に切り替え）

- `main` へのプッシュで、`.github/workflows/pages.yml` がテスト・ビルドして公開する（https://starlight-tree.github.io/NotebookGallery/）。リポジトリの Pages の Source は「GitHub Actions」。
- 旧 URL（https://notebookgallery.starlight-tree.workers.dev）は、`worker/` の Worker が転送する。直したときは `cd worker && npx wrangler deploy`。**リポジトリの根の `wrangler.jsonc` では deploy しない**（同じ名前なので、転送が上書きされる）。

## アプリ版（Cloud Run ＋ Prisma Postgres ＋ Cloudflare Worker。今は公開していない）

以下は、アプリ版を公開していたときの手順の記録。手順 6 の Worker は、今は転送用に置き換えてある。BookStore と同じ形です。書き込み系のコマンド（`gcloud`・`wrangler`・Prisma Console）は、1 つずつ内容を確かめてから流します。

```
ブラウザー → Worker `notebookgallery`（転送だけ）→ Cloud Run `notebookgallery`（web :3000 ＋ api :8000）→ Prisma Postgres
                                            Cloud Run Job（migrate・account・seed。公開しない）─┘
```

- GCP プロジェクト: `bookstore-app-2026`（東京。BookStore と同居。請求先の紐づけが上限の 5 に達していて、新しいプロジェクトは作れない）。予算は BookStore と共有（通知のみ）。
- 画面（Next.js・Better Auth）と API（Go）は 1 つの Cloud Run サービスの 2 コンテナ（`deploy/service.yaml`）。同じ localhost を共有し、公開するのは web だけ。
- renderer（Python）は公開側に載せない。取り込みのときだけ、`deploy/seed.Dockerfile` の Job の中で動かす。
- ファイルは DB の BYTEA に入る（`notebook_files`）。R2 は使わない。
- DB は Prisma Postgres の無料プラン（Prisma のワークスペース `Portfolio` に DB を 1 つ足す）。**操作数（20 万/月）と 2 GB は、同じワークスペースの MixSim・BookStore と共有。直接接続は 5 本まで** → web・api とも `DB_POOL_MAX`・`DB_MAX_CONNS` を 2 にし、サービスは最大 1 インスタンス。

## 手順

以降の変数（置き換えて使う）:

```sh
P=bookstore-app-2026
R=asia-northeast1
REPO=$R-docker.pkg.dev/$P/notebookgallery
TAG=$(git rev-parse --short HEAD)
SA=notebookgallery-run@$P.iam.gserviceaccount.com
PUBLIC_URL=https://notebookgallery.starlight-tree.workers.dev
```

1. **資源の作成**: Artifact Registry とサービスアカウント。

   ```sh
   gcloud artifacts repositories create notebookgallery --repository-format=docker --location=$R --project=$P
   gcloud iam service-accounts create notebookgallery-run --display-name="NotebookGallery Cloud Run" --project=$P
   ```

2. **Secret**（値は表示しない）。
   - `notebookgallery-database-url`: Prisma Console で DB を作り、接続文字列（直接接続）をコピーして `pbpaste | gcloud secrets create notebookgallery-database-url --data-file=- --project=$P`。終わったら `printf '' | pbcopy`。
   - `notebookgallery-auth-secret`: `openssl rand -base64 48 | tr -d '\n' | gcloud secrets create notebookgallery-auth-secret --data-file=- --project=$P`。**一度決めたら変えない**（DB の `auth_jwks` の署名鍵の暗号化に使う）。
   - 2 つとも、`$SA` に `roles/secretmanager.secretAccessor` を付ける（`gcloud secrets add-iam-policy-binding <名前> --member=serviceAccount:$SA --role=roles/secretmanager.secretAccessor --project=$P`）。

3. **イメージを作る**（リポジトリの根から。`web`・`api`・`tools`・`seed` の 4 本）。

   ```sh
   gcloud builds submit --config=deploy/cloudbuild.yaml --region=$R --project=$P --substitutions=_TAG=$TAG .
   ```

4. **Job で DB を整える**（Mac から Prisma に届かないため。この順に 1 回ずつ）。

   ```sh
   # migrate（番号つきの SQL を適用）
   gcloud run jobs create notebookgallery-migrate --image=$REPO/api:$TAG --args=migrate \
     --set-secrets=DATABASE_URL=notebookgallery-database-url:latest --set-env-vars=DB_MAX_CONNS=1 \
     --service-account=$SA --max-retries=0 --task-timeout=300 --region=$R --project=$P
   gcloud run jobs execute notebookgallery-migrate --wait --region=$R --project=$P

   # account（テストアカウント。メールとパスワードは README の公開の値）
   gcloud run jobs create notebookgallery-account --image=$REPO/tools:$TAG --command=npm --args=run,seed:account \
     --set-secrets=DATABASE_URL=notebookgallery-database-url:latest,BETTER_AUTH_SECRET=notebookgallery-auth-secret:latest \
     --set-env-vars=BETTER_AUTH_URL=$PUBLIC_URL,DB_POOL_MAX=1 --memory=1Gi \
     --service-account=$SA --max-retries=0 --task-timeout=300 --region=$R --project=$P
   gcloud run jobs execute notebookgallery-account --wait --region=$R --project=$P

   # seed（見本 12 本の取り込み。同じ slug は飛ばす）
   gcloud run jobs create notebookgallery-seed --image=$REPO/seed:$TAG \
     --set-secrets=DATABASE_URL=notebookgallery-database-url:latest --set-env-vars=DB_MAX_CONNS=2 --memory=1Gi \
     --service-account=$SA --max-retries=0 --task-timeout=900 --region=$R --project=$P
   gcloud run jobs execute notebookgallery-seed --wait --region=$R --project=$P
   ```

   ノートブックを入れ替えたときは、DB の行を消してから seed を流し直す（seed は同じ slug を飛ばす）。

5. **サービスを出す**: `deploy/service.yaml` の `__PROJECT_ID__`・`__TAG__`・`__PUBLIC_URL__` を置き換えた写しを作る。

   ```sh
   gcloud run services replace <写し> --region=$R --project=$P
   gcloud run services add-iam-policy-binding notebookgallery --member=allUsers --role=roles/run.invoker --region=$R --project=$P
   ```

   ログインは Cookie（HttpOnly）で、公開の入口は Worker。Cloud Run の URL を直接開いた画面は、ログインの向き先（`BETTER_AUTH_URL`）が違うので、動作確認には使わない。

6. **Worker を向け直す**（`worker/`。ORIGIN に Cloud Run の URL を書く）。`cd worker && npx wrangler deploy`。**現行の静的サイトは、このときアプリに替わる**（切り替え。`/titanic/` などの URL は `/<slug>` になる）。

7. **確認**: 一覧・各ページ・ログイン（テストアカウント）・ダウンロード・LIME の iframe（`/titanic`。旧 `/n/titanic` が転送されることも）。

## 戻し方

- Worker: `npx wrangler rollback`、または静的サイトを `python -m gallery build` で作り直して、リポジトリの根の `wrangler.jsonc` で `npx wrangler deploy`。
- サービス: `gcloud run services update-traffic notebookgallery --to-revisions=<前のリビジョン>=100`。

## 更新するとき

イメージを作り直し（手順 3）、`__TAG__` を新しい値にして手順 5 を流し直す。DB のスキーマを変えたときは、先に migrate の Job のイメージを更新して流す。
