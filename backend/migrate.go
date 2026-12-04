package main

import (
	"context"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"fmt"
	"io/fs"
	"sort"

	"github.com/jackc/pgx/v5"
)

//go:embed migrations/*.sql
var migrationFiles embed.FS

// 同時に 2 つの migrate が走らないようにするための、アドバイザリロックの鍵。
const migrateLockKey = 727001

type migration struct {
	Name string
	SHA  string
	SQL  string
}

// loadMigrations は、埋め込んだ SQL を名前順に返す。番号つき（0001_… ）の名前順が、適用の順。
func loadMigrations() ([]migration, error) {
	entries, err := fs.ReadDir(migrationFiles, "migrations")
	if err != nil {
		return nil, err
	}
	names := make([]string, 0, len(entries))
	for _, e := range entries {
		if !e.IsDir() {
			names = append(names, e.Name())
		}
	}
	sort.Strings(names)
	out := make([]migration, 0, len(names))
	for _, n := range names {
		b, err := migrationFiles.ReadFile("migrations/" + n)
		if err != nil {
			return nil, err
		}
		sum := sha256.Sum256(b)
		out = append(out, migration{Name: n, SHA: hex.EncodeToString(sum[:]), SQL: string(b)})
	}
	return out, nil
}

// applyMigrations は、未適用の SQL を順に流す（1 ファイル 1 トランザクション）。
// 適用済みのファイルの中身が変わっていたら（sha256 が違えば）、何も流さずに止まる。戻り値は、今回適用したファイル名。
func applyMigrations(ctx context.Context, conn *pgx.Conn) ([]string, error) {
	migs, err := loadMigrations()
	if err != nil {
		return nil, err
	}
	if _, err := conn.Exec(ctx, `SELECT pg_advisory_lock($1)`, migrateLockKey); err != nil {
		return nil, fmt.Errorf("ロックを取れません: %w", err)
	}
	defer func() { _, _ = conn.Exec(context.WithoutCancel(ctx), `SELECT pg_advisory_unlock($1)`, migrateLockKey) }()

	if _, err := conn.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (
		filename   TEXT PRIMARY KEY,
		sha256     TEXT NOT NULL,
		applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
	)`); err != nil {
		return nil, err
	}
	rows, err := conn.Query(ctx, `SELECT filename, sha256 FROM schema_migrations`)
	if err != nil {
		return nil, err
	}
	done := map[string]string{}
	for rows.Next() {
		var name, sha string
		if err := rows.Scan(&name, &sha); err != nil {
			rows.Close()
			return nil, err
		}
		done[name] = sha
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// 先に、適用済みの改ざんを全部確かめる（途中まで流してから止まらない）
	for _, m := range migs {
		if sha, ok := done[m.Name]; ok && sha != m.SHA {
			return nil, fmt.Errorf("適用済みの %s の中身が変わっています（sha256 が違う）。新しい番号のファイルに書いてください", m.Name)
		}
	}

	var applied []string
	for _, m := range migs {
		if _, ok := done[m.Name]; ok {
			continue
		}
		tx, err := conn.Begin(ctx)
		if err != nil {
			return applied, err
		}
		if _, err := tx.Exec(ctx, m.SQL); err != nil {
			_ = tx.Rollback(ctx)
			return applied, fmt.Errorf("%s: %w", m.Name, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO schema_migrations (filename, sha256) VALUES ($1, $2)`, m.Name, m.SHA); err != nil {
			_ = tx.Rollback(ctx)
			return applied, err
		}
		if err := tx.Commit(ctx); err != nil {
			return applied, err
		}
		applied = append(applied, m.Name)
	}
	return applied, nil
}
