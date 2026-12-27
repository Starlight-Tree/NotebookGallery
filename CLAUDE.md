# CLAUDE.md

Rules for AI agents working on NotebookGallery: a static portfolio site that shows notebooks from competitions and courses (Kaggle, Nishika, Learn, ...) with their outputs.

- Published on GitHub Pages: <https://starlight-tree.github.io/NotebookGallery/>. A push to `main` publishes it through `.github/workflows/pages.yml` ([docs/deployment.md](docs/deployment.md)).
- The app version with login was removed. Do not add it back.

## Layout

- `notebooks/`: `.ipynb` files with outputs, tracked in Git. A file placed here appears in the list.
  - Download them from Colab. Never use Colab's 「GitHub にコピーを保存」: it reaches the public repository before `check`.
  - A `.jpg` with the same name (e.g. `vegetable-price.jpg`; about 640px wide, 100KB or less) becomes the card image. Without it, the first output figure is used.
- `notebooks.yml`: site title, `repo`, and per notebook the platform, method, `task`, and competition link. An unlisted notebook still appears (last, by name).
  - `task` is the kind of problem, written as an English heading (Classification, Regression, Clustering, ...). Time-series forecasting is Regression.
  - Headings follow the order in `tasks:`, then unlisted kinds, then "Other" for notebooks without `task`.
- List page: under each `task` heading, 3 cards per row at 900px or wider (narrower widths wrap). Rows with 4 or more cards loop endlessly with left/right arrows and swipe (`gallery/static/list.js`). Titles are one line, cut with "…", shown in full on hover.
- `gallery/`: the build. `build.py` (rendering), `check.py` (pre-publish check), `templates/`, `static/`.
- `dist/`: build output. Not in Git.

## Commands

Run inside the dev container.

| Command | What it does |
|---|---|
| `python -m gallery check` | Fails if a notebook holds strings that must not be published (emails, Drive paths, keys, Colab user info) |
| `python -m gallery build` | Runs `check`, then builds `dist/` |
| `python -m http.server 8000 -d dist` | Preview (from the host: http://127.0.0.1:8000) |
| `pytest` / `ruff check .` / `ruff format --check .` | Tests, lint, format check |
| `python scripts/import_script.py notebooks/x.ipynb < original.py` | Turns a Colab `.py` into an `.ipynb` without outputs |

## Rules

- Never add or redistribute competition or course data (CSV etc.); only link to the competition. `.gitignore` excludes it.
- Pass `check` before adding a notebook. It never prints the matched values. On a hit, fix the notebook.
- Show outputs only. No scores or ranks. Do not add descriptions, tabs, or buttons; the only exception is the left/right arrows on list rows.
- Colors follow DocuNavi (variables in `gallery/static/style.css`).
- `gallery/static/icon.svg` is the favicon and the header logo, shared by all apps. Keep it identical (`cmp`).
- Notebook pages follow the look and structure of Colab cells: `[n]` on the left, input and output in one frame, and two round buttons at the top right (download of the checked original in `dist/<slug>/`, and Colab).
- The browser tab title is always `NotebookGallery`.
- No `Co-Authored-By` line in commits.
- Every push needs its own approval: a push to `main` publishes immediately.

## Card images

- `vegetable-price.jpg`: generated with FLUX.1-schnell (Apache-2.0); not reproduced material.
- `titanic.jpg`, `digit-recognizer.jpg`, `palmer-penguins.jpg`: cropped from the header images of the owner's own note articles.
- `automated-machine-learning.jpg`: generated with Gemini (gemini-3.1-flash-image).
- `grid-search.jpg`, `cifar10-vgg16-transfer-learning.jpg`, `l1-l2-regularization.jpg`, `gcn.jpg`: generated with gemini-3.1-flash-lite-image on Vertex AI at 21:9, cropped to 768×288. `kmeans.jpg`: same model.
- Prompts (about 5 yen per image): keywords alone fit the notebook better than detailed instructions. Write "in-plane rotation" for orientation on screen ("tilt" is read as 3D tilt). "flat top-down view" removes depth and blur.

## Languages

- `CLAUDE.md` files: English, under 150 lines each.
