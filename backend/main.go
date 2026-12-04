// NotebookGallery の API。引数なしは API の起動。道具は `api migrate`・`api seed`・`api healthcheck`。
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	cmd := ""
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}
	var err error
	switch cmd {
	case "", "serve":
		err = serve()
	case "migrate":
		err = runMigrate()
	case "seed":
		err = runSeed(os.Args[2:])
	case "healthcheck":
		err = healthcheck()
	default:
		err = fmt.Errorf("知らないコマンド: %q（serve / migrate / seed / healthcheck）", cmd)
	}
	if err != nil {
		slog.Error("失敗", "error", err)
		os.Exit(1)
	}
}

func sprintf(format string, args ...any) string { return fmt.Sprintf(format, args...) }

func databaseURL() (string, error) {
	u := loadConfig().DatabaseURL
	if u == "" {
		return "", errors.New("DATABASE_URL が未設定です")
	}
	return u, nil
}

func runMigrate() error {
	url, err := databaseURL()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	conn, err := pgx.Connect(ctx, url)
	if err != nil {
		return err
	}
	defer conn.Close(ctx)
	applied, err := applyMigrations(ctx, conn)
	for _, n := range applied {
		slog.Info("適用しました", "file", n)
	}
	if err != nil {
		return err
	}
	if len(applied) == 0 {
		slog.Info("適用するものはありません")
	}
	return nil
}

// healthcheck は、コンテナの死活確認用（distroless には curl が無い）。自分の /health を呼ぶ。
func healthcheck() error {
	c := http.Client{Timeout: 3 * time.Second}
	resp, err := c.Get("http://127.0.0.1:" + loadConfig().Port + "/health")
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("/health が %d", resp.StatusCode)
	}
	return nil
}

func serve() error {
	cfg := loadConfig()
	if cfg.DatabaseURL == "" {
		return errors.New("DATABASE_URL が未設定です")
	}
	if cfg.AuthIssuer == "" || cfg.AuthJWKSURL == "" {
		slog.Warn("AUTH_BASE_URL・AUTH_JWKS_URL が未設定です。ログインが要る操作は、すべて失敗します")
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	s := newServer(cfg, pool)
	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           s.routes(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       2 * time.Minute, // アップロードの本文を読む時間
		WriteTimeout:      2 * time.Minute,
	}
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdownCtx)
	}()
	slog.Info("起動します", "addr", srv.Addr)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
