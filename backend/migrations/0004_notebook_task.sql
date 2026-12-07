-- 一覧の見出し（課題の種類。例: Classification・Regression・Time Series）。空なら、一覧の最後の「Other」に入る。
ALTER TABLE notebooks ADD COLUMN task TEXT NOT NULL DEFAULT '';
