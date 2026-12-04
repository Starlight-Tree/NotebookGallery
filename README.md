# NotebookGallery

English | [日本語](README.ja.md)

A small static site that shows my competition notebooks (Kaggle, Nishika) together with their outputs. Drop an executed `.ipynb` into `notebooks/` and it appears in the list. Each page follows the look and structure of a Colab notebook, with a button to open it in Colab and one to download the notebook.

**[Live demo](https://notebookgallery.starlight-tree.workers.dev)** (Cloudflare Workers, static assets)

## How it works

- `notebooks/` holds executed notebooks (outputs included). A notebook can be saved here straight from Colab ("Save a copy in GitHub").
- `notebooks.yml` is optional: site title, the repository used for the "Open in Colab" link, and per-notebook type, method and competition link. A notebook that is not listed still appears, after the listed ones.
- `python -m gallery build` renders the pages into `dist/` (Python, Jinja2, nbformat, Pygments). HTML outputs are sanitized with nh3; outputs that contain scripts (for example LIME) are shown in a sandboxed iframe.
- Cell tags `hide-cell`, `hide-input` and `hide-output` hide a cell, its code or its output.
- Only outputs are shown: no scores, no rankings.

## Public-safety check

`python -m gallery check` runs before every build and stops it when a notebook contains something that must not be published: email addresses, Drive paths, keys or Colab user details. A false positive is allowed per notebook with `allow:` in `notebooks.yml`.

Competition data (CSV files and the like) is not included or redistributed; `.gitignore` excludes it, and each page links to the competition instead.

## Development

Everything runs in the dev container (`.devcontainer/`).

```bash
python -m gallery build                 # check, then build into dist/
python -m http.server 8000 -d dist      # preview at http://127.0.0.1:8000
pytest
ruff check . && ruff format --check .
python scripts/import_script.py notebooks/x.ipynb < source.py   # turn a Colab .py export into a notebook without outputs
```

## Deployment

`wrangler.jsonc` serves `dist/` as Cloudflare static assets. Build first, then run `npx wrangler deploy`.

## License

[MIT](LICENSE)
