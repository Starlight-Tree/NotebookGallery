package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"sort"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
)

func TestHealth(t *testing.T) {
	cases := []struct {
		name string
		ping func(context.Context) error
		want int
	}{
		{"DB が応答する", func(context.Context) error { return nil }, http.StatusOK},
		{"DB が応答しない", func(context.Context) error { return errors.New("down") }, http.StatusServiceUnavailable},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			newHandler(c.ping).ServeHTTP(rec, httptest.NewRequest("GET", "/health", nil))
			if rec.Code != c.want {
				t.Fatalf("status = %d, want %d", rec.Code, c.want)
			}
		})
	}
}

func TestLoadMigrations(t *testing.T) {
	migs, err := loadMigrations()
	if err != nil {
		t.Fatal(err)
	}
	if len(migs) == 0 {
		t.Fatal("マイグレーションが 1 つも無い")
	}
	names := make([]string, len(migs))
	for i, m := range migs {
		names[i] = m.Name
		if len(m.SHA) != 64 || strings.TrimSpace(m.SQL) == "" {
			t.Fatalf("%s: sha256 か本文が不正", m.Name)
		}
	}
	if !sort.StringsAreSorted(names) {
		t.Fatalf("名前順でない: %v", names)
	}
}

// DB のテスト。TEST_DATABASE_URL が無いときはスキップされる（スキップ 0 を確かめること）。
func TestApplyMigrations(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL が未設定")
	}
	ctx := context.Background()
	conn, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(ctx)
	// 使い捨ての DB を前提に、きれいな状態から始める
	if _, err := conn.Exec(ctx, `DROP SCHEMA public CASCADE; CREATE SCHEMA public`); err != nil {
		t.Fatal(err)
	}

	first, err := applyMigrations(ctx, conn)
	if err != nil {
		t.Fatal(err)
	}
	if len(first) == 0 {
		t.Fatal("初回は、1 つ以上適用されるはず")
	}
	second, err := applyMigrations(ctx, conn)
	if err != nil || len(second) != 0 {
		t.Fatalf("2 回目は何も適用されないはず: %v %v", second, err)
	}

	// 公開は、描画済みのものだけ（CHECK 制約）
	if _, err := conn.Exec(ctx, `INSERT INTO notebooks (owner_id, slug, title, original_key, visibility, status)
		VALUES ('u1', 's1', 't', 'k', 'public', 'uploaded')`); err == nil {
		t.Fatal("未描画のものを public にできてはいけない")
	}
	if _, err := conn.Exec(ctx, `INSERT INTO notebooks (owner_id, slug, title, original_key, visibility, status)
		VALUES ('u1', 's2', 't', 'k', 'public', 'rendered')`); err != nil {
		t.Fatalf("描画済みは public にできる: %v", err)
	}

	// 適用済みの中身が変わったら、止まる
	if _, err := conn.Exec(ctx, `UPDATE schema_migrations SET sha256 = 'x' WHERE filename = $1`, first[0]); err != nil {
		t.Fatal(err)
	}
	if _, err := applyMigrations(ctx, conn); err == nil || !strings.Contains(err.Error(), first[0]) {
		t.Fatalf("改ざんを検出するはず: %v", err)
	}
}
