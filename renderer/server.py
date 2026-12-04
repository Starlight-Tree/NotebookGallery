"""NotebookGallery の renderer。API からだけ呼ばれる内部のサービス（外へ公開しない）。

今は死活確認だけ。取り込みと描画（/render）は、今の gallery/ を部品にして足す（docs/architecture.md の手順 2）。
標準ライブラリだけで動かす。
"""

from __future__ import annotations

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Handler(BaseHTTPRequestHandler):
    server_version = "renderer"
    sys_version = ""

    def _json(self, status: int, body: dict) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:  # noqa: N802 (http.server の決まった名前)
        if self.path == "/health":
            self._json(200, {"status": "ok"})
        else:
            self._json(404, {"error": "not found"})

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        # 死活確認の行で、ログを埋めない
        if args and "/health" in str(args[0]):
            return
        super().log_message(format, *args)


def main() -> None:
    port = int(os.environ.get("PORT", "8000"))
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
