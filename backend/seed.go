package main

// seed は、テストアカウント（Better Auth で作ったもの）の持ち物として、見本のノートブックを入れる。
// すでにある slug は飛ばす（何度流しても同じ）。検査で見つかったもののうち、manifest の allow に書いた規則は、
// 確認済みの誤検出として許可する（manifest を作るときに、1 件ずつ確かめたもの）。

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type seedEntry struct {
	File           string   `json:"file"`
	Slug           string   `json:"slug"`
	Title          string   `json:"title"`
	Platform       string   `json:"platform"`
	Method         string   `json:"method"`
	Task           string   `json:"task"`
	CompetitionURL string   `json:"competition_url"`
	ColabPath      string   `json:"colab_path"`
	Allow          []string `json:"allow"`
}

func runSeed(args []string) error {
	fs := flag.NewFlagSet("seed", flag.ContinueOnError)
	manifest := fs.String("manifest", "/seed/manifest.json", "見本の一覧（JSON）")
	dir := fs.String("dir", "/seed/notebooks", "ノートブックの置き場")
	email := fs.String("owner-email", "demo@example.com", "持ち主（Better Auth で作ったアカウント）のメール")
	if err := fs.Parse(args); err != nil {
		return err
	}
	raw, err := os.ReadFile(*manifest)
	if err != nil {
		return err
	}
	var entries []seedEntry
	if err := json.Unmarshal(raw, &entries); err != nil {
		return fmt.Errorf("manifest を読めません: %w", err)
	}
	cfg := loadConfig()
	if cfg.DatabaseURL == "" {
		return errors.New("DATABASE_URL が未設定です")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	pool, err := openPool(ctx, cfg)
	if err != nil {
		return err
	}
	defer pool.Close()
	s := newServer(cfg, pool)

	var owner string
	err = pool.QueryRow(ctx, `SELECT id FROM auth_user WHERE lower(email) = lower($1)`, *email).Scan(&owner)
	if errors.Is(err, pgx.ErrNoRows) {
		return errors.New("持ち主のアカウントがありません。先に、画面のコンテナで `npm run seed:account` を実行してください")
	}
	if err != nil {
		return err
	}
	for _, e := range entries {
		if !validSlug(e.Slug) {
			return fmt.Errorf("slug が不正です: %q", e.Slug)
		}
		var exists bool
		if err := pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM notebooks WHERE slug = $1)`, e.Slug).Scan(&exists); err != nil {
			return err
		}
		if exists {
			slog.Info("すでにあるので飛ばします", "slug", e.Slug)
			continue
		}
		body, err := os.ReadFile(filepath.Join(*dir, filepath.Base(e.File)))
		if err != nil {
			return err
		}
		// 同じ名前の .jpg があれば、一覧のカードの画像にする（なければ、最初の出力の図）
		cover, err := os.ReadFile(filepath.Join(*dir, strings.TrimSuffix(filepath.Base(e.File), ".ipynb")+".jpg"))
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		meta := notebookMeta{Title: e.Title, Platform: e.Platform, Method: e.Method, Task: e.Task, CompetitionURL: e.CompetitionURL, ColabPath: e.ColabPath}
		if he := checkMeta(meta); he != nil {
			return fmt.Errorf("%s: 項目が不正です", e.Slug)
		}
		res, he := s.ingest(ctx, owner, e.File, body, meta, ingestOpts{Slug: e.Slug, Visibility: "public", AllowKinds: e.Allow, Cover: cover})
		if he != nil {
			return fmt.Errorf("%s: %s", e.Slug, he.detail)
		}
		slog.Info("入れました", "slug", e.Slug, "status", res.Notebook.Status, "visibility", res.Notebook.Visibility, "findings", len(res.Findings))
	}
	return nil
}
