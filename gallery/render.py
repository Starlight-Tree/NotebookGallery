"""ノートブックの各セルを、描画済みの HTML と図にする（build.py が使う）。

ノートブックの出力は信用しない。HTML は nh3 で無害化し、
スクリプトを含む出力は sandbox の iframe に隔離する。
"""

from __future__ import annotations

import base64
import html
import re
import sys
from pathlib import Path
from urllib.parse import unquote

import nh3
from jinja2 import Environment, FileSystemLoader, select_autoescape
from markdown_it import MarkdownIt
from markupsafe import Markup
from pygments import highlight
from pygments.formatters import HtmlFormatter
from pygments.lexers import PythonLexer

PKG = Path(__file__).resolve().parent

_ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
_ACTIVE_HTML = re.compile(r"<\s*(?:script|iframe|object|embed)\b", re.I)
_SKLEARN = re.compile(r'<div\b[^>]*\bclass="sk-top-container"')
_COLAB_TABLE = re.compile(r'<table\b[^>]*\bclass="dataframe".*?</table>(?:\s*<p>[^<]*</p>)?', re.S)
_HEADING = re.compile(r"<(/?)h([1-6])(?=[\s>])")
_H1_LINE = re.compile(r"#[ \t]+(.+?)[ \t]*(?:\n|$)")
# 「Open in Colab」のバッジ。HTML と Markdown の書き方の、それぞれリンクつきとリンクなし。
_COLAB_BADGE = re.compile(
    r"<a\b[^>]*>\s*<img\b[^>]*colab-badge\.svg[^>]*>\s*</a>|<img\b[^>]*colab-badge\.svg[^>]*>"
    r"|\[!\[[^]]*\]\([^)]*colab-badge\.svg[^)]*\)\]\([^)]*\)|!\[[^]]*\]\([^)]*colab-badge\.svg[^)]*\)"
)
_TAG = re.compile(r"<(?!img\b)[^>]*>")

_md = MarkdownIt("commonmark", {"html": True}).enable("table")
_formatter = HtmlFormatter(nowrap=True)

# 図として取り込む MIME と拡張子（これ以外は、図にしない）
_IMAGES = (("image/png", "png"), ("image/jpeg", "jpg"), ("image/svg+xml", "svg"))

# 説明のセルに貼り付けた画像。中身の先頭で形式を確かめ、この 4 つだけを、上限の大きさまで書き出す。
MAX_PASTED = 5 * 1024 * 1024
_PASTED_TYPES = (
    (re.compile(rb"\x89PNG\r\n\x1a\n"), "png"),
    (re.compile(rb"\xff\xd8\xff"), "jpg"),
    (re.compile(rb"GIF8[79]a"), "gif"),
    (re.compile(rb"RIFF.{4}WEBP", re.S), "webp"),
)
_PASTED = re.compile(r"""(<img\b[^>]*?\ssrc=)(["'])(data:image/|attachment:)(.*?)\2""", re.S)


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
    """出力の画像を assets/<slug>/ に保存する。最初の 1 枚が、一覧のプレビュー。"""

    def __init__(self, slug: str, directory: Path):
        self.slug = slug
        self.directory = directory
        self.count = 0
        self.first: str | None = None
        self.pasted = 0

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

    def save_pasted(self, data: str) -> str | None:
        """貼り付けた画像を保存して、相対パスを返す。書き出さない形式・大きさなら None。"""
        if len(data) * 3 // 4 > MAX_PASTED:
            return None
        try:
            raw = base64.b64decode(data)
        except ValueError:
            return None
        ext = next((ext for head, ext in _PASTED_TYPES if head.match(raw)), None)
        if ext is None:
            return None
        self.pasted += 1
        name = f"pasted-{self.pasted:02d}.{ext}"
        self.directory.mkdir(parents=True, exist_ok=True)
        (self.directory / name).write_bytes(raw)
        return f"../assets/{self.slug}/{name}"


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
            alt = html.escape(f"{title} の出力 {assets.count}")
            return f'<img class="fig" src="{html.escape(src)}" alt="{alt}" loading="lazy">'
    body = data.get("text/html", "")
    if "text/plain" in data and _SKLEARN.search(body):
        # scikit-learn のモデルの HTML は、無害化でスタイルが消えると、隠れている案内文まで出る。
        return _pre(data["text/plain"])
    if 'class="colab-df-container"' in body and (tables := _COLAB_TABLE.findall(body)):
        # Colab の表には変換ボタンのスクリプトが付く。表（と行数・列数の 1 行）だけを取り出す。
        body = "".join(tables)
    if "text/html" in data:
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


def _save_pasted(body: str, attachments: dict, assets: Assets) -> str:
    """説明のセルに貼り付けた画像（data: と attachment:）を書き出し、src をそのパスに替える。"""

    def swap(m: re.Match[str]) -> str:
        rest = unquote(html.unescape(m[4]))
        if m[3] == "attachment:":
            data = next(iter(attachments.get(rest, {}).values()), "")
        else:
            data = rest.partition(";base64,")[2]
        src = assets.save_pasted(data)
        if src is None:
            print(
                f"注意: {assets.slug}: 説明のセルの画像を 1 つ、載せませんでした"
                f"（載せるのは PNG・JPEG・GIF・WebP で、{MAX_PASTED // 1024 // 1024} MB まで）。",
                file=sys.stderr,
            )
            return m[0]
        return f"{m[1]}{m[2]}{src}{m[2]}"

    return _PASTED.sub(swap, body)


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
            if _COLAB_BADGE.search(src):
                src = _COLAB_BADGE.sub("", src).strip()
                if not _TAG.sub("", src).strip():  # バッジだけのセル
                    continue
            if not seen_first:
                m = _H1_LINE.match(src)
                if m and title in (None, m[1]):
                    first_h1, src = m[1], src[m.end() :]
            seen_first = True
            if src.strip():
                raw = _save_pasted(_md.render(src), cell.get("attachments", {}), assets)
                out_blocks.append({"kind": "md", "raw": raw})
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
