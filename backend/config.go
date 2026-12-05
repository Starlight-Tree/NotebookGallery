package main

import (
	"context"
	"log/slog"
	"os"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

// config は環境変数から読む設定。秘密は持たない（DATABASE_URL だけは、接続の資格情報を含む。ログに出さない）。
type config struct {
	DatabaseURL  string
	Port         string
	RendererURL  string
	AuthIssuer   string // JWT の iss。画面の BETTER_AUTH_URL と同じ値
	AuthJWKSURL  string // 画面のサーバーの JWKS（API のコンテナから届く URL）
	AuthAudience string // JWT の aud。画面の JWT_AUDIENCE と同じ値
	DBMaxConns   int32  // DB 接続の上限（DB_MAX_CONNS）。0 は pgx の既定。Prisma Postgres の無料プランは直接接続が 5 本なので、本番では絞る
}

func envOr(name, def string) string {
	if v := strings.TrimSpace(os.Getenv(name)); v != "" {
		return v
	}
	return def
}

func loadConfig() config {
	return config{
		DatabaseURL:  strings.TrimSpace(os.Getenv("DATABASE_URL")),
		Port:         envOr("PORT", "8000"),
		RendererURL:  strings.TrimRight(envOr("RENDERER_URL", "http://renderer:8000"), "/"),
		AuthIssuer:   strings.TrimRight(envOr("AUTH_BASE_URL", ""), "/"),
		AuthJWKSURL:  envOr("AUTH_JWKS_URL", ""),
		AuthAudience: envOr("AUTH_AUDIENCE", "notebookgallery"),
		DBMaxConns:   maxConnsFromEnv(),
	}
}

// maxConnsFromEnv は DB_MAX_CONNS（1〜100 の整数）を読む。未設定は 0（既定）。不正な値は警告して 0 にする。
func maxConnsFromEnv() int32 {
	raw := strings.TrimSpace(os.Getenv("DB_MAX_CONNS"))
	if raw == "" {
		return 0
	}
	n, err := strconv.ParseInt(raw, 10, 32)
	if err != nil || n < 1 || n > 100 {
		slog.Warn("DB_MAX_CONNS は 1〜100 の整数にしてください。既定を使います")
		return 0
	}
	return int32(n)
}

// openPool は接続プールを作る（接続は最初の使用まで張らない）。DB_MAX_CONNS があれば上限を変える。
func openPool(ctx context.Context, cfg config) (*pgxpool.Pool, error) {
	pc, err := pgxpool.ParseConfig(cfg.DatabaseURL)
	if err != nil {
		return nil, err
	}
	if cfg.DBMaxConns > 0 {
		pc.MaxConns = cfg.DBMaxConns
	}
	return pgxpool.NewWithConfig(ctx, pc)
}
