"""動作確認用のサンプル notebooks/sample-digits.ipynb を、実際に実行して出力つきで作る。

scikit-learn に同梱の小さなデータだけを使う（ネットワーク不要）。
使い方: python scripts/make_sample.py
"""

from pathlib import Path

import nbformat
from nbclient import NotebookClient

CELLS = [
    (
        "md",
        "# サンプル：手書き数字の分類\n\nscikit-learn に同梱の 8×8 の手書き数字で、このサイトの表示を確かめるためのノートブックです。",
    ),
    ("md", "## データ"),
    (
        "code",
        """import matplotlib.pyplot as plt
import pandas as pd
from sklearn.datasets import load_digits
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score
from sklearn.model_selection import train_test_split

digits = load_digits()
print(digits.images.shape)""",
    ),
    (
        "code",
        """fig, axes = plt.subplots(2, 5, figsize=(8, 3.4))
for ax, img, label in zip(axes.ravel(), digits.images, digits.target):
    ax.imshow(img, cmap="gray_r")
    ax.set_title(label)
    ax.axis("off")
plt.show()""",
    ),
    ("md", "## モデル構築"),
    (
        "code",
        """X_tr, X_te, y_tr, y_te = train_test_split(
    digits.data, digits.target, test_size=0.25, random_state=0
)
model = RandomForestClassifier(n_estimators=100, random_state=0).fit(X_tr, y_tr)
accuracy_score(y_te, model.predict(X_te))""",
    ),
    ("md", "## 効いた画素"),
    (
        "code",
        """top = pd.Series(model.feature_importances_, name="importance").nlargest(5).round(3)
top.to_frame()""",
    ),
]


def main() -> None:
    nb = nbformat.v4.new_notebook()
    nb.metadata["kernelspec"] = {
        "name": "python3",
        "display_name": "Python 3",
        "language": "python",
    }
    for kind, src in CELLS:
        make = nbformat.v4.new_markdown_cell if kind == "md" else nbformat.v4.new_code_cell
        nb.cells.append(make(src))
    NotebookClient(nb, kernel_name="python3", timeout=120, record_timing=False).execute()
    target = Path(__file__).resolve().parent.parent / "notebooks" / "sample-digits.ipynb"
    nbformat.write(nb, target)
    print(f"wrote {target}")


if __name__ == "__main__":
    main()
