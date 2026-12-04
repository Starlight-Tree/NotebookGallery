"""Colab の .py（空行でセルが分かれる形式）を、出力なしの .ipynb に変える。

使い方: python scripts/import_script.py notebooks/titanic.ipynb < "元のファイル.py"

- 空行で区切った塊を、1 つのコードセルにする。
- 塊の先頭にある「# 見出し」の行は、Markdown の見出しにする。
  ファイルの先頭の見出しは題（H1）。丸括弧だけの行（例: 「(Kaggle Competitions)」）は捨てる。
- 出力は付かない。Colab で実行して書き出し直したら、そのファイルで置き換える。
"""

import re
import sys
from pathlib import Path

import nbformat
from nbformat.v4 import new_code_cell, new_markdown_cell, new_notebook


def convert(text: str):
    nb = new_notebook()
    nb.metadata["kernelspec"] = {
        "name": "python3",
        "display_name": "Python 3",
        "language": "python",
    }
    blocks = re.split(r"\n[ \t]*\n", text.replace("\r\n", "\n").strip("\n"))
    for i, block in enumerate(b for b in blocks if b.strip()):
        lines = block.split("\n")
        head = []
        while lines and lines[0].startswith("# "):
            head.append(lines.pop(0)[2:].strip())
        if i == 0:
            head = [h for h in head if not re.fullmatch(r"\(.*\)", h)]
            head = [f"# {head[0]}"] + head[1:] if head else head
        else:
            head = [f"## {h}" for h in head]
        if head:
            nb.cells.append(new_markdown_cell("\n\n".join(head)))
        code = "\n".join(lines).rstrip()
        if code:
            nb.cells.append(new_code_cell(code))
    return nb


def main() -> None:
    target = Path(sys.argv[1])
    nbformat.write(convert(sys.stdin.read()), target)
    print(f"wrote {target}")


if __name__ == "__main__":
    main()
