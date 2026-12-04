"""公開前の確認。ノートブックに、公開してはいけない文字列が入っていないかを調べる。

見つけた値そのものは表示しない。規則の名前と行番号だけを返す。
"""

from __future__ import annotations

import re

RULES: dict[str, re.Pattern[str]] = {
    "email": re.compile(
        r"[A-Za-z0-9._%+-]+@(?!example\.)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}"
    ),
    "drive-path": re.compile(r"/content/drive|/MyDrive/"),
    "local-path": re.compile(
        r"/Users/[^/\s\"'\\]+|/home/[a-z_][a-z0-9_-]*/|[A-Za-z]:\\\\Users\\\\"
    ),
    "aws-key": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    "google-api-key": re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b"),
    "github-token": re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}"),
    "api-key": re.compile(r"\bsk-[A-Za-z0-9_-]{20,}"),
    "slack-token": re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}"),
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
