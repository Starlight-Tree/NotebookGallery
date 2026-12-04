"""gallery/render.py と renderer/server.py のテスト。"""

import http.client
import json
import threading
from http.server import ThreadingHTTPServer

import nbformat
import pytest
from nbformat.v4 import new_code_cell, new_markdown_cell, new_notebook, new_output

from gallery.render import InvalidNotebook, check_notebook, render_notebook
from renderer import server

PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="


def _raw(*cells, metadata=None) -> str:
    nb = new_notebook(cells=list(cells))
    if metadata:
        nb.metadata.update(metadata)
    return nbformat.writes(nb)


def _code(src, *outputs, tags=()):
    c = new_code_cell(src, outputs=list(outputs))
    c.execution_count = 1
    if tags:
        c.metadata["tags"] = list(tags)
    return c


# ---- 検査（セルごと） ----


def test_check_reports_rule_and_cell_index_without_value():
    nb = nbformat.reads(
        _raw(
            new_markdown_cell("# 題"),
            _code("print(1)", new_output("stream", name="stdout", text="a@secret-corp.com\n")),
        ),
        as_version=4,
    )
    found = check_notebook(nb)
    assert found == [("email", 1)]
    assert "secret-corp" not in repr(found)


def test_check_includes_hidden_cells_and_notebook_metadata():
    nb = nbformat.reads(
        _raw(
            _code("p = '/content/drive/MyDrive/x.csv'", tags=["hide-cell"]),
            metadata={"colab": {"userId": "123"}},
        ),
        as_version=4,
    )
    assert ("drive-path", 0) in check_notebook(nb)
    assert ("colab-user", -1) in check_notebook(nb)


def test_check_ignores_example_addresses():
    nb = nbformat.reads(_raw(new_markdown_cell("連絡先: a@example.com")), as_version=4)
    assert check_notebook(nb) == []


# ---- 描画 ----


def test_render_returns_fragment_assets_and_preview():
    raw = _raw(
        new_markdown_cell("# 題\n\n## 小見出し"),
        _code("x = 1\nx", new_output("display_data", data={"image/png": PNG})),
    )
    r = render_notebook(raw, asset_prefix="/n/demo/assets/")
    assert r.title == "題"
    assert r.cells == 2
    assert '<article class="notebook">' in r.html
    assert 'src="/n/demo/assets/01.png"' in r.html
    assert [a.name for a in r.assets] == ["01.png"]
    assert r.assets[0].content_type == "image/png"
    assert r.assets[0].data.startswith(b"\x89PNG")
    assert r.preview == "01.png"


def test_render_keeps_h1_when_title_differs():
    raw = _raw(new_markdown_cell("# 元の題\n\n本文"))
    assert render_notebook(raw, title="別の題").title is None
    assert render_notebook(raw, title="元の題").title == "元の題"


def test_render_accepts_base64_with_newlines():
    wrapped = "\n".join(PNG[i : i + 60] for i in range(0, len(PNG), 60)) + "\n"
    raw = _raw(_code("1", new_output("display_data", data={"image/png": wrapped})))
    r = render_notebook(raw, asset_prefix="/a/")
    assert [a.name for a in r.assets] == ["01.png"]
    assert r.assets[0].data.startswith(b"\x89PNG")


def test_render_skips_broken_image():
    raw = _raw(_code("1", new_output("display_data", data={"image/png": "###not-base64###"})))
    r = render_notebook(raw, asset_prefix="/a/")
    assert "<img" not in r.html
    assert r.assets == []


def test_render_sanitizes_html_and_isolates_scripts():
    raw = _raw(
        new_markdown_cell("<script>alert(1)</script>\n\n<b>ok</b>"),
        _code("1", new_output("display_data", data={"text/html": "<script>run()</script>"})),
        _code("2", new_output("display_data", data={"text/html": "<b onclick='x()'>t</b>"})),
    )
    html = render_notebook(raw).html
    assert "alert(1)" not in html
    assert '<iframe class="frame" sandbox="allow-scripts"' in html
    assert "allow-same-origin" not in html
    assert "onclick" not in html


def test_render_honors_hide_tags():
    raw = _raw(
        _code("secret_cell()", tags=["hide-cell"]),
        _code(
            "visible_code()",
            new_output("stream", name="stdout", text="out1\n"),
            tags=["hide-output"],
        ),
        _code(
            "hidden_input()",
            new_output("stream", name="stdout", text="out2\n"),
            tags=["hide-input"],
        ),
    )
    html = render_notebook(raw).html
    assert "secret_cell" not in html
    assert "visible_code" in html and "out1" not in html
    assert "hidden_input" not in html and "out2" in html


def test_render_rejects_invalid_without_leaking_content():
    with pytest.raises(InvalidNotebook) as e:
        render_notebook("{ not json: top-secret-token")
    assert "top-secret-token" not in str(e.value)


# ---- サーバー ----


@pytest.fixture()
def renderer():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    yield httpd.server_address[1]
    httpd.shutdown()
    httpd.server_close()


def _request(port, method, path, body=None):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    c.request(method, path, body=body)
    r = c.getresponse()
    data = json.loads(r.read() or b"{}")
    c.close()
    return r.status, data


def test_server_health_and_not_found(renderer):
    assert _request(renderer, "GET", "/health") == (200, {"status": "ok"})
    assert _request(renderer, "GET", "/nope")[0] == 404
    assert _request(renderer, "POST", "/nope", b"{}")[0] == 404


def test_server_render_ok(renderer):
    raw = _raw(
        new_markdown_cell("# 題"), _code("1", new_output("display_data", data={"image/png": PNG}))
    )
    status, body = _request(renderer, "POST", "/render?prefix=%2Fa%2F", raw.encode())
    assert status == 200
    assert body["title"] == "題" and body["preview"] == "01.png" and body["cells"] == 2
    assert 'src="/a/01.png"' in body["html"]
    assert body["assets"][0]["content_type"] == "image/png"
    assert body["findings"] == []


def test_server_render_reports_findings(renderer):
    raw = _raw(_code("1", new_output("stream", name="stdout", text="x@secret-corp.com\n")))
    status, body = _request(renderer, "POST", "/render", raw.encode())
    assert status == 200
    assert body["findings"] == [{"kind": "email", "cell_index": 0}]


def test_server_rejects_bad_requests(renderer, monkeypatch):
    assert _request(renderer, "POST", "/render", b"not a notebook")[0] == 422
    assert _request(renderer, "POST", "/render", b"\xff\xfe")[0] == 422
    assert _request(renderer, "POST", "/render?prefix=%3Cscript%3E", b"{}")[0] == 400
    monkeypatch.setattr(server, "MAX_BODY", 10)
    assert _request(renderer, "POST", "/render", b"x" * 11)[0] == 413
