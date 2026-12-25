"""notebooks/*.ipynb（出力つき）から静的サイトを作る。

描画そのものは render.py。
"""

from __future__ import annotations

import re
import shutil
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import quote

import nbformat
import yaml

from .check import scan_notebook
from .render import PKG, Assets, blocks, make_env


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
    task: str = ""
    link: str = ""
    link_label: str = "コンペのページ"
    allow: list[str] = field(default_factory=list)


@dataclass
class Config:
    title: str = "Notebook Gallery"
    heading: str = "ノートブック"
    repo: str = ""
    branch: str = "main"
    note: str = ""
    tasks: list[str] = field(default_factory=list)  # 一覧の見出し（課題の種類）の並び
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
        tasks=[str(t) for t in raw.get("tasks") or []],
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
                task=item.get("task", ""),
                link=item.get("link", ""),
                link_label=item.get("link_label", Entry.link_label),
                allow=list(item.get("allow") or []),
            )
        )
    for path in sorted(nb_dir.glob("*.ipynb")):
        if path.name not in listed:
            cfg.entries.append(Entry(path=path))
    return cfg


OTHER = "Other"


def group_cards(cards: list[dict], order: list[str]) -> list[dict]:
    """カードを課題の種類（task）ごとの組にする。

    並びは、order にある種類が先、そのほかは出てきた順、task が無いものは最後の「Other」。
    どのカードにも task が無いときは、見出しなしの 1 組にする。
    """
    if not cards:
        return []
    if not any(c["task"] for c in cards):
        return [{"name": "", "cards": cards}]
    present = {c["task"] for c in cards if c["task"]}
    names = [t for t in dict.fromkeys(order) if t in present]
    names += [t for t in dict.fromkeys(c["task"] for c in cards if c["task"]) if t not in names]
    groups = [{"name": n, "cards": [c for c in cards if c["task"] == n]} for n in names]
    rest = [c for c in cards if not c["task"]]
    if rest:
        groups.append({"name": OTHER, "cards": rest})
    return groups


def check(cfg: Config) -> list[str]:
    """全ノートブックを調べ、見つかった問題を「ファイル:場所: 規則」で返す。"""
    problems = []
    for e in cfg.entries:
        text = e.path.read_text("utf-8")
        problems += [f"{e.path.name}:{at}: {rule}" for rule, at in scan_notebook(text, e.allow)]
    return problems


def ensure_clean(cfg: Config) -> None:
    """全ノートブックを調べ、問題があれば CheckFailed。"""
    problems = check(cfg)
    if problems:
        raise CheckFailed(problems)


def _slug(stem: str, taken: set[str], index: int) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", stem.lower()).strip("-") or f"notebook-{index}"
    slug, n = base, 2
    while slug in taken:
        slug, n = f"{base}-{n}", n + 1
    taken.add(slug)
    return slug


_MARK = ".gallery-build"  # dist 以外の出力先に置く、このツールが作ったフォルダの印


def build(root: Path, out: Path) -> list[str]:
    """サイトを out に作り、作ったページの slug を返す。問題があれば CheckFailed。

    out は作り直す（中身を消す）。消すのは、dist か、このツールが作った印のあるフォルダだけ。
    """
    root, out = root.resolve(), out.resolve()
    if root not in out.parents:
        raise ValueError(f"出力先はリポジトリの中の下位フォルダにしてください: {out}")
    is_dist = out == root / "dist"
    if out.exists() and not is_dist and not (out / _MARK).is_file():
        raise ValueError(f"このツールが作ったフォルダではないので、消さないで止めました: {out}")
    cfg = load_config(root)
    ensure_clean(cfg)

    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    if not is_dist:
        (out / _MARK).touch()
    shutil.copytree(PKG / "static", out, dirs_exist_ok=True)

    env = make_env()
    common = {"site_title": cfg.title}

    cards, taken = [], set()
    for i, e in enumerate(cfg.entries, start=1):
        slug = _slug(e.path.stem, taken, i)
        nb = nbformat.reads(e.path.read_text("utf-8"), as_version=4)
        assets = Assets(slug, out / "assets" / slug)
        page_blocks, h1 = blocks(nb, assets, e.title)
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
            blocks=page_blocks,
        )
        (out / slug).mkdir()
        (out / slug / "index.html").write_text(page, "utf-8")
        shutil.copyfile(e.path, out / slug / e.path.name)  # ダウンロード用（check 済みの原本）
        preview = assets.first
        cover = e.path.with_suffix(".jpg")  # 同じ名前の .jpg があれば、カードの画像にする
        is_cover = cover.exists()
        if is_cover:
            preview = f"assets/{slug}/cover.jpg"
            (out / "assets" / slug).mkdir(parents=True, exist_ok=True)
            shutil.copyfile(cover, out / preview)
        cards.append(
            {
                "slug": slug,
                "title": title,
                "meta": meta,
                "preview": preview,
                "is_cover": is_cover,
                "task": e.task,
            }
        )

    index = env.get_template("index.html").render(
        **common, root="", heading=cfg.heading, groups=group_cards(cards, cfg.tasks)
    )
    (out / "index.html").write_text(index, "utf-8")
    return [c["slug"] for c in cards]
