import base64
from pathlib import Path

import nbformat
import pytest
from nbformat.v4 import new_code_cell, new_markdown_cell, new_notebook, new_output

from gallery.build import CheckFailed, build, group_cards
from gallery.check import scan, scan_notebook
from scripts.import_script import convert

PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="


def write_notebook(root: Path, name: str, cells) -> None:
    nb = new_notebook()
    nb.cells = cells
    (root / "notebooks" / name).write_text(nbformat.writes(nb), "utf-8")


def project(tmp_path: Path, cells, yml: str = "") -> Path:
    (tmp_path / "notebooks").mkdir()
    write_notebook(tmp_path, "demo.ipynb", cells)
    if yml:
        (tmp_path / "notebooks.yml").write_text(yml, "utf-8")
    return tmp_path


def page(root: Path, name: str = "demo/index.html") -> str:
    return (root / "dist" / name).read_text("utf-8")


# ---- check ----


def test_scan_reports_rule_and_line_but_not_the_value():
    found = scan('{\n"a": "taro@gmail.com"\n}')
    assert found == [("email", 2)]
    assert "taro" not in repr(found)


def test_scan_ignores_image_blob_and_honours_allow():
    blob = '"image/png": "iVBOR' + "A" * 50 + "AKIA" + "B" * 16 + "C" * 300 + '"'
    assert scan(blob) == []
    assert scan("mail me: a@b.example.org") == [("email", 1)]
    assert scan("mail me: a@b.example.org", allow=["email"]) == []


@pytest.mark.parametrize(
    "text, rule",
    [
        ("/content/drive/MyDrive/x.csv", "drive-path"),
        ("path /Users/taro/work", "local-path"),
        ("AKIA" + "A" * 16, "aws-key"),
        ('k="AIza' + "x" * 34 + '-"', "google-api-key"),  # 末尾が記号でも見つける
        ("AIza" + "x" * 34 + "-more", "google-api-key"),
        ('"displayName": "Taro"', "colab-user"),
        ("-----BEGIN RSA PRIVATE KEY-----", "private-key"),
    ],
)
def test_scan_rules(text, rule):
    assert rule in [r for r, _ in scan(text)]


def test_api_key_rule_skips_scikit_learn_css_names_only():
    css = "label.sk-toggleable__label-arrow:before #sk-container-id-1 .sk-estimator-doc-link-fitted"
    assert scan(css) == []
    for body in (
        "proj-" + "Fake0" * 6,
        "ant-api03-" + "Fake0" * 6,
        "fake" * 8,
        "toggleable" + "Fake0" * 6,
    ):
        assert scan(f"{css} k='sk-{body}'") == [("api-key", 1)]


# 鍵の形の値は、作り物と分かる文字を、その場でつないで作る（鍵の形の文字列をファイルに書かない）。
FAKE_KAGGLE = '{"username":"me","key":"' + "0123abcd" * 4 + '"}'
FAKE_AWS = "AKIA" + "FAKE" * 4


@pytest.mark.parametrize(
    "cell, rule",
    [
        (new_code_cell(f"!echo '{FAKE_KAGGLE}' > ~/.kaggle/kaggle.json"), "kaggle-key"),
        (new_code_cell(f"if x:\n\tkey = 1\n\t{FAKE_AWS}"), "aws-key"),
        (new_markdown_cell(f"キーは{FAKE_AWS}です"), "aws-key"),
        (
            new_code_cell(
                "files.upload()",
                outputs=[
                    new_output(
                        "execute_result",
                        data={"text/plain": f"{{'kaggle.json': b'{FAKE_KAGGLE}'}}"},
                    )
                ],
            ),
            "kaggle-key",
        ),
        (
            new_code_cell(
                "f()",
                outputs=[
                    new_output(
                        "error",
                        ename="E",
                        evalue="",
                        traceback=[
                            "-----",
                            f'k = \x1b[33m"\x1b[39m\x1b[33m{FAKE_AWS}\x1b[39m\x1b[33m"',
                        ],
                    )
                ],
            ),
            "aws-key",
        ),
    ],
)
def test_check_reads_cells_as_shown_not_as_escaped_json(cell, rule):
    nb = new_notebook()
    nb.cells = [new_markdown_cell("# ok"), cell]
    found = scan_notebook(nbformat.writes(nb))
    assert (rule, "セル 2") in found
    assert scan_notebook(nbformat.writes(nb), allow=[rule]) == []


def test_check_still_finds_what_only_the_raw_file_shows():
    nb = new_notebook()
    cell = new_code_cell("1")
    cell.metadata["executionInfo"] = {"user": {"displayName": "Taro"}}
    nb.cells = [cell]
    text = nbformat.writes(nb)
    line = next(i for i, x in enumerate(text.splitlines(), 1) if "displayName" in x)
    assert scan_notebook(text) == [("colab-user", line)]


def test_check_reports_a_file_it_cannot_read():
    assert [r for r, _ in scan_notebook("{")] == ["invalid-json"]


# ---- build ----


def test_build_renders_markdown_code_and_labels(tmp_path):
    root = project(
        tmp_path,
        [
            new_markdown_cell("# Title\n\n## 見出し\n\n本文"),
            new_code_cell(
                "import os\nx = 1\nx",
                execution_count=1,
                outputs=[new_output("execute_result", data={"text/plain": "1"}, execution_count=1)],
            ),
        ],
    )
    assert build(root, root / "dist") == ["demo"]
    html = page(root)
    assert '<h1 class="page">Title</h1>' in html
    assert "<h2>見出し</h2>" in html and "<h1>" not in html.split("<article")[1]
    assert '<div class="lab">[1]</div>' in html and 'class="outs"' in html
    assert '<span class="kn">import</span>' in html
    index = page(root, "index.html")
    assert 'class="theme"' in index and 'class="theme"' in page(root)
    assert '<h1 class="visually-hidden">' in index  # 見出しは、読み上げ用に残す
    assert 'href="demo/"' in index and 'class="cards"' in index
    assert 'class="list"' not in index and 'class="views"' not in index  # 表への切り替えは無い


def test_image_output_is_saved_and_used_as_card_preview(tmp_path):
    root = project(
        tmp_path,
        [new_code_cell("plot()", outputs=[new_output("display_data", data={"image/png": PNG})])],
    )
    build(root, root / "dist")
    assert (root / "dist" / "assets" / "demo" / "01.png").exists()
    assert 'src="../assets/demo/01.png"' in page(root)
    assert 'src="assets/demo/01.png"' in page(root, "index.html")


def test_images_pasted_into_markdown_are_saved(tmp_path):
    cell = new_markdown_cell(
        f"![貼った図](data:image/png;base64,{PNG})\n\n![添付](attachment:my%20image.png)\n\n"
        f'<img src="data:image/png;base64,{PNG}" width="300">'
    )
    cell["attachments"] = {"my image.png": {"image/png": PNG}}
    plot = new_code_cell("plot()", outputs=[new_output("display_data", data={"image/png": PNG})])
    root = project(tmp_path, [cell, plot])
    build(root, root / "dist")
    html = page(root)
    for n in ("01", "02", "03"):
        saved = root / "dist" / "assets" / "demo" / f"pasted-{n}.png"
        assert saved.read_bytes() == base64.b64decode(PNG)
        assert f'src="../assets/demo/pasted-{n}.png"' in html
    assert 'alt="貼った図"' in html and 'width="300"' in html
    assert 'src="assets/demo/01.png"' in page(root, "index.html")  # カードは、今までどおり出力の図


def test_pasted_images_of_other_types_or_too_large_are_left_out(tmp_path, monkeypatch, capsys):
    svg = base64.b64encode(b"<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>").decode()
    big = base64.b64encode(base64.b64decode(PNG) + b"0" * 1000).decode()
    cells = [
        new_markdown_cell(f'<img src="data:image/svg+xml;base64,{svg}">'),
        new_markdown_cell(f"![名前だけ png](data:image/png;base64,{svg})"),
        new_markdown_cell("![無い](attachment:none.png)"),
        new_markdown_cell(f"![大きい](data:image/png;base64,{big})"),
    ]
    root = project(tmp_path, cells)
    monkeypatch.setattr("gallery.render.MAX_PASTED", 500)
    build(root, root / "dist")
    assert not (root / "dist" / "assets").exists()
    assert "data:" not in page(root).split("<article")[1]
    assert capsys.readouterr().err.count("demo: 説明のセルの画像") == 4


def test_cover_jpg_next_to_the_notebook_replaces_the_card_preview(tmp_path):
    root = project(
        tmp_path,
        [new_code_cell("plot()", outputs=[new_output("display_data", data={"image/png": PNG})])],
    )
    (root / "notebooks" / "demo.jpg").write_bytes(b"\xff\xd8\xff\xe0jpeg")
    build(root, root / "dist")
    assert (root / "dist" / "assets" / "demo" / "cover.jpg").read_bytes() == b"\xff\xd8\xff\xe0jpeg"
    assert 'src="assets/demo/cover.jpg"' in page(root, "index.html")
    assert 'src="../assets/demo/01.png"' in page(root)  # ページ内の図はそのまま


def test_active_html_is_sandboxed_and_plain_html_is_cleaned(tmp_path):
    root = project(
        tmp_path,
        [
            new_code_cell(
                "a",
                outputs=[
                    new_output(
                        "display_data", data={"text/html": "<div><script>boom()</script></div>"}
                    )
                ],
            ),
            new_code_cell(
                "b",
                outputs=[
                    new_output(
                        "display_data",
                        data={"text/html": "<style>p{}</style><table><tr><td>1</td></tr></table>"},
                    )
                ],
            ),
            new_code_cell(
                "c",
                outputs=[new_output("display_data", data={"text/html": "<b onclick='x()'>t</b>"})],
            ),
        ],
    )
    build(root, root / "dist")
    html = page(root)
    assert 'sandbox="allow-scripts"' in html and "&lt;script&gt;boom()" in html
    assert "<td>1</td>" in html and "<style>" not in html
    assert "allow-same-origin" not in html and "onclick" not in html


def html_output(tmp_path: Path, **data) -> str:
    """HTML の出力 1 つのノートブックをビルドして、そのセルの出力の HTML を返す。"""
    outputs = [new_output("display_data", data={k.replace("_", "/"): v for k, v in data.items()})]
    root = project(tmp_path, [new_code_cell("x", outputs=outputs)])
    build(root, root / "dist")
    return page(root).split('<div class="outs">')[1].split("</article>")[0]


def test_scikit_learn_model_is_shown_as_text(tmp_path):
    out = html_output(
        tmp_path,
        text_html=(
            '<style>#sk-container-id-1 {}</style><div id="sk-container-id-1" class="sk-top-container">'
            '<div class="sk-text-repr-fallback"><pre>PCA()</pre><b>In a Jupyter environment, please rerun</b></div>'
            '<div class="sk-container" hidden><label>PCA</label><pre>PCA()</pre></div></div>'
        ),
        text_plain="PCA()",
    )
    assert '<pre class="out">PCA()</pre>' in out
    assert out.count("PCA") == 1 and "rerun" not in out


def test_colab_table_is_taken_out_of_its_script_and_cleaned(tmp_path):
    out = html_output(
        tmp_path,
        text_html=(
            '<div id="df-1" class="colab-df-container"><div><style scoped>p{}</style>'
            '<table border="1" class="dataframe"><tr><td onclick="x()">7</td></tr></table>'
            "<p>3 rows × 200 columns</p></div>"
            '<div class="colab-df-buttons"><button>Convert</button><script>boom()</script></div></div>'
        ),
    )
    assert "<td>7</td>" in out and "3 rows × 200 columns" in out
    assert (
        "iframe" not in out and "boom" not in out and "onclick" not in out and "Convert" not in out
    )


def test_colab_badge_and_hide_tags(tmp_path):
    hidden = new_code_cell("secret_step()")
    hidden.metadata["tags"] = ["hide-cell"]
    no_input = new_code_cell(
        "quiet()", outputs=[new_output("stream", name="stdout", text="shown\n")]
    )
    no_input.metadata["tags"] = ["hide-input"]
    no_output = new_code_cell(
        "visible_code()", outputs=[new_output("stream", name="stdout", text="dropped\n")]
    )
    no_output.metadata["tags"] = ["hide-output"]
    root = project(
        tmp_path,
        [
            new_markdown_cell(
                '<a href="x"><img src="https://colab.research.google.com/assets/colab-badge.svg"></a>'
            ),
            hidden,
            no_input,
            no_output,
        ],
    )
    build(root, root / "dist")
    html = page(root)
    assert "colab-badge" not in html and "secret_step" not in html and "quiet()" not in html
    assert "shown" in html
    assert "visible_code" in html and "dropped" not in html


BADGE = "https://colab.research.google.com/assets/colab-badge.svg"
BADGE_MD = f"[![Open In Colab]({BADGE})](https://colab.research.google.com/github/a/b.ipynb)"
BADGE_HTML = f'<a href="https://x" target="_parent"><img src="{BADGE}" alt="Open In Colab"/></a>'


@pytest.mark.parametrize(
    "cells",
    [
        [f"# 題 {BADGE_MD}\n\n説明の文"],
        [f"{BADGE_HTML}\n\n# 題\n\n説明の文"],
        [
            f'<div align="center">{BADGE_HTML}</div>',
            "# 題\n\n説明の文",
        ],  # バッジだけのセルは、丸ごと除く
    ],
)
def test_only_the_colab_badge_is_removed_from_a_cell(tmp_path, cells):
    root = project(tmp_path, [new_markdown_cell(c) for c in cells])
    build(root, root / "dist")
    html = page(root)
    assert '<h1 class="page">題</h1>' in html and "<p>説明の文</p>" in html
    assert "colab-badge" not in html and html.count('<div class="md">') == 1
    assert "<h2>題</h2>" in page(root, "index.html")


def test_yml_title_links_and_unlisted_notebooks(tmp_path):
    root = project(
        tmp_path,
        [new_markdown_cell("# From notebook\n\nbody")],
        yml=(
            "repo: me/repo\nnotebooks:\n  - file: demo.ipynb\n    title: From yml\n"
            "    source: Kaggle\n    method: LightGBM\n    link: https://example.com/c\n"
        ),
    )
    write_notebook(root, "other.ipynb", [new_markdown_cell("# Other")])
    assert build(root, root / "dist") == ["demo", "other"]
    html = page(root)
    assert "From yml" in html and "Kaggle · LightGBM" in html
    assert "colab.research.google.com/github/me/repo/blob/main/notebooks/demo.ipynb" in html
    assert "コンペのページ" in html
    assert 'href="demo.ipynb" download' in html  # ダウンロードは原本（check 済み）
    assert (root / "dist" / "demo" / "demo.ipynb").read_text("utf-8") == (
        root / "notebooks" / "demo.ipynb"
    ).read_text("utf-8")
    assert "<h2>From notebook</h2>" in html  # 題が違うときは、本文の見出しを残す
    assert "Other" in page(root, "index.html")
    assert "Kaggle · LightGBM" in page(root, "index.html")  # カードの下の 1 行


def test_build_stops_on_secret_and_writes_nothing(tmp_path):
    root = project(tmp_path, [new_markdown_cell("連絡: taro@gmail.com")])
    with pytest.raises(CheckFailed) as e:
        build(root, root / "dist")
    assert e.value.problems and "taro" not in str(e.value)
    assert not (root / "dist").exists()


def test_output_directory_must_be_inside_the_repo(tmp_path):
    (tmp_path / "repo").mkdir()
    root = project(tmp_path / "repo", [new_markdown_cell("x")])
    with pytest.raises(ValueError):
        build(root, tmp_path / "elsewhere")


def test_build_deletes_only_dist_or_a_folder_it_made(tmp_path):
    root = project(tmp_path, [new_markdown_cell("x")])
    before = (root / "notebooks" / "demo.ipynb").read_bytes()
    for name in ("notebooks", "mine"):
        (root / name).mkdir(exist_ok=True)
        (root / name / "keep.txt").write_text("keep", "utf-8")
        with pytest.raises(ValueError, match="消さない"):
            build(root, root / name)
        assert (root / name / "keep.txt").exists()
    assert (root / "notebooks" / "demo.ipynb").read_bytes() == before

    (root / "dist").mkdir()  # dist は、印が無くても作り直す
    (root / "dist" / "old.html").write_text("old", "utf-8")
    build(root, root / "dist")
    assert not (root / "dist" / "old.html").exists()

    build(root, root / "preview")  # 自分で作ったフォルダは、2 回目も作り直せる
    (root / "preview" / "old.html").write_text("old", "utf-8")
    build(root, root / "preview")
    assert not (root / "preview" / "old.html").exists()


# ---- 一覧の見出し（task） ----


def _cards(*tasks):
    return [
        {"slug": f"n{i}", "title": f"N{i}", "meta": "", "preview": "", "task": t}
        for i, t in enumerate(tasks)
    ]


def test_group_cards_orders_known_then_new_then_other():
    groups = group_cards(
        _cards(
            "Regression",
            "",
            "Classification",
            "Natural Language Processing",
            "Classification",
            "Speech",
        ),
        ["Classification", "Regression", "Clustering"],
    )
    assert [g["name"] for g in groups] == [
        "Classification",
        "Regression",
        "Natural Language Processing",
        "Speech",
        "Other",
    ]
    assert [c["slug"] for c in groups[0]["cards"]] == ["n2", "n4"]  # 種類の中は、元の並び
    assert [c["slug"] for c in groups[-1]["cards"]] == ["n1"]


def test_group_cards_without_any_task_is_one_group_without_heading():
    assert group_cards(_cards("", ""), ["Classification"]) == [
        {"name": "", "cards": _cards("", "")}
    ]
    assert group_cards([], ["Classification"]) == []


def test_index_has_a_heading_per_task(tmp_path):
    root = project(
        tmp_path,
        [new_markdown_cell("# A")],
        yml="tasks: [Classification, Regression]\nnotebooks:\n  - file: demo.ipynb\n    task: Regression\n",
    )
    write_notebook(root, "other.ipynb", [new_markdown_cell("# B")])
    build(root, root / "dist")
    index = page(root, "index.html")
    assert '<h2 class="gh">Regression<span>1</span></h2>' in index
    assert '<h2 class="gh">Other<span>1</span></h2>' in index  # yml に task が無いもの
    assert "<h3>A</h3>" in index and "<h2>A</h2>" not in index  # 見出しの下のカードは 1 段下げる
    assert index.index("Regression") < index.index("Other")
    plain = project_plain(tmp_path / "plain")
    assert 'class="gh"' not in plain and "<h2>A</h2>" in plain  # task が無ければ、見出しなし


def project_plain(path: Path) -> str:
    path.mkdir()
    root = project(path, [new_markdown_cell("# A")])
    build(root, root / "dist")
    return page(root, "index.html")


def _notebooks(root: Path, n: int, task: str) -> None:
    yml = f"tasks: [{task}]\nnotebooks:\n"
    for i in range(n):
        write_notebook(root, f"n{i}.ipynb", [new_markdown_cell(f"# N{i}")])
        yml += f"  - file: n{i}.ipynb\n    task: {task}\n"
    (root / "notebooks.yml").write_text(yml, "utf-8")


def test_a_row_of_four_or_more_loops_and_three_or_fewer_stays_still(tmp_path):
    root = project(tmp_path, [new_markdown_cell("# Demo")])
    (root / "notebooks" / "demo.ipynb").unlink()
    _notebooks(root, 4, "Classification")
    build(root, root / "dist")
    index = page(root, "index.html")
    assert (
        'class="rail loop"' in index and 'class="nav prev"' in index and 'class="nav next"' in index
    )
    assert '<script src="list.js" defer></script>' in index
    assert (root / "dist" / "list.js").exists()
    # 見出しは押せる（全展開）。押す前は閉じている
    assert 'class="gt" aria-expanded="false">Classification<span>4</span>' in index

    (tmp_path / "three").mkdir()
    root3 = project(tmp_path / "three", [new_markdown_cell("# Demo")])
    (root3 / "notebooks" / "demo.ipynb").unlink()
    _notebooks(root3, 3, "Regression")
    build(root3, root3 / "dist")
    index3 = page(root3, "index.html")
    assert (
        'class="rail"' in index3 and 'class="rail loop"' not in index3 and "nav prev" not in index3
    )
    assert 'class="gt"' not in index3 and '<h2 class="gh">Regression<span>3</span></h2>' in index3


# ---- scripts/import_script.py ----


COLAB_PY = '''# -*- coding: utf-8 -*-
"""demo.ipynb

Automatically generated by Colab.

Original file is located at
    https://colab.research.google.com/drive/xxxx

# 題

説明の 1 段落目

説明の 2 段落目
"""

!pip install lime

"""## 読み込み"""

def f(x):
    y = x + 1

    return y

if f(1) > 1:
    print("a")

else:
    print("b")

sql = """
select 1

from t
"""

# 予測
f(2)
'''


def test_import_script_reads_a_colab_export():
    cells = [(c.cell_type, c.source) for c in convert(COLAB_PY).cells]
    assert cells == [
        ("markdown", "# 題\n\n説明の 1 段落目\n\n説明の 2 段落目"),
        ("code", "!pip install lime"),
        ("markdown", "## 読み込み"),
        ("code", "def f(x):\n    y = x + 1\n\n    return y"),
        ("code", 'if f(1) > 1:\n    print("a")\n\nelse:\n    print("b")'),
        ("code", 'sql = """\nselect 1\n\nfrom t\n"""'),
        ("markdown", "## 予測"),
        ("code", "f(2)"),
    ]


def test_import_script_takes_the_title_from_the_first_comment():
    head = COLAB_PY[: COLAB_PY.index("# 題")] + '"""\n\n'
    for prefix in ("", head):
        cells = convert(prefix + "# タイタニック\n# (Kaggle Competitions)\nimport os\n").cells
        assert [c.source for c in cells] == ["# タイタニック", "import os"]
