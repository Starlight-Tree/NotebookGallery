# デプロイ

- `main` へのプッシュで、`.github/workflows/pages.yml` がテスト・ビルドして公開する（https://starlight-tree.github.io/NotebookGallery/）。リポジトリの Pages の Source は「GitHub Actions」。
- 旧 URL（https://notebookgallery.starlight-tree.workers.dev）は、`worker/` の Worker が転送する。直したときは `cd worker && npx wrangler deploy`。
