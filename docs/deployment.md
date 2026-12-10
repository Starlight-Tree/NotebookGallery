# デプロイ

- `main` へのプッシュで、`.github/workflows/pages.yml` がテスト・ビルドして公開する（https://starlight-tree.github.io/NotebookGallery/）。リポジトリの Pages の Source は「GitHub Actions」。
- 旧 URL（https://notebookgallery.starlight-tree.workers.dev）は、`worker/` の Worker が転送する。直したときは `cd worker && npx wrangler deploy`。**リポジトリの根の `wrangler.jsonc` では deploy しない**（同じ名前なので、転送が上書きされる）。
