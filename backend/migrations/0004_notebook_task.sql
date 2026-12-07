-- 一覧の見出し（課題の種類。例: 分類・回帰・時系列）。空なら、一覧の最後の「その他」に入る。
ALTER TABLE notebooks ADD COLUMN task TEXT NOT NULL DEFAULT '';
