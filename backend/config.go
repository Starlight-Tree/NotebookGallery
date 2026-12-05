package main

import (
	"os"
	"strings"
)

// config は環境変数から読む設定。秘密は持たない（DATABASE_URL だけは、接続の資格情報を含む。ログに出さない）。
type config struct {
	DatabaseURL  string
	Port         string
	RendererURL  string
	AuthIssuer   string // JWT の iss。画面の BETTER_AUTH_URL と同じ値
	AuthJWKSURL  string // 画面のサーバーの JWKS（API のコンテナから届く URL）
	AuthAudience string // JWT の aud。画面の JWT_AUDIENCE と同じ値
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
	}
}
