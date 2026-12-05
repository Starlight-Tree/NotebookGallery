// NotebookGallery の公開の入口。Cloud Run（画面と API の 2 コンテナ）へ転送するだけの Worker。
// 画面（Next.js）は、X-Forwarded-Host を見て、サーバーアクションの Origin の照合などを公開側のホスト名で行う。
// ログイン（Better Auth）の URL は、BETTER_AUTH_URL（公開側の URL）で固定してある。
// Location が Cloud Run のホスト名の絶対 URL のときは、公開側のホスト名・https へ書き換える。

const ORIGIN = "https://notebookgallery-1047012627039.asia-northeast1.run.app";
const ORIGIN_HOST = new URL(ORIGIN).host;

// Location が Cloud Run のホスト名の絶対 URL なら、公開側のホスト名（https）に直す。
// 相対 URL・別のホストへの URL は、そのまま返す。
function publicLocation(location, publicUrl) {
  let loc;
  try {
    loc = new URL(location);
  } catch {
    return location;
  }
  if (loc.host !== ORIGIN_HOST) return location;
  loc.protocol = publicUrl.protocol;
  loc.host = publicUrl.host;
  return loc.toString();
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const target = new URL(url.pathname + url.search, ORIGIN);
    const headers = new Headers(request.headers);
    headers.set("X-Forwarded-Host", url.host);
    const res = await fetch(target, {
      method: request.method,
      headers,
      body: request.body,
      // 画面のリダイレクトは、そのままブラウザーへ返す（Worker の中で追いかけない）。
      redirect: "manual",
    });
    const location = res.headers.get("Location");
    if (!location) return res;
    const fixed = publicLocation(location, url);
    if (fixed === location) return res;
    const out = new Headers(res.headers);
    out.set("Location", fixed);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
  },
};
