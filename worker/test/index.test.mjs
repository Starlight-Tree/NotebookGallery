import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import worker from "../src/index.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function capture() {
  const seen = {};
  globalThis.fetch = async (target, init) => {
    seen.target = String(target);
    seen.init = init;
    return new Response("ok", { status: 200 });
  };
  return seen;
}

test("パスとクエリを Cloud Run へ転送し、公開側のホスト名を渡す", async () => {
  const seen = capture();
  const res = await worker.fetch(
    new Request("https://notebookgallery.starlight-tree.workers.dev/n/titanic?page=2&sort=new", {
      headers: { Cookie: "a=1" },
    }),
  );
  assert.equal(res.status, 200);
  assert.equal(seen.target, "https://notebookgallery-1047012627039.asia-northeast1.run.app/n/titanic?page=2&sort=new");
  assert.equal(seen.init.headers.get("X-Forwarded-Host"), "notebookgallery.starlight-tree.workers.dev");
  assert.equal(seen.init.headers.get("Cookie"), "a=1");
  assert.equal(seen.init.method, "GET");
  assert.equal(seen.init.redirect, "manual");
});

test("クライアントが付けた X-Forwarded-Host は、公開側のホスト名で上書きする", async () => {
  const seen = capture();
  await worker.fetch(
    new Request("https://notebookgallery.starlight-tree.workers.dev/", {
      headers: { "X-Forwarded-Host": "evil.example" },
    }),
  );
  assert.equal(seen.init.headers.get("X-Forwarded-Host"), "notebookgallery.starlight-tree.workers.dev");
});

test("POST は本文と方法をそのまま渡す", async () => {
  const seen = capture();
  await worker.fetch(
    new Request("https://notebookgallery.starlight-tree.workers.dev/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "email=a%40example.com",
    }),
  );
  assert.equal(seen.init.method, "POST");
  assert.equal(await new Response(seen.init.body).text(), "email=a%40example.com");
});

function redirect(location, status = 301) {
  globalThis.fetch = async () =>
    new Response(null, { status, headers: { Location: location, "Set-Cookie": "s=1; Path=/" } });
}

test("Cloud Run のホスト名への Location は、公開側のホスト名（https）に書き換える", async () => {
  redirect("http://notebookgallery-1047012627039.asia-northeast1.run.app/manage/?a=1#top");
  const res = await worker.fetch(new Request("https://notebookgallery.starlight-tree.workers.dev/manage"));
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("Location"), "https://notebookgallery.starlight-tree.workers.dev/manage/?a=1#top");
  assert.equal(res.headers.get("Set-Cookie"), "s=1; Path=/");
});

test("相対の Location と、別のホストへの Location は、そのまま返す", async () => {
  redirect("/login");
  let res = await worker.fetch(new Request("https://notebookgallery.starlight-tree.workers.dev/mypage"));
  assert.equal(res.headers.get("Location"), "/login");
  redirect("https://example.com/next", 302);
  res = await worker.fetch(new Request("https://notebookgallery.starlight-tree.workers.dev/out"));
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("Location"), "https://example.com/next");
});

test("Location が無い応答は、そのまま返す", async () => {
  capture();
  const res = await worker.fetch(new Request("https://notebookgallery.starlight-tree.workers.dev/"));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Location"), null);
  assert.equal(await res.text(), "ok");
});
