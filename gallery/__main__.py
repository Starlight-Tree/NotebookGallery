"""python -m gallery build|check"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .build import CheckFailed, build, check, load_config


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="gallery")
    sub = parser.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build", help="静的サイトを dist/ に作る（先に check を行う）")
    b.add_argument("--out", default="dist")
    sub.add_parser("check", help="公開してはいけない文字列が無いか調べる")
    args = parser.parse_args(argv)
    root = Path.cwd()

    try:
        if args.cmd == "check":
            problems = check(load_config(root))
            if problems:
                raise CheckFailed(problems)
            print("OK: 問題は見つかりませんでした。")
        else:
            slugs = build(root, root / args.out)
            print(f"OK: {len(slugs)} 件のノートブックを {args.out}/ に作りました。")
    except CheckFailed as e:
        print("公開前の確認で見つかりました（値は表示しません）:", file=sys.stderr)
        for line in e.problems:
            print(f"  {line}", file=sys.stderr)
        print(
            "ノートブックを直すか、notebooks.yml の allow に規則名を書いてください。",
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
