# NotebookGallery

English | [日本語](README.ja.md)

A small static portfolio site that shows my notebooks from competitions (Kaggle, Nishika) and course assignments together with their outputs. It is built from executed `.ipynb` files with Python (Jinja2, nbformat, Pygments). Each page follows the look and structure of a Colab notebook and has buttons to open it in Colab and to download it. Only the outputs are shown: no scores, no rankings, and no competition or course data.

**[Live demo](https://starlight-tree.github.io/NotebookGallery/)** (GitHub Pages)

| List |
|---|
| <a href="docs/screenshots/01-list.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/01-list-dark.jpg"><img alt="Notebook list: one row of cards per task type, three at a time, each row scrolls sideways" src="docs/screenshots/01-list.jpg"></picture></a> |

| Notebook page | Outputs |
|---|---|
| <a href="docs/screenshots/03-notebook.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/03-notebook-dark.jpg"><img alt="Notebook page with the download and Colab buttons and the first cells" src="docs/screenshots/03-notebook.jpg"></picture></a> | <a href="docs/screenshots/04-outputs.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/04-outputs-dark.jpg"><img alt="A cell whose output is a plot, with the cells around it" src="docs/screenshots/04-outputs.jpg"></picture></a> |

## Features

- **Notebooks as pages:** every `.ipynb` in `notebooks/` becomes a page with Colab-like cells: the execution count on the left, the code and its outputs in one box, highlighted code, tables, plots and text.
- **List:** one row of cards per task type. A card shows the `.jpg` named after its notebook, or the notebook's first figure when there is none.
- **Buttons:** open the notebook in Colab, or download the original `.ipynb` (the one that passed the check below).
- **Safe outputs:** HTML outputs are sanitized with nh3; outputs that contain scripts (for example LIME) are shown in a sandboxed iframe. For Colab tables, only the table itself is taken out and shown.
- **Cell tags:** `hide-cell`, `hide-input` and `hide-output` hide a cell, its code or its output.
- **Check before publishing:** `python -m gallery check` runs before every build and stops it when a notebook contains an email address, a Drive path, a key or Colab user details. A false positive is allowed per notebook with `allow:` in `notebooks.yml`.
- **No competition or course data:** CSV files are not included or redistributed (`.gitignore` excludes them); a competition notebook links to its competition page instead.

## Development approach

**AI-assisted development under written rules, with a check that runs before anything is published.**

- **Rules for the AI:** [CLAUDE.md](CLAUDE.md) says what must never be added (competition or course data, scores) and that every push needs approval, because a push publishes the site.
- **Check before publishing:** `python -m gallery check` runs before every build and stops it when a notebook contains something that must not be published (listed under Features).
- **Verification:** `pytest` and `ruff` in the dev container; GitHub Actions runs the tests and the build on every push.

## Quick start

```bash
python -m gallery build                 # check, then build into dist/
python -m http.server 8000 -d dist      # preview
```

Open <http://127.0.0.1:8000>.

To add a notebook, download the executed `.ipynb` from Colab, put it into `notebooks/`, and run `python -m gallery check` before you push. Do not use "Save a copy in GitHub" in Colab: it commits to this public repository before the check runs.

## How it works

```mermaid
flowchart LR
    N["notebooks/*.ipynb<br/>(with outputs)"] --> K["gallery check<br/>(keys, emails,<br/>Drive paths)"]
    K --> B["gallery build<br/>(Jinja2, nbformat,<br/>Pygments, nh3)"]
    Y["notebooks.yml"] --> B
    B --> D["dist/<br/>(static HTML,<br/>figures, .ipynb)"]
```

Every build starts with the check and stops if it finds something that must not be published. The build then turns each notebook into a page and copies the checked `.ipynb` into `dist/` for the download button.

## Architecture

### Local

`python -m gallery build` writes `dist/`, and `python -m http.server` serves it. There is no server code.

### Production (GitHub Pages)

```mermaid
flowchart LR
    P["push to main"] --> A["GitHub Actions<br/>(pytest, gallery build)"]
    A -- "dist/" --> G["GitHub Pages"]
    BR[Browser] --> G
```

[pages.yml](.github/workflows/pages.yml) tests, builds and publishes the site on every push to `main`.

## Documentation

The documents are in Japanese.

### Start here

| Document | Contents |
|---|---|
| [notebooks.yml](notebooks.yml) | Site title, the repository used for the "Open in Colab" link, and the platform, method, task type and competition link of each notebook |

### Design

| Document | Contents |
|---|---|
| [docs/deployment.md](docs/deployment.md) | Publishing setup (GitHub Pages) |
| [CLAUDE.md](CLAUDE.md) | Rules for AI coding agents |

## About this repository

A personal project published as a portfolio, built in December 2026. The notebooks are my own work for Kaggle and Nishika competitions and for course assignments. It contains no secrets and no competition or course data. Pattern-based secret checks are not a complete guarantee.

## License

[MIT](LICENSE)
