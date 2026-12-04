package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// エラー本文は固定の文。例外の文字列・パス・接続先を、応答にもログにも出さない。
const (
	detailNotLoggedIn   = "ログインしてください"
	detailNotFound      = "見つかりません"
	detailAuthDown      = "ログインを確認できませんでした。しばらくしてから、もう一度お試しください"
	detailBadRequest    = "リクエストが正しくありません"
	detailTooLarge      = "ファイルが大きすぎます"
	detailRenderFailed  = "読み込めないノートブックです"
	detailRenderDown    = "ノートブックを処理できませんでした。しばらくしてから、もう一度お試しください"
	detailQuota         = "アップロードできる件数の上限に達しています。不要なものを削除してください"
	detailNeedsApproval = "公開できません。公開前の検査で見つかったものがあります"
	detailConflict      = "もう一度お試しください"
	detailInternal      = "サーバーでエラーが起きました"
	dbTimeout           = 10 * time.Second
)

type httpError struct {
	status int
	detail string
	cause  error // ログには型だけを出す。応答には出さない
}

func (e *httpError) Error() string { return e.detail }

func newHTTPError(status int, detail string) *httpError {
	return &httpError{status: status, detail: detail}
}

func dbFailure(err error) *httpError {
	return &httpError{status: http.StatusInternalServerError, detail: detailInternal, cause: err}
}

type handlerFunc func(http.ResponseWriter, *http.Request) *httpError

type server struct {
	cfg      config
	db       *pgxpool.Pool
	ping     func(context.Context) error
	jwt      *jwtVerifier
	renderer *rendererClient
	logf     func(string, ...any)
}

func newServer(cfg config, pool *pgxpool.Pool) *server {
	logf := func(format string, args ...any) { slog.Warn(sprintf(format, args...)) }
	s := &server{cfg: cfg, db: pool, logf: logf}
	if pool != nil {
		s.ping = pool.Ping
	}
	s.jwt = newJWTVerifier(cfg, logf)
	s.renderer = newRendererClient(cfg.RendererURL)
	return s
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// h は handlerFunc を http.HandlerFunc にする。エラーは固定の文で返し、原因は型だけをログに残す。
func (s *server) h(fn handlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if e := fn(w, r); e != nil {
			if e.cause != nil {
				s.logf("エラー (%T)", e.cause)
			}
			writeJSON(w, e.status, map[string]string{"detail": e.detail})
		}
	}
}

// secure は、API のすべての応答に付けるヘッダー。API はブラウザーに直接見せないので、厳しくしてよい。
func secure(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hd := w.Header()
		hd.Set("X-Content-Type-Options", "nosniff")
		hd.Set("Cache-Control", "no-store")
		hd.Set("Content-Security-Policy", "default-src 'none'; sandbox")
		hd.Set("Referrer-Policy", "no-referrer")
		next.ServeHTTP(w, r)
	})
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", s.health)
	mux.HandleFunc("GET /notebooks", s.h(s.listPublic))
	mux.HandleFunc("POST /notebooks", s.h(s.upload))
	mux.HandleFunc("GET /me/notebooks", s.h(s.listMine))
	mux.HandleFunc("GET /notebooks/{slug}", s.h(s.getNotebook))
	mux.HandleFunc("PATCH /notebooks/{slug}", s.h(s.patchNotebook))
	mux.HandleFunc("DELETE /notebooks/{slug}", s.h(s.deleteNotebook))
	mux.HandleFunc("PUT /notebooks/{slug}/findings", s.h(s.putFinding))
	mux.HandleFunc("GET /notebooks/{slug}/article", s.h(s.getArticle))
	mux.HandleFunc("GET /notebooks/{slug}/assets/{name}", s.h(s.getAsset))
	mux.HandleFunc("GET /notebooks/{slug}/download", s.h(s.getDownload))
	return secure(mux)
}

func (s *server) health(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if s.ping == nil || s.ping(ctx) != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "unavailable"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func dbContext(r *http.Request) (context.Context, context.CancelFunc) {
	return context.WithTimeout(r.Context(), dbTimeout)
}

// ---- 認証 ----

func bearer(r *http.Request) (string, bool) {
	scheme, token, _ := strings.Cut(r.Header.Get("Authorization"), " ")
	if !strings.EqualFold(scheme, "bearer") || token == "" {
		return "", false
	}
	return token, true
}

// optionalIdentity は、ログイン中なら本人。トークンが無い・不正・期限切れなら、未ログイン（nil）として扱う
// （公開のものは見られ、非公開は 404、書き込みは requireIdentity が 401）。鍵が取れないときだけ 503。
func (s *server) optionalIdentity(r *http.Request) (*identity, *httpError) {
	if r.Header.Get("Authorization") == "" {
		return nil, nil
	}
	token, ok := bearer(r)
	if !ok {
		return nil, nil
	}
	id, err := s.jwt.verify(token)
	switch {
	case errors.Is(err, errAuthUnavailable):
		return nil, newHTTPError(http.StatusServiceUnavailable, detailAuthDown)
	case err != nil:
		s.logf("認証に失敗しました") // 失敗の種類だけ。トークンの中身は出さない
		return nil, nil
	}
	return &id, nil
}

// requireIdentity はログインを必須にする。
func (s *server) requireIdentity(r *http.Request) (identity, *httpError) {
	id, e := s.optionalIdentity(r)
	if e != nil {
		return identity{}, e
	}
	if id == nil {
		return identity{}, newHTTPError(http.StatusUnauthorized, detailNotLoggedIn)
	}
	return *id, nil
}
