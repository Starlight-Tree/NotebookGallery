"""公開前の確認。ノートブックに、公開してはいけない文字列が入っていないかを調べる。

見つけた値そのものは表示しない。規則の名前と場所（行番号か、セルの番号）だけを返す。
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterator

from .render import _plain

# 鍵の前後の境目。\b だと、日本語のすぐ隣（「キーはAKIA…」）と、\n・\t と書かれた文字の
# すぐ後ろが境目にならず、見逃す。
_START = r"(?:(?<![A-Za-z0-9_])|(?<=\\[nrt]))"
_END = r"(?![A-Za-z0-9_])"

RULES: dict[str, re.Pattern[str]] = {
    "email": re.compile(
        r"[A-Za-z0-9._%+-]+@(?!example\.)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}"
    ),
    "drive-path": re.compile(r"/content/drive|/MyDrive/"),
    "local-path": re.compile(
        r"/Users/[^/\s\"'\\]+|/home/[a-z_][a-z0-9_-]*/|[A-Za-z]:\\\\Users\\\\"
    ),
    "aws-key": re.compile(_START + r"AKIA[0-9A-Z]{16}" + _END),
    "google-api-key": re.compile(_START + r"AIza[0-9A-Za-z_-]{35}"),
    "github-token": re.compile(
        _START + r"(?:gh[pousr]_[A-Za-z0-9]{36,}" + _END + r"|github_pat_[A-Za-z0-9_]{20,})"
    ),
    # scikit-learn の表示（HTML）の CSS 名（sk-toggleable__label-arrow など）は除く。
    "api-key": re.compile(
        _START + r"sk-(?!(?:container|estimator|toggleable)[a-z_-]*[0-9]{0,3}(?![A-Za-z0-9_-]))"
        r"[A-Za-z0-9_-]{20,}"
    ),
    "slack-token": re.compile(_START + r"xox[baprs]-[A-Za-z0-9-]{10,}"),
    "private-key": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    "kaggle-key": re.compile(r"\"key\"\s*:\s*\"[0-9a-f]{32}\""),
    # Colab が実行の記録に残す、実行した人の情報。
    "colab-user": re.compile(r"\"(?:userId|photoUrl|displayName)\""),
}

# 画像の本体（base64）は、長い 1 行になる。偶然の一致を避けるため、調べる前に除く。
_BLOB = re.compile(r"(?:[A-Za-z0-9+/=]|\\n){200,}")


def scan(text: str, allow: list[str] | None = None) -> list[tuple[str, int]]:
    """(規則名, 行番号) の一覧を返す。allow に入れた規則名は無視する。"""
    skip = set(allow or [])
    body = _BLOB.sub("", text)
    found: list[tuple[str, int]] = []
    for lineno, line in enumerate(body.splitlines(), start=1):
        for name, pattern in RULES.items():
            if name not in skip and pattern.search(line):
                found.append((name, lineno))
    return found


def _texts(value, key: str = "") -> Iterator[str]:
    """セルの中の文字列を、ページに出るときの形で取り出す（行の一覧はつなぎ、文字の色の指定は除く）。"""
    if isinstance(value, str):
        yield _plain(value)
    elif isinstance(value, dict):
        for k, v in value.items():
            yield from _texts(v, k)
    elif isinstance(value, list):
        if all(isinstance(v, str) for v in value):
            yield _plain(("\n" if key == "traceback" else "").join(value))
        else:
            for v in value:
                yield from _texts(v)


def scan_notebook(text: str, allow: list[str] | None = None) -> list[tuple[str, int | str]]:
    """.ipynb を調べて、(規則名, 場所) の一覧を返す。

    場所は、ファイルのままで見つけたら行番号、セルの中で見つけたら「セル n」（先頭のセルが 1）。
    ファイルのままだと、引用符や改行が \\" や \\n になっていて見つからない鍵がある。
    そのため、JSON から戻した文字列でも調べる。
    """
    found: list[tuple[str, int | str]] = list(scan(text, allow))
    try:
        nb = json.loads(text)
    except json.JSONDecodeError as e:
        return [*found, ("invalid-json", e.lineno)]
    parts = [(f"セル {i}", cell) for i, cell in enumerate(nb.get("cells", []), start=1)]
    parts.append(("セルの外", {k: v for k, v in nb.items() if k != "cells"}))
    for place, part in parts:
        names = {name for t in _texts(part) for name, _ in scan(t, allow)}
        found += [(name, place) for name in RULES if name in names]
    return found
