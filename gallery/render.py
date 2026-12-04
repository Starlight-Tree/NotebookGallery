"""ノートブックを、描画済みの断片（HTML）・図・検査の結果にする。ファイルを触らない部分。

静的サイトのビルド（build.py）と、アプリの renderer（renderer/server.py）の両方が使う。
利用者のノートブックは信用しない。HTML は nh3 で無害化し、
スクリプトを含む出力は sandbox の iframe に隔離する。
"""

from __future__ import annotations

import base64
import binascii
import html
import json
import re
from dataclasses import dataclass, field
from pathlib import Path

import nbformat
import nh3
from jinja2 import Environment, FileSystemLoader, select_autoescape
from markdown_it import MarkdownIt
from markupsafe import Markup
from pygments import highlight
from pygments.formatters import HtmlFormatter
from pygments.lexers import PythonLexer

from .check import scan

PKG = Path(__file__).resolve().parent

_ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
_ACTIVE_HTML = re.compile(r"<\s*(?:script|iframe|object|embed)\b", re.I)
_HEADING = re.compile(r"<(/?)h([1-6])(?=[\s>])")
_H1_LINE = re.compile(r"#[ \t]+(.+?)[ \t]*(?:\n|$)")
_COLAB_BADGE = "colab-badge.svg"

_md = MarkdownIt("commonmark", {"html": True}).enable("table")
_formatter = HtmlFormatter(nowrap=True)

# 図として取り込む MIME と拡張子（これ以外は、図にしない）
_IMAGES = (("image/png", "png"), ("image/jpeg", "jpg"), ("image/svg+xml", "svg"))


class InvalidNotebook(Exception):
    """読めない・描画できないノートブック。メッセージに、ノートブックの中身を入れない。"""


def make_env() -> Environment:
    return Environment(
        loader=FileSystemLoader(PKG / "templates"),
        autoescape=select_autoescape(["html"]),
        trim_blocks=True,
        lstrip_blocks=True,
    )


def _plain(text: str) -> str:
    return _ANSI.sub("", text)


def _pre(text: str, cls: str = "out") -> str:
    return f'<pre class="{cls}">{html.escape(_plain(text))}</pre>'


class Assets:
    """出力の画像を assets/<slug>/ に保存する（静的サイト）。最初の 1 枚が、一覧のプレビュー。"""

    def __init__(self, slug: str, directory: Path):
        self.slug = slug
        self.directory = directory
        self.count = 0
        self.first: str | None = None

    def save(self, data: str, ext: str) -> str:
        """保存して、<img> の src に入れる相対パスを返す。"""
        self.count += 1
        name = f"{self.count:02d}.{ext}"
        self.directory.mkdir(parents=True, exist_ok=True)
        target = self.directory / name
        if ext == "svg":
            target.write_text(data, "utf-8")
        else:
            target.write_bytes(base64.b64decode(data))
        rel = f"assets/{self.slug}/{name}"
        self.first = self.first or rel
        return f"../{rel}"


@dataclass
class Asset:
    name: str
    content_type: str
    data: bytes


class MemoryAssets:
    """出力の画像をメモリに溜める（renderer）。src は prefix + 名前。壊れた図は取り込まない。"""

    def __init__(self, prefix: str = ""):
        self.prefix = prefix
        self.count = 0
        self.files: list[Asset] = []

    def save(self, data: str, ext: str) -> str | None:
        if ext == "svg":
            raw = data.encode("utf-8")
        else:
            try:
                # ipynb の図は、改行つきの base64 で保存される（空白を除いてから厳密に読む）
                raw = base64.b64decode("".join(data.split()), validate=True)
            except (binascii.Error, ValueError):
                return None
        self.count += 1
        name = f"{self.count:02d}.{ext}"
        ctype = {"png": "image/png", "jpg": "image/jpeg", "svg": "image/svg+xml"}[ext]
        self.files.append(Asset(name, ctype, raw))
        return f"{self.prefix}{name}"

    @property
    def first(self) -> str | None:
        return self.files[0].name if self.files else None


def render_output(out, assets, title: str) -> str:
    kind = out.output_type
    if kind == "stream":
        return _pre(out.text, "out err" if out.name == "stderr" else "out")
    if kind == "error":
        return _pre("\n".join(out.traceback), "out err")
    data = out.get("data", {})
    for mime, ext in _IMAGES:
        if mime in data:
            src = assets.save(data[mime], ext)
            if src is None:
                continue
            alt = html.escape(f"{title} の出力 {assets.count}")
            return f'<img class="fig" src="{html.escape(src)}" alt="{alt}" loading="lazy">'
    if "text/html" in data:
        body = data["text/html"]
        if _ACTIVE_HTML.search(body):
            # 動くスクリプトを含む出力（LIME など）は、親のページから切り離して表示する。
            return (
                '<iframe class="frame" sandbox="allow-scripts" loading="lazy" title="出力" '
                f'srcdoc="{html.escape(body, quote=True)}"></iframe>'
            )
        return f'<div class="out html">{nh3.clean(body)}</div>'
    if "text/plain" in data:
        return _pre(data["text/plain"])
    return ""


def _shift_headings(body: str, shift: int) -> str:
    return _HEADING.sub(lambda m: f"<{m[1]}h{min(max(int(m[2]) + shift, 2), 6)}", body)


def blocks(nb, assets, title: str | None) -> tuple[list[dict], str | None]:
    """ノートブックの各セルを、描画済みのブロックに変える。2 つ目は、先頭の H1 の文字。"""
    out_blocks: list[dict] = []
    first_h1: str | None = None
    seen_first = False
    for cell in nb.cells:
        tags = set(cell.get("metadata", {}).get("tags", []))
        if "hide-cell" in tags:
            continue
        if cell.cell_type == "markdown":
            src = cell.source
            if _COLAB_BADGE in src:  # 「Open in Colab」のバッジだけのセル
                continue
            if not seen_first:
                m = _H1_LINE.match(src)
                if m and title in (None, m[1]):
                    first_h1, src = m[1], src[m.end() :]
            seen_first = True
            if src.strip():
                out_blocks.append({"kind": "md", "raw": _md.render(src)})
        elif cell.cell_type == "code":
            seen_first = True
            code = "" if "hide-input" in tags else cell.source.strip("\n")
            outs = []
            if "hide-output" not in tags:
                outs = [h for o in cell.outputs if (h := render_output(o, assets, title or ""))]
            if not code.strip() and not outs:
                continue
            out_blocks.append(
                {
                    "kind": "code",
                    "n": cell.execution_count,
                    "code": Markup(highlight(code, PythonLexer(), _formatter))
                    if code.strip()
                    else "",
                    "outs": [Markup(h) for h in outs],
                    "result": any(o.output_type == "execute_result" for o in cell.outputs),
                }
            )
    # ページの h1（題）の下に置く。本文でいちばん上の見出しを h2 にそろえる。
    levels = [
        int(m[2]) for b in out_blocks if b["kind"] == "md" for m in _HEADING.finditer(b["raw"])
    ]
    shift = 2 - min(levels) if levels else 0
    for b in out_blocks:
        if b["kind"] == "md":
            b["html"] = Markup(nh3.clean(_shift_headings(b.pop("raw"), shift)))
    return out_blocks, first_h1


# ---- 公開前の検査（セルごと） ---------------------------------------------


def check_notebook(nb) -> list[tuple[str, int]]:
    """(規則名, セルの番号) の一覧を返す。ノートブック全体のメタデータは、番号 -1。値は返さない。

    隠すセル（hide-cell）も調べる（見えなくても、原本のダウンロードには入る）。
    """
    found: list[tuple[str, int]] = []
    for rule in dict.fromkeys(r for r, _ in scan(json.dumps(nb.metadata, ensure_ascii=False))):
        found.append((rule, -1))
    for i, cell in enumerate(nb.cells):
        text = json.dumps(cell, ensure_ascii=False)
        for rule in dict.fromkeys(r for r, _ in scan(text)):
            found.append((rule, i))
    return found


# ---- 1 本のノートブックを描画する（renderer 用） ---------------------------


@dataclass
class Rendered:
    title: str | None
    html: str
    assets: list[Asset] = field(default_factory=list)
    preview: str | None = None
    findings: list[tuple[str, int]] = field(default_factory=list)
    cells: int = 0


def render_notebook(raw: str, *, title: str | None = None, asset_prefix: str = "") -> Rendered:
    """ノートブックの JSON から、本文の断片（<article>）・図・検査の結果を作る。"""
    try:
        nb = nbformat.reads(raw, as_version=4)
        findings = check_notebook(nb)
        assets = MemoryAssets(asset_prefix)
        bl, h1 = blocks(nb, assets, title)
        body = make_env().get_template("_article.html").render(blocks=bl)
    except Exception as e:  # 形式が違う・壊れている。中身は、メッセージに入れない
        raise InvalidNotebook(type(e).__name__) from e
    return Rendered(
        title=h1,
        html=body,
        assets=assets.files,
        preview=assets.first,
        findings=findings,
        cells=len(nb.cells),
    )
