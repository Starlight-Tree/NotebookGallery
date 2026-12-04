"""notebooks/*.ipynb（出力つき）から静的サイトを作る。"""

from __future__ import annotations

import base64
import html
import re
import shutil
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import quote

import nbformat
import nh3
import yaml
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


class CheckFailed(Exception):
    """公開してはいけない文字列が見つかった。"""

    def __init__(self, problems: list[str]):
        super().__init__("\n".join(problems))
        self.problems = problems


@dataclass
class Entry:
    path: Path
    title: str | None = None
    source: str = ""
    method: str = ""
    link: str = ""
    link_label: str = "コンペのページ"
    allow: list[str] = field(default_factory=list)


@dataclass
class Config:
    title: str = "Notebook Gallery"
    heading: str = "コンペのノートブック"
    repo: str = ""
    branch: str = "main"
    note: str = ""
    entries: list[Entry] = field(default_factory=list)


def load_config(root: Path) -> Config:
    """notebooks.yml と notebooks/ から設定を作る。ymlに無いものは名前順で後ろに入れる。"""
    raw = {}
    cfg_path = root / "notebooks.yml"
    if cfg_path.exists():
        raw = yaml.safe_load(cfg_path.read_text("utf-8")) or {}
    cfg = Config(
        title=raw.get("title", Config.title),
        heading=raw.get("heading", Config.heading),
        repo=raw.get("repo", ""),
        branch=raw.get("branch", "main"),
        note=raw.get("note", ""),
    )
    nb_dir = root / "notebooks"
    listed: set[str] = set()
    for item in raw.get("notebooks") or []:
        path = nb_dir / item["file"]
        if not path.exists():
            raise FileNotFoundError(f"notebooks.yml に書かれたファイルがありません: {path.name}")
        listed.add(path.name)
        cfg.entries.append(
            Entry(
                path=path,
                title=item.get("title"),
                source=item.get("source", ""),
                method=item.get("method", ""),
                link=item.get("link", ""),
                link_label=item.get("link_label", Entry.link_label),
                allow=list(item.get("allow") or []),
            )
        )
    for path in sorted(nb_dir.glob("*.ipynb")):
        if path.name not in listed:
            cfg.entries.append(Entry(path=path))
    return cfg


def check(cfg: Config) -> list[str]:
    """全ノートブックを調べ、見つかった問題を「ファイル:行: 規則」で返す。"""
    problems = []
    for e in cfg.entries:
        text = e.path.read_text("utf-8")
        problems += [f"{e.path.name}:{ln}: {rule}" for rule, ln in scan(text, e.allow)]
    return problems


# ---- 描画 ----------------------------------------------------------------


def _plain(text: str) -> str:
    return _ANSI.sub("", text)


def _pre(text: str, cls: str = "out") -> str:
    return f'<pre class="{cls}">{html.escape(_plain(text))}</pre>'


class _Assets:
    """出力の画像を assets/<slug>/ に保存する。最初の 1 枚は、一覧のプレビューに使う。"""

    def __init__(self, slug: str, directory: Path):
        self.slug = slug
        self.directory = directory
        self.count = 0
        self.first: str | None = None

    def save(self, data: str, ext: str) -> str:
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
        return rel


def _render_output(out, assets: _Assets, title: str) -> str:
    kind = out.output_type
    if kind == "stream":
        return _pre(out.text, "out err" if out.name == "stderr" else "out")
    if kind == "error":
        return _pre("\n".join(out.traceback), "out err")
    data = out.get("data", {})
    for mime, ext in (("image/png", "png"), ("image/jpeg", "jpg"), ("image/svg+xml", "svg")):
        if mime in data:
            rel = assets.save(data[mime], ext)
            alt = html.escape(f"{title} の出力 {assets.count}")
            return f'<img class="fig" src="../{rel}" alt="{alt}" loading="lazy">'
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


def _blocks(nb, assets: _Assets, title: str | None) -> tuple[list[dict], str | None]:
    """ノートブックの各セルを、描画済みのブロックに変える。2 つ目は、先頭の H1 の文字。"""
    blocks: list[dict] = []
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
                blocks.append({"kind": "md", "raw": _md.render(src)})
        elif cell.cell_type == "code":
            seen_first = True
            code = "" if "hide-input" in tags else cell.source.strip("\n")
            outs = []
            if "hide-output" not in tags:
                outs = [h for o in cell.outputs if (h := _render_output(o, assets, title or ""))]
            if not code.strip() and not outs:
                continue
            blocks.append(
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
    levels = [int(m[2]) for b in blocks if b["kind"] == "md" for m in _HEADING.finditer(b["raw"])]
    shift = 2 - min(levels) if levels else 0
    for b in blocks:
        if b["kind"] == "md":
            b["html"] = Markup(nh3.clean(_shift_headings(b.pop("raw"), shift)))
    return blocks, first_h1


def _slug(stem: str, taken: set[str], index: int) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", stem.lower()).strip("-") or f"notebook-{index}"
    slug, n = base, 2
    while slug in taken:
        slug, n = f"{base}-{n}", n + 1
    taken.add(slug)
    return slug


def build(root: Path, out: Path) -> list[str]:
    """サイトを out に作り、作ったページの slug を返す。問題があれば CheckFailed。"""
    root, out = root.resolve(), out.resolve()
    if root not in out.parents:
        raise ValueError(f"出力先はリポジトリの中の下位フォルダにしてください: {out}")
    cfg = load_config(root)
    problems = check(cfg)
    if problems:
        raise CheckFailed(problems)

    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    shutil.copytree(PKG / "static", out, dirs_exist_ok=True)

    env = Environment(
        loader=FileSystemLoader(PKG / "templates"),
        autoescape=select_autoescape(["html"]),
        trim_blocks=True,
        lstrip_blocks=True,
    )
    common = {"site_title": cfg.title}

    cards, taken = [], set()
    for i, e in enumerate(cfg.entries, start=1):
        slug = _slug(e.path.stem, taken, i)
        nb = nbformat.reads(e.path.read_text("utf-8"), as_version=4)
        assets = _Assets(slug, out / "assets" / slug)
        blocks, h1 = _blocks(nb, assets, e.title)
        title = e.title or h1 or e.path.stem
        meta = " · ".join(x for x in (e.source, e.method) if x)
        colab = ""
        if cfg.repo:
            colab = f"https://colab.research.google.com/github/{cfg.repo}/blob/{cfg.branch}/notebooks/{quote(e.path.name)}"
        links = [(e.link_label, e.link)] if e.link else []
        page = env.get_template("notebook.html").render(
            **common,
            root="../",
            title=title,
            meta=meta,
            links=links,
            colab=colab,
            download=quote(e.path.name),
            note=cfg.note,
            blocks=blocks,
        )
        (out / slug).mkdir()
        (out / slug / "index.html").write_text(page, "utf-8")
        shutil.copyfile(e.path, out / slug / e.path.name)  # ダウンロード用（check 済みの原本）
        cards.append(
            {
                "slug": slug,
                "title": title,
                "meta": meta,
                "source": e.source,
                "method": e.method,
                "preview": assets.first,
            }
        )

    index = env.get_template("index.html").render(
        **common, root="", heading=cfg.heading, cards=cards
    )
    (out / "index.html").write_text(index, "utf-8")
    return [c["slug"] for c in cards]
