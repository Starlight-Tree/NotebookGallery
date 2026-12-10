import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../src/index.js";

const OLD = "https://notebookgallery.starlight-tree.workers.dev";
const NEW = "https://starlight-tree.github.io/NotebookGallery/";

async function go(path) {
  const res = await worker.fetch(new Request(OLD + path));
  assert.equal(res.status, 308);
  return res.headers.get("Location");
}

test("一覧は、新しい一覧へ", async () => {
  assert.equal(await go("/"), NEW);
});

test("ノートブックのページは、同じノートブックへ（旧 /n/ とダウンロードの URL も）", async () => {
  for (const path of ["/titanic", "/titanic/", "/n/titanic", "/titanic/download", "/titanic?x=1"]) {
    assert.equal(await go(path), `${NEW}titanic/`, path);
  }
  assert.equal(await go("/automated-machine-learning"), `${NEW}automated-machine-learning/`);
});

test("アプリ版にだけあったページは、一覧へ", async () => {
  for (const path of ["/login", "/manage", "/manage/titanic", "/api/health", "/icon.svg", "/n/"]) {
    assert.equal(await go(path), NEW, path);
  }
});

test("パスに何を入れても、転送先は新しいサイトの中", async () => {
  for (const path of ["//evil.example/x", "/%2F%2Fevil.example", "/..%2F..%2Fx", "/@evil.example"]) {
    assert.ok((await go(path)).startsWith(NEW), path);
  }
});
