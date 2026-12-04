-- ノートブックとその検査結果。ログイン（Better Auth）の表は auth_ で始まり、画面のサーバーが作る。owner_id はその auth_user.id（文字列）。
-- 所有者の確認は API が毎回 SQL で行う（他人のものは 404）。

CREATE TABLE notebooks (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id        TEXT        NOT NULL,
    slug            TEXT        NOT NULL UNIQUE,
    title           TEXT        NOT NULL,
    platform        TEXT        NOT NULL DEFAULT '',
    method          TEXT        NOT NULL DEFAULT '',
    competition_url TEXT        NOT NULL DEFAULT '',
    -- 「Colab で開く」に使う GitHub のパス（例: owner/repo/blob/main/x.ipynb）。空なら、ボタンを出さない
    colab_path      TEXT        NOT NULL DEFAULT '',
    visibility      TEXT        NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
    status          TEXT        NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'checked', 'rendered')),
    original_key    TEXT        NOT NULL,
    rendered_key    TEXT        NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- 描画が済んでいないものは、公開できない
    CONSTRAINT notebooks_public_needs_render CHECK (visibility = 'private' OR status = 'rendered')
);

CREATE INDEX notebooks_owner_idx ON notebooks (owner_id, created_at DESC);
CREATE INDEX notebooks_public_idx ON notebooks (created_at DESC) WHERE visibility = 'public';

-- 公開前の検査で見つかったもの。値は保存しない（種類とセルの番号だけ）。
CREATE TABLE notebook_findings (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    notebook_id BIGINT  NOT NULL REFERENCES notebooks (id) ON DELETE CASCADE,
    kind        TEXT    NOT NULL,
    cell_index  INTEGER NOT NULL,
    -- 誤検出として、所有者が 1 件ずつ許可したもの
    allowed     BOOLEAN NOT NULL DEFAULT false,
    UNIQUE (notebook_id, kind, cell_index)
);
