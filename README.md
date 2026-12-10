# NotebookGallery

English | [日本語](README.ja.md)

A small static portfolio site that shows my notebooks from competitions (Kaggle, Nishika) and a course assignment together with their outputs. It is built from executed `.ipynb` files with Python (Jinja2, nbformat, Pygments). Each page follows the look and structure of a Colab notebook and has buttons to open it in Colab and to download it. Only the outputs are shown: no scores, no rankings, and no competition or course data.

**[Live demo](https://starlight-tree.github.io/NotebookGallery/)** (GitHub Pages)

| List |
|---|
| <a href="docs/screenshots/01-list.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/01-list-dark.jpg"><img alt="Notebook list: one row of cards per task type, three at a time, each row scrolls sideways" src="docs/screenshots/01-list.jpg"></picture></a> |

| Notebook page | Outputs |
|---|---|
| <a href="docs/screenshots/03-notebook.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/03-notebook-dark.jpg"><img alt="Notebook page with the download and Colab buttons and the first cells" src="docs/screenshots/03-notebook.jpg"></picture></a> | <a href="docs/screenshots/04-outputs.jpg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/04-outputs-dark.jpg"><img alt="A cell whose output is a plot, with the cells around it" src="docs/screenshots/04-outputs.jpg"></picture></a> |

## Features

- **Notebooks as pages:** every `.ipynb` in `notebooks/` becomes a page with Colab-like cells: the execution count on the left, the code and its outputs in one box, highlighted code, tables, plots and text.
- **List:** cards with the first figure of each notebook.
- **Buttons:** open the notebook in Colab, or download the original `.ipynb` (the one that passed the check below).
- **Header and dark mode:** with a mouse, the header hides until the pointer reaches the top edge. Dark mode follows the OS setting, with a button in the header.
- **Safe outputs:** HTML outputs are sanitized with nh3; outputs that contain scripts (for example LIME) are shown in a sandboxed iframe.
- **Cell tags:** `hide-cell`, `hide-input` and `hide-output` hide a cell, its code or its output.
- **Check before publishing:** `python -m gallery check` runs before every build and stops it when a notebook contains an email address, a Drive path, a key or Colab user details. A false positive is allowed per notebook with `allow:` in `notebooks.yml`.
- **No competition or course data:** CSV files are not included or redistributed (`.gitignore` excludes them); a competition notebook links to its competition page instead.

## Quick start

```bash
python -m gallery build                 # check, then build into dist/
python -m http.server 8000 -d dist      # preview
```

- Site: <http://127.0.0.1:8000>.
- To add a notebook, put the executed `.ipynb` into `notebooks/` (in Colab, "Save a copy in GitHub" does it). It appears in the list. `notebooks.yml` is optional: site title, the repository used for the "Open in Colab" link, and the platform, method, task type (the list's section headings) and competition link of each notebook.
- `python scripts/import_script.py notebooks/x.ipynb < source.py` turns a Colab `.py` export into a notebook without outputs.

Tests: in the dev container (`.devcontainer/`), run `pytest` and `ruff check . && ruff format --check .`.

## Architecture

### Local

```mermaid
flowchart LR
    N["notebooks/*.ipynb<br/>(with outputs)"] --> K["gallery check<br/>(secrets, emails, Drive paths)"]
    K --> B["gallery build<br/>(Jinja2, nbformat, Pygments, nh3)"]
    Y["notebooks.yml"] --> B
    B --> D["dist/<br/>(static HTML, figures, .ipynb)"]
    D --> P["http.server :8000"]
```

`gallery check` runs before every build. The build also copies each checked notebook into `dist/` for the download button.

### Production (GitHub Pages)

```mermaid
flowchart LR
    P["push to main"] --> A["GitHub Actions<br/>(pytest, gallery build)"]
    A -- "dist/" --> G["GitHub Pages"]
    BR[Browser] --> G
    O["old workers.dev URL<br/>(Cloudflare Worker)"] -- "redirect" --> G
```

[pages.yml](.github/workflows/pages.yml) tests, builds and publishes the site on every push to `main`, so there is no server code to run. The old `workers.dev` URL redirects to it ([worker/](worker/)).

## App version (not published)

The repository also contains a version with login: a Go API, a Python renderer (it shares `gallery/render.py` with the static build), a Next.js screen with Better Auth, and Postgres, run with Docker Compose. The live demo is the static site; this version runs locally.

- The public pages look the same as the static site. Notebooks are added by the owner (`docker compose run --rm seed`); there is no upload.
- A logged-in user sees their own notebooks and the check results (the kind and the cell number only, never the values). A notebook with an unapproved finding is shown to no one else.
- Test account (for the demo only; email / password), created by `npm run seed:account`.

  ```text
  demo@example.com
  ```

  ```text
  StarlightDemo2026
  ```

```bash
docker compose run --rm migrate                                  # apply the migrations (starts the database)
docker compose up -d --wait                                      # database, renderer, API and screen (http://localhost:3400)
docker exec notebookgallery-frontend npm run seed:account        # create the test account
docker compose run --rm seed                                     # add the twelve notebooks in notebooks/
```

Design and order of work: [docs/architecture.md](docs/architecture.md) (Japanese).

## Documentation

The documents are in Japanese.

| Document | Contents |
|---|---|
| [notebooks.yml](notebooks.yml) | Site title, the repository for the Colab links, and the platform, method, task type and link of each notebook |
| [CLAUDE.md](CLAUDE.md) | Development conventions (for AI agents) |

## About this repository

A personal project published as a portfolio, built in December 2026. The notebooks are my own work for Kaggle and Nishika competitions and for a course assignment. It contains no secrets and no competition or course data. Pattern-based secret checks are not a complete guarantee.

## License

[MIT](LICENSE)
