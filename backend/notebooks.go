package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// 描画した本文の中の図の URL の頭。画面（Next.js）の公開のパス。%s は slug。
const assetPathFormat = "/%s/assets/"

var (
	slugPattern      = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,79}$`)
	assetNamePattern = regexp.MustCompile(`^([0-9]{2,3}|cover)\.(png|jpg|svg)$`)
	colabPathPattern = regexp.MustCompile(`^[A-Za-z0-9._~/%-]{1,300}$`)
	kindPattern      = regexp.MustCompile(`^[a-z0-9-]{1,40}$`)
	slugNonAlnum     = regexp.MustCompile(`[^a-z0-9]+`)
)

// 公開の URL は /<slug>。画面の固定のパスと同じ名前の slug は、ぶつかるので使えない。
var reservedSlugs = map[string]bool{"login": true, "manage": true, "api": true}

func validSlug(s string) bool { return slugPattern.MatchString(s) && !reservedSlugs[s] }

const (
	maxTitleRunes  = 200
	maxPlatform    = 60
	maxMethodRunes = 200
	maxTaskRunes   = 40
	maxURLBytes    = 500
)

type notebook struct {
	ID             int64
	OwnerID        string
	Slug           string
	Title          string
	Platform       string
	Method         string
	Task           string
	CompetitionURL string
	ColabPath      string
	Visibility     string
	Status         string
	Preview        string
	Cells          int
	SizeBytes      int64
	CreatedAt      time.Time
	UpdatedAt      time.Time
}

const nbColumns = "id, owner_id, slug, title, platform, method, task, competition_url, colab_path, visibility, status, preview, cells, size_bytes, created_at, updated_at"

func scanNotebook(row pgx.Row) (notebook, error) {
	var n notebook
	err := row.Scan(&n.ID, &n.OwnerID, &n.Slug, &n.Title, &n.Platform, &n.Method, &n.Task, &n.CompetitionURL, &n.ColabPath,
		&n.Visibility, &n.Status, &n.Preview, &n.Cells, &n.SizeBytes, &n.CreatedAt, &n.UpdatedAt)
	return n, err
}

type findingView struct {
	Kind      string `json:"kind"`
	CellIndex int    `json:"cell_index"`
	Allowed   bool   `json:"allowed"`
}

// notebookView は API が返すノートブック。owner_id・id は返さない（slug で引く）。
type notebookView struct {
	Slug           string        `json:"slug"`
	Title          string        `json:"title"`
	Platform       string        `json:"platform"`
	Method         string        `json:"method"`
	Task           string        `json:"task"`
	CompetitionURL string        `json:"competition_url"`
	ColabPath      string        `json:"colab_path"`
	Visibility     string        `json:"visibility"`
	Status         string        `json:"status"`
	Preview        string        `json:"preview"`
	Cells          int           `json:"cells"`
	CreatedAt      time.Time     `json:"created_at"`
	UpdatedAt      time.Time     `json:"updated_at"`
	Mine           bool          `json:"mine"`
	OpenFindings   *int          `json:"open_findings,omitempty"` // 持ち主だけ。未許可の検査結果の数
	Findings       []findingView `json:"findings,omitempty"`      // 持ち主だけ
}

func viewOf(n notebook, mine bool) notebookView {
	return notebookView{
		Slug: n.Slug, Title: n.Title, Platform: n.Platform, Method: n.Method, Task: n.Task, CompetitionURL: n.CompetitionURL,
		ColabPath: n.ColabPath, Visibility: n.Visibility, Status: n.Status, Preview: n.Preview, Cells: n.Cells,
		CreatedAt: n.CreatedAt, UpdatedAt: n.UpdatedAt, Mine: mine,
	}
}

// ---- 入力の検査 ----

type notebookMeta struct {
	Title          string
	Platform       string
	Method         string
	Task           string
	CompetitionURL string
	ColabPath      string
}

func runes(s string) int { return utf8.RuneCountInString(s) }

func badRequest() *httpError { return newHTTPError(http.StatusBadRequest, detailBadRequest) }

func validURL(s string) bool {
	if s == "" {
		return true
	}
	if len(s) > maxURLBytes {
		return false
	}
	u, err := url.Parse(s)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}

// checkMeta は、タイトルなどの項目を検査する。title が空でもよいかは、呼び出し側が決める。
func checkMeta(m notebookMeta) *httpError {
	switch {
	case runes(m.Title) > maxTitleRunes, runes(m.Platform) > maxPlatform, runes(m.Method) > maxMethodRunes, runes(m.Task) > maxTaskRunes:
		return badRequest()
	case !validURL(m.CompetitionURL):
		return badRequest()
	case m.ColabPath != "" && (!colabPathPattern.MatchString(m.ColabPath) || strings.Contains(m.ColabPath, "..")):
		return badRequest()
	}
	return nil
}

func slugBase(s string) string {
	b := strings.Trim(slugNonAlnum.ReplaceAllString(strings.ToLower(s), "-"), "-")
	if len(b) > 60 {
		b = strings.Trim(b[:60], "-")
	}
	return b
}

// freeSlug は、まだ使われていない slug を返す。title・ファイル名の順に元にし、ASCII にならなければ "notebook"。
func (s *server) freeSlug(ctx context.Context, candidates ...string) (string, *httpError) {
	base := ""
	for _, c := range candidates {
		if base = slugBase(c); base != "" {
			break
		}
	}
	if base == "" {
		base = "notebook"
	}
	for n := 1; n <= 200; n++ {
		slug := base
		if n > 1 {
			slug = fmt.Sprintf("%s-%d", base, n)
		}
		if reservedSlugs[slug] {
			continue
		}
		var exists bool
		if err := s.db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM notebooks WHERE slug = $1)`, slug).Scan(&exists); err != nil {
			return "", dbFailure(err)
		}
		if !exists {
			return slug, nil
		}
	}
	return "", newHTTPError(http.StatusConflict, detailConflict)
}

// ---- 取り込み（seed 用。画面・API からのアップロードは無い。ノートブックは持ち主が直に入れる） ----

// coverName は、カード用の画像（opts.Cover）を notebook_files に入れるときの名前。
const coverName = "cover.jpg"

type ingestOpts struct {
	Slug       string   // 空なら、title・ファイル名から作る（seed が固定したいとき）
	Visibility string   // "public" は、描画済み（検査で見つかったものが無い）ときだけ
	AllowKinds []string // 検査で見つかった規則のうち、確認済みの誤検出として許可するもの（seed だけ）
	Cover      []byte   // 一覧のカードに使う JPEG（seed だけ。空なら、最初の出力の図）
}

type ingestResult struct {
	Notebook notebook
	Findings []findingView
}

func (s *server) ingest(ctx context.Context, owner, filename string, body []byte, meta notebookMeta, opts ingestOpts) (ingestResult, *httpError) {
	var zero ingestResult
	stem := strings.TrimSuffix(filename, ".ipynb")
	slug := opts.Slug
	if slug == "" {
		var e *httpError
		if slug, e = s.freeSlug(ctx, meta.Title, stem); e != nil {
			return zero, e
		}
	}
	rend, e := s.renderer.render(ctx, body, meta.Title, fmt.Sprintf(assetPathFormat, slug))
	if e != nil {
		return zero, e
	}
	title := meta.Title
	if title == "" {
		title = rend.Title
	}
	if title == "" {
		title = stem
	}
	if title == "" {
		title = slug
	}
	if runes(title) > maxTitleRunes {
		title = string([]rune(title)[:maxTitleRunes])
	}

	allow := map[string]bool{}
	for _, k := range opts.AllowKinds {
		allow[k] = true
	}
	open := 0
	findings := make([]findingView, 0, len(rend.Findings))
	for _, f := range rend.Findings {
		if !kindPattern.MatchString(f.Kind) {
			continue
		}
		allowed := allow[f.Kind]
		if !allowed {
			open++
		}
		findings = append(findings, findingView{Kind: f.Kind, CellIndex: f.CellIndex, Allowed: allowed})
	}
	status := "rendered"
	if open > 0 {
		status = "checked"
	}
	visibility := "private"
	if opts.Visibility == "public" && status == "rendered" {
		visibility = "public"
	}

	preview := rend.Preview
	if len(opts.Cover) > 0 {
		preview = coverName
		rend.Assets = append(rend.Assets, renderedAsset{Name: coverName, ContentType: "image/jpeg", Data: opts.Cover})
	}

	tx, err := s.db.Begin(ctx)
	if err != nil {
		return zero, dbFailure(err)
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	n, err := scanNotebook(tx.QueryRow(ctx,
		`INSERT INTO notebooks (owner_id, slug, title, platform, method, task, competition_url, colab_path, visibility, status, preview, cells, size_bytes)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING `+nbColumns,
		owner, slug, title, meta.Platform, meta.Method, meta.Task, meta.CompetitionURL, meta.ColabPath, visibility, status, preview, rend.Cells, len(body)))
	if err != nil {
		if isUniqueViolation(err) {
			return zero, newHTTPError(http.StatusConflict, detailConflict)
		}
		return zero, dbFailure(err)
	}
	files := []renderedAsset{
		{Name: "original.ipynb", ContentType: "application/x-ipynb+json", Data: body},
		{Name: "article.html", ContentType: "text/html; charset=utf-8", Data: []byte(rend.HTML)},
	}
	files = append(files, rend.Assets...)
	for _, f := range files {
		if _, err := tx.Exec(ctx, `INSERT INTO notebook_files (notebook_id, name, content_type, data) VALUES ($1, $2, $3, $4)`,
			n.ID, f.Name, f.ContentType, f.Data); err != nil {
			return zero, dbFailure(err)
		}
	}
	for _, f := range findings {
		if _, err := tx.Exec(ctx, `INSERT INTO notebook_findings (notebook_id, kind, cell_index, allowed) VALUES ($1, $2, $3, $4)
			ON CONFLICT DO NOTHING`, n.ID, f.Kind, f.CellIndex, f.Allowed); err != nil {
			return zero, dbFailure(err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return zero, dbFailure(err)
	}
	return ingestResult{Notebook: n, Findings: findings}, nil
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

// ---- 読み取り（持ち主の確認は SQL と比較で行う。他人の非公開は 404） ----

func (s *server) loadBySlug(ctx context.Context, slug string) (notebook, *httpError) {
	if !slugPattern.MatchString(slug) {
		return notebook{}, newHTTPError(http.StatusNotFound, detailNotFound)
	}
	n, err := scanNotebook(s.db.QueryRow(ctx, `SELECT `+nbColumns+` FROM notebooks WHERE slug = $1`, slug))
	if errors.Is(err, pgx.ErrNoRows) {
		return n, newHTTPError(http.StatusNotFound, detailNotFound)
	}
	if err != nil {
		return n, dbFailure(err)
	}
	return n, nil
}

// loadVisible は、公開されているもの、または持ち主のものを返す。それ以外は 404（存在も分からない）。
func (s *server) loadVisible(ctx context.Context, r *http.Request) (notebook, bool, *httpError) {
	n, e := s.loadBySlug(ctx, r.PathValue("slug"))
	if e != nil {
		return n, false, e
	}
	who, e := s.optionalIdentity(r)
	if e != nil {
		return n, false, e
	}
	mine := who != nil && who.Sub == n.OwnerID
	if n.Visibility != "public" && !mine {
		return n, false, newHTTPError(http.StatusNotFound, detailNotFound)
	}
	return n, mine, nil
}

func (s *server) findingsOf(ctx context.Context, id int64) ([]findingView, error) {
	rows, err := s.db.Query(ctx, `SELECT kind, cell_index, allowed FROM notebook_findings WHERE notebook_id = $1 ORDER BY cell_index, kind`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []findingView{}
	for rows.Next() {
		var f findingView
		if err := rows.Scan(&f.Kind, &f.CellIndex, &f.Allowed); err != nil {
			return nil, err
		}
		out = append(out, f)
	}
	return out, rows.Err()
}

func countOpen(fs []findingView) int {
	n := 0
	for _, f := range fs {
		if !f.Allowed {
			n++
		}
	}
	return n
}

func (s *server) ownerView(ctx context.Context, n notebook) (notebookView, *httpError) {
	fs, err := s.findingsOf(ctx, n.ID)
	if err != nil {
		return notebookView{}, dbFailure(err)
	}
	v := viewOf(n, true)
	open := countOpen(fs)
	v.OpenFindings = &open
	v.Findings = fs
	return v, nil
}

func (s *server) listPublic(w http.ResponseWriter, r *http.Request) *httpError {
	ctx, cancel := dbContext(r)
	defer cancel()
	rows, err := s.db.Query(ctx, `SELECT `+nbColumns+` FROM notebooks WHERE visibility = 'public' ORDER BY id LIMIT 200`)
	if err != nil {
		return dbFailure(err)
	}
	defer rows.Close()
	out := []notebookView{}
	for rows.Next() {
		n, err := scanNotebook(rows)
		if err != nil {
			return dbFailure(err)
		}
		out = append(out, viewOf(n, false))
	}
	if err := rows.Err(); err != nil {
		return dbFailure(err)
	}
	writeJSON(w, http.StatusOK, out)
	return nil
}

func (s *server) listMine(w http.ResponseWriter, r *http.Request) *httpError {
	who, e := s.requireIdentity(r)
	if e != nil {
		return e
	}
	ctx, cancel := dbContext(r)
	defer cancel()
	rows, err := s.db.Query(ctx, `SELECT `+nbColumns+`,
		(SELECT count(*) FROM notebook_findings f WHERE f.notebook_id = notebooks.id AND NOT f.allowed)
		FROM notebooks WHERE owner_id = $1 ORDER BY id DESC`, who.Sub)
	if err != nil {
		return dbFailure(err)
	}
	defer rows.Close()
	out := []notebookView{}
	for rows.Next() {
		var n notebook
		var open int
		if err := rows.Scan(&n.ID, &n.OwnerID, &n.Slug, &n.Title, &n.Platform, &n.Method, &n.Task, &n.CompetitionURL, &n.ColabPath,
			&n.Visibility, &n.Status, &n.Preview, &n.Cells, &n.SizeBytes, &n.CreatedAt, &n.UpdatedAt, &open); err != nil {
			return dbFailure(err)
		}
		v := viewOf(n, true)
		v.OpenFindings = &open
		out = append(out, v)
	}
	if err := rows.Err(); err != nil {
		return dbFailure(err)
	}
	writeJSON(w, http.StatusOK, out)
	return nil
}

func (s *server) getNotebook(w http.ResponseWriter, r *http.Request) *httpError {
	ctx, cancel := dbContext(r)
	defer cancel()
	n, mine, e := s.loadVisible(ctx, r)
	if e != nil {
		return e
	}
	if !mine {
		writeJSON(w, http.StatusOK, viewOf(n, false))
		return nil
	}
	v, e := s.ownerView(ctx, n)
	if e != nil {
		return e
	}
	writeJSON(w, http.StatusOK, v)
	return nil
}

func (s *server) fileOf(ctx context.Context, id int64, name string) (string, []byte, *httpError) {
	var ctype string
	var data []byte
	err := s.db.QueryRow(ctx, `SELECT content_type, data FROM notebook_files WHERE notebook_id = $1 AND name = $2`, id, name).Scan(&ctype, &data)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil, newHTTPError(http.StatusNotFound, detailNotFound)
	}
	if err != nil {
		return "", nil, dbFailure(err)
	}
	return ctype, data, nil
}

func (s *server) getArticle(w http.ResponseWriter, r *http.Request) *httpError {
	ctx, cancel := dbContext(r)
	defer cancel()
	n, _, e := s.loadVisible(ctx, r)
	if e != nil {
		return e
	}
	_, data, e := s.fileOf(ctx, n.ID, "article.html")
	if e != nil {
		return e
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write(data)
	return nil
}

func (s *server) getAsset(w http.ResponseWriter, r *http.Request) *httpError {
	name := r.PathValue("name")
	if !assetNamePattern.MatchString(name) {
		return newHTTPError(http.StatusNotFound, detailNotFound)
	}
	ctx, cancel := dbContext(r)
	defer cancel()
	n, _, e := s.loadVisible(ctx, r)
	if e != nil {
		return e
	}
	ctype, data, e := s.fileOf(ctx, n.ID, name)
	if e != nil {
		return e
	}
	if !allowedAssetType(ctype) {
		return newHTTPError(http.StatusNotFound, detailNotFound)
	}
	w.Header().Set("Content-Type", ctype)
	_, _ = w.Write(data)
	return nil
}

func (s *server) getDownload(w http.ResponseWriter, r *http.Request) *httpError {
	ctx, cancel := dbContext(r)
	defer cancel()
	n, _, e := s.loadVisible(ctx, r)
	if e != nil {
		return e
	}
	_, data, e := s.fileOf(ctx, n.ID, "original.ipynb")
	if e != nil {
		return e
	}
	w.Header().Set("Content-Type", "application/x-ipynb+json")
	w.Header().Set("Content-Disposition", `attachment; filename="`+n.Slug+`.ipynb"`)
	_, _ = w.Write(data)
	return nil
}

// ---- 書き込み（持ち主だけ） ----
