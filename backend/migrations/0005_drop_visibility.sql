-- 公開／非公開の切り替えは持たない（ユーザー決定 2026-12-08）。検査を通った（status = 'rendered'）ものは、誰にでも見える。
-- 検査で未許可のものが残る（status = 'checked'）ものは、持ち主だけが見られる（今までと同じ）。
DROP INDEX notebooks_public_idx;
ALTER TABLE notebooks DROP CONSTRAINT notebooks_public_needs_render;
ALTER TABLE notebooks DROP COLUMN visibility;
CREATE INDEX notebooks_rendered_idx ON notebooks (created_at DESC) WHERE status = 'rendered';
