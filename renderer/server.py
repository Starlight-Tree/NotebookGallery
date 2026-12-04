"""NotebookGallery の renderer。API からだけ呼ばれる内部のサービス（外へ公開しない）。

POST /render（本文は .ipynb の JSON。query: title・prefix）で、
本文の断片（HTML）・図・検査の結果を返す。
GET /health は死活確認。標準ライブラリと gallery/render.py だけで動かす。
利用者のノートブックを扱うので、本文の大きさを制限し、エラーには中身を入れない。
"""

from __future__ import annotations

import base64
import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from gallery.render import InvalidNotebook, render_notebook

# 受け取る本文の上限（API の上限 5 MB より少し大きくしておく）
MAX_BODY = int(os.environ.get("MAX_NOTEBOOK_BYTES", str(6 * 1024 * 1024)))
# 図の URL の頭。<img src> に入るので、使える文字を絞る（空か、/ で終わる）
_PREFIX = re.compile(r"^(?:[A-Za-z0-9._~:/-]{0,200}/)?$")
_TITLE_MAX = 300


class Handler(BaseHTTPRequestHandler):
    server_version = "renderer"
    sys_version = ""

    def _json(self, status: int, body: dict) -> None:
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:  # noqa: N802 (http.server の決まった名前)
        if urlparse(self.path).path == "/health":
            self._json(200, {"status": "ok"})
        else:
            self._json(404, {"error": "not found"})

    def do_POST(self) -> None:  # noqa: N802
        url = urlparse(self.path)
        if url.path != "/render":
            self._json(404, {"error": "not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            self._json(411, {"error": "Content-Length が必要です"})
            return
        if length <= 0 or length > MAX_BODY:
            # 大きすぎる本文は読まずに断る（接続も閉じる）
            self.close_connection = True
            self._json(413, {"error": "本文の大きさが範囲外です"})
            return
        query = parse_qs(url.query)
        prefix = query.get("prefix", [""])[0]
        title = query.get("title", [""])[0][:_TITLE_MAX] or None
        if not _PREFIX.match(prefix):
            self._json(400, {"error": "prefix が不正です"})
            return
        body = self.rfile.read(length)
        try:
            result = render_notebook(body.decode("utf-8"), title=title, asset_prefix=prefix)
        except (InvalidNotebook, UnicodeDecodeError):
            self._json(422, {"error": "読み込めないノートブックです"})
            return
        self._json(
            200,
            {
                "title": result.title,
                "html": result.html,
                "assets": [
                    {
                        "name": a.name,
                        "content_type": a.content_type,
                        "data": base64.b64encode(a.data).decode("ascii"),
                    }
                    for a in result.assets
                ],
                "preview": result.preview,
                "findings": [{"kind": k, "cell_index": i} for k, i in result.findings],
                "cells": result.cells,
            },
        )

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        # 死活確認の行で、ログを埋めない（ノートブックの中身はログに出さない。URL に入るのは題だけ）
        if args and "/health" in str(args[0]):
            return
        super().log_message(format, *args)


def main() -> None:
    port = int(os.environ.get("PORT", "8000"))
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
