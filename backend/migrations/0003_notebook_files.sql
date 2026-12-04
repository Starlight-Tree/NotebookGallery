-- ノートブックのファイル（原本・描画した本文・図）を DB に置く。ストレージ（フォルダー・R2）は、あとで差し替えられる形（名前で引く）にしてある。
-- 0001 の original_key / rendered_key（ストレージのキー）は、使わないことにした（まだどこにも配備していないので、外す）。

CREATE TABLE notebook_files (
    notebook_id  BIGINT NOT NULL REFERENCES notebooks (id) ON DELETE CASCADE,
    -- original.ipynb（原本）・article.html（描画した本文）・01.png などの図
    name         TEXT   NOT NULL,
    content_type TEXT   NOT NULL,
    data         BYTEA  NOT NULL,
    PRIMARY KEY (notebook_id, name)
);

ALTER TABLE notebooks
    DROP COLUMN original_key,
    DROP COLUMN rendered_key,
    -- 一覧のプレビューに使う、最初の図の名前（無ければ空）
    ADD COLUMN preview    TEXT    NOT NULL DEFAULT '',
    ADD COLUMN cells      INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN size_bytes BIGINT  NOT NULL DEFAULT 0;
