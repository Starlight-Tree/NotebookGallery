// 旧公開 URL（notebookgallery.starlight-tree.workers.dev）を、GitHub Pages へ転送するだけの Worker。
// 渡した書類やブックマークのリンクが切れないように残す。

const SITE = "https://starlight-tree.github.io/NotebookGallery/";
// ノートブックの名前ではない先頭の区切り（アプリ版のページなど）。一覧へ送る。
const NOT_NOTEBOOKS = new Set(["api", "assets", "login", "manage", "n"]);

// 「/titanic」「/titanic/」「/n/titanic」「/titanic/download」はそのノートブックへ。それ以外は一覧へ。
function newLocation(pathname) {
  const slug = /^\/(?:n\/)?([a-z0-9-]+)(?:\/|$)/.exec(pathname)?.[1];
  return slug && !NOT_NOTEBOOKS.has(slug) ? `${SITE}${slug}/` : SITE;
}

export default {
  fetch(request) {
    return Response.redirect(newLocation(new URL(request.url).pathname), 308);
  },
};
