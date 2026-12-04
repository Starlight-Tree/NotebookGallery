package main

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	testIssuer   = "http://auth.test"
	testAudience = "notebookgallery"
	userA        = "userAAAAAAAAAAAA1"
	userB        = "userBBBBBBBBBBBB2"
)

// ---- JWT の道具 ----

type testKey struct {
	priv *ecdsa.PrivateKey
	kid  string
}

func newTestKey(t *testing.T, kid string) testKey {
	t.Helper()
	k, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return testKey{priv: k, kid: kid}
}

func (k testKey) jwk() map[string]any {
	pad := func(b *big.Int) string { return base64.RawURLEncoding.EncodeToString(b.FillBytes(make([]byte, 32))) }
	return map[string]any{"kty": "EC", "crv": "P-256", "kid": k.kid, "alg": "ES256", "x": pad(k.priv.X), "y": pad(k.priv.Y)}
}

func (k testKey) sign(t *testing.T, header, claims map[string]any) string {
	t.Helper()
	enc := func(v any) string {
		b, _ := json.Marshal(v)
		return base64.RawURLEncoding.EncodeToString(b)
	}
	if header == nil {
		header = map[string]any{"alg": "ES256", "kid": k.kid, "typ": "JWT"}
	}
	signing := enc(header) + "." + enc(claims)
	digest := sha256.Sum256([]byte(signing))
	r, s, err := ecdsa.Sign(rand.Reader, k.priv, digest[:])
	if err != nil {
		t.Fatal(err)
	}
	sig := append(r.FillBytes(make([]byte, 32)), s.FillBytes(make([]byte, 32))...)
	return signing + "." + base64.RawURLEncoding.EncodeToString(sig)
}

func claimsFor(sub string, mod func(map[string]any)) map[string]any {
	c := map[string]any{"sub": sub, "iss": testIssuer, "aud": testAudience, "exp": float64(time.Now().Add(10 * time.Minute).Unix()), "email": "a@example.com"}
	if mod != nil {
		mod(c)
	}
	return c
}

func jwksServer(t *testing.T, keys ...testKey) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		items := []any{}
		for _, k := range keys {
			items = append(items, k.jwk())
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": items})
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestJWTVerify(t *testing.T) {
	key := newTestKey(t, "k1")
	other := newTestKey(t, "k1") // 同じ kid で、別の鍵
	jwks := jwksServer(t, key)
	cfg := config{AuthIssuer: testIssuer, AuthAudience: testAudience, AuthJWKSURL: jwks.URL}
	v := newJWTVerifier(cfg, func(string, ...any) {})

	ok := key.sign(t, nil, claimsFor(userA, nil))
	if id, err := v.verify(ok); err != nil || id.Sub != userA || id.Email != "a@example.com" {
		t.Fatalf("正しいトークン: %v %v", id, err)
	}

	bad := map[string]string{
		"期限切れ":        key.sign(t, nil, claimsFor(userA, func(c map[string]any) { c["exp"] = float64(time.Now().Add(-time.Hour).Unix()) })),
		"aud 違い":      key.sign(t, nil, claimsFor(userA, func(c map[string]any) { c["aud"] = "other" })),
		"iss 違い":      key.sign(t, nil, claimsFor(userA, func(c map[string]any) { c["iss"] = "http://evil" })),
		"別の鍵の署名":      other.sign(t, nil, claimsFor(userA, nil)),
		"alg=none":    "eyJhbGciOiJub25lIiwia2lkIjoiazEifQ." + base64.RawURLEncoding.EncodeToString([]byte(`{"sub":"`+userA+`"}`)) + ".",
		"HS256":       key.sign(t, map[string]any{"alg": "HS256", "kid": "k1"}, claimsFor(userA, nil)),
		"kid なし":      key.sign(t, map[string]any{"alg": "ES256"}, claimsFor(userA, nil)),
		"未知の kid":     key.sign(t, map[string]any{"alg": "ES256", "kid": "zzz"}, claimsFor(userA, nil)),
		"sub の形が不正":   key.sign(t, nil, claimsFor("a b", nil)),
		"sub なし":      key.sign(t, nil, claimsFor(userA, func(c map[string]any) { delete(c, "sub") })),
		"exp が文字列":    key.sign(t, nil, claimsFor(userA, func(c map[string]any) { c["exp"] = "9999999999" })),
		"3 つに分かれていない": "abc",
	}
	for name, tok := range bad {
		if _, err := v.verify(tok); err == nil {
			t.Errorf("%s: 受け付けてはいけない", name)
		}
	}
}

func TestJWTKeysUnavailable(t *testing.T) {
	down := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(500) }))
	defer down.Close()
	key := newTestKey(t, "k1")
	v := newJWTVerifier(config{AuthIssuer: testIssuer, AuthAudience: testAudience, AuthJWKSURL: down.URL}, func(string, ...any) {})
	if _, err := v.verify(key.sign(t, nil, claimsFor(userA, nil))); err != errAuthUnavailable {
		t.Fatalf("鍵が取れないときは errAuthUnavailable: %v", err)
	}
}

// ---- DB と API の道具 ----

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL が未設定")
	}
	ctx := context.Background()
	schema := fmt.Sprintf("t_%d", time.Now().UnixNano())
	admin, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	conn, err := pgx.ConnectConfig(ctx, cfg.ConnConfig)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := applyMigrations(ctx, conn); err != nil {
		t.Fatal(err)
	}
	conn.Close(ctx)
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Close()
		_, _ = admin.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE")
		admin.Close(ctx)
	})
	return pool
}

var tinyPNG, _ = base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")

// fakeRenderer は renderer の代わり。respond が、返す状態と本文を決める。
func fakeRenderer(t *testing.T, respond func(r *http.Request) (int, any)) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		status, body := respond(r)
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(body)
	}))
	t.Cleanup(srv.Close)
	return srv
}

func okRender(findings ...map[string]any) func(*http.Request) (int, any) {
	if findings == nil {
		findings = []map[string]any{}
	}
	return func(r *http.Request) (int, any) {
		return 200, map[string]any{
			"title": "先頭の題", "html": `<article class="notebook">本文 ` + r.URL.Query().Get("prefix") + `</article>`,
			"assets":   []map[string]any{{"name": "01.png", "content_type": "image/png", "data": base64.StdEncoding.EncodeToString(tinyPNG)}},
			"preview":  "01.png",
			"findings": findings,
			"cells":    3,
		}
	}
}

type env struct {
	s    *server
	key  testKey
	cfg  config
	pool *pgxpool.Pool
}

func newEnv(t *testing.T, render func(*http.Request) (int, any), mod func(*config)) *env {
	t.Helper()
	pool := testPool(t)
	key := newTestKey(t, "k1")
	jwks := jwksServer(t, key)
	rend := fakeRenderer(t, render)
	cfg := config{
		AuthIssuer: testIssuer, AuthAudience: testAudience, AuthJWKSURL: jwks.URL, RendererURL: rend.URL,
		MaxNotebookBytes: 1 << 20, MaxNotebooksPerUser: 5,
	}
	if mod != nil {
		mod(&cfg)
	}
	return &env{s: newServer(cfg, pool), key: key, cfg: cfg, pool: pool}
}

func (e *env) token(t *testing.T, sub string) string {
	return e.key.sign(t, nil, claimsFor(sub, nil))
}

type resp struct {
	code int
	body []byte
	hdr  http.Header
}

func (r resp) json(t *testing.T) map[string]any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal(r.body, &m); err != nil {
		t.Fatalf("JSON でない: %s", r.body)
	}
	return m
}

func (e *env) do(method, path, token, contentType string, body io.Reader) resp {
	req := httptest.NewRequest(method, path, body)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	rec := httptest.NewRecorder()
	e.s.routes().ServeHTTP(rec, req)
	return resp{code: rec.Code, body: rec.Body.Bytes(), hdr: rec.Header()}
}

func multipartBody(t *testing.T, file string, fields map[string]string) (string, io.Reader) {
	t.Helper()
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	if file != "" {
		fw, _ := w.CreateFormFile("file", "my notebook.ipynb")
		_, _ = fw.Write([]byte(file))
	}
	for k, v := range fields {
		_ = w.WriteField(k, v)
	}
	_ = w.Close()
	return w.FormDataContentType(), &buf
}

func (e *env) upload(t *testing.T, token, file string, fields map[string]string) resp {
	ct, body := multipartBody(t, file, fields)
	return e.do("POST", "/notebooks", token, ct, body)
}

func (e *env) patch(token, slug, body string) resp {
	return e.do("PATCH", "/notebooks/"+slug, token, "application/json", strings.NewReader(body))
}

const nbJSON = `{"cells":[],"metadata":{},"nbformat":4,"nbformat_minor":5}`

// ---- 取り込みと権限 ----

func TestUploadAndVisibility(t *testing.T) {
	e := newEnv(t, okRender(), nil)
	a, b := e.token(t, userA), e.token(t, userB)

	if r := e.upload(t, "", nbJSON, nil); r.code != 401 {
		t.Fatalf("ログインなしは 401: %d", r.code)
	}
	r := e.upload(t, a, nbJSON, map[string]string{"platform": "Kaggle", "method": "LightGBM", "competition_url": "https://example.com/c"})
	if r.code != 201 {
		t.Fatalf("アップロード: %d %s", r.code, r.body)
	}
	v := r.json(t)
	slug := v["slug"].(string)
	// 題は、フォームが無ければ renderer が返した先頭の見出し。slug は、ASCII にならなければファイル名（"my notebook"）から
	if v["title"] != "先頭の題" || slug != "my-notebook" || v["status"] != "rendered" || v["visibility"] != "private" || v["mine"] != true {
		t.Fatalf("取り込みの結果が違う: %v", v)
	}

	// 非公開: 持ち主だけが見られる。他人・未ログインは 404（存在も分からない）
	for _, path := range []string{"", "/article", "/assets/01.png", "/download"} {
		if r := e.do("GET", "/notebooks/"+slug+path, a, "", nil); r.code != 200 {
			t.Errorf("持ち主 %s: %d", path, r.code)
		}
		if r := e.do("GET", "/notebooks/"+slug+path, b, "", nil); r.code != 404 {
			t.Errorf("他人 %s は 404: %d", path, r.code)
		}
		if r := e.do("GET", "/notebooks/"+slug+path, "", "", nil); r.code != 404 {
			t.Errorf("未ログイン %s は 404: %d", path, r.code)
		}
	}
	if r := e.do("GET", "/notebooks", "", "", nil); string(bytes.TrimSpace(r.body)) != "[]" {
		t.Fatalf("非公開は公開の一覧に出ない: %s", r.body)
	}

	// 図の URL の頭は、画面の公開パス
	art := e.do("GET", "/notebooks/"+slug+"/article", a, "", nil)
	if !strings.Contains(string(art.body), "/n/"+slug+"/assets/") {
		t.Fatalf("図の URL の頭: %s", art.body)
	}
	dl := e.do("GET", "/notebooks/"+slug+"/download", a, "", nil)
	if string(dl.body) != nbJSON || !strings.Contains(dl.hdr.Get("Content-Disposition"), slug+".ipynb") {
		t.Fatalf("原本のダウンロード: %q %v", dl.body, dl.hdr)
	}

	// 他人は編集・削除できない（404）
	if r := e.patch(b, slug, `{"title":"x"}`); r.code != 404 {
		t.Fatalf("他人の編集は 404: %d", r.code)
	}
	if r := e.do("DELETE", "/notebooks/"+slug, b, "", nil); r.code != 404 {
		t.Fatalf("他人の削除は 404: %d", r.code)
	}

	// 公開にすると、誰でも見られる。一覧にも出る
	if r := e.patch(a, slug, `{"visibility":"public","title":"公開した題","platform":"Nishika"}`); r.code != 200 {
		t.Fatalf("公開: %d %s", r.code, r.body)
	}
	for _, path := range []string{"", "/article", "/assets/01.png", "/download"} {
		if r := e.do("GET", "/notebooks/"+slug+path, "", "", nil); r.code != 200 {
			t.Errorf("公開後の未ログイン %s: %d", path, r.code)
		}
	}
	pub := e.do("GET", "/notebooks", "", "", nil)
	var list []map[string]any
	_ = json.Unmarshal(pub.body, &list)
	if len(list) != 1 || list[0]["title"] != "公開した題" || list[0]["platform"] != "Nishika" {
		t.Fatalf("公開の一覧: %s", pub.body)
	}
	// 公開の応答には、検査の結果や持ち主の印を入れない
	if _, has := e.do("GET", "/notebooks/"+slug, "", "", nil).json(t)["findings"]; has {
		t.Fatal("公開の応答に findings を入れない")
	}

	// 削除すると、ファイルも消える
	if r := e.do("DELETE", "/notebooks/"+slug, a, "", nil); r.code != 204 {
		t.Fatalf("削除: %d", r.code)
	}
	var files int
	_ = e.pool.QueryRow(context.Background(), `SELECT count(*) FROM notebook_files`).Scan(&files)
	if files != 0 {
		t.Fatalf("ファイルが残っている: %d", files)
	}
}

func TestMineList(t *testing.T) {
	e := newEnv(t, okRender(), nil)
	a, b := e.token(t, userA), e.token(t, userB)
	e.upload(t, a, nbJSON, map[string]string{"title": "A の 1"})
	e.upload(t, b, nbJSON, map[string]string{"title": "B の 1"})
	r := e.do("GET", "/me/notebooks", a, "", nil)
	var list []map[string]any
	_ = json.Unmarshal(r.body, &list)
	if len(list) != 1 || list[0]["title"] != "A の 1" {
		t.Fatalf("自分のものだけ: %s", r.body)
	}
	if e.do("GET", "/me/notebooks", "", "", nil).code != 401 {
		t.Fatal("ログインなしは 401")
	}
}

func TestFindingsGatePublishing(t *testing.T) {
	e := newEnv(t, okRender(map[string]any{"kind": "email", "cell_index": 2}, map[string]any{"kind": "drive-path", "cell_index": 4}), nil)
	a := e.token(t, userA)
	v := e.upload(t, a, nbJSON, map[string]string{"title": "検査あり"}).json(t)
	slug := v["slug"].(string)
	if v["status"] != "checked" || v["open_findings"] != float64(2) {
		t.Fatalf("見つかったものがあれば checked: %v", v)
	}
	if r := e.patch(a, slug, `{"visibility":"public"}`); r.code != 409 {
		t.Fatalf("未許可があれば公開できない: %d %s", r.code, r.body)
	}
	allow := func(kind string, cell int, ok bool) resp {
		return e.do("PUT", "/notebooks/"+slug+"/findings", a, "application/json", strings.NewReader(fmt.Sprintf(`{"kind":%q,"cell_index":%d,"allowed":%v}`, kind, cell, ok)))
	}
	if r := allow("email", 2, true); r.code != 200 || r.json(t)["status"] != "checked" {
		t.Fatalf("1 件だけ許可: %d %s", r.code, r.body)
	}
	if r := allow("nope", 1, true); r.code != 404 {
		t.Fatalf("無い検査結果は 404: %d", r.code)
	}
	if r := allow("drive-path", 4, true); r.code != 200 || r.json(t)["status"] != "rendered" {
		t.Fatalf("すべて許可で rendered: %d %s", r.code, r.body)
	}
	if r := e.patch(a, slug, `{"visibility":"public"}`); r.code != 200 {
		t.Fatalf("公開できる: %d %s", r.code, r.body)
	}
	// 許可を外すと、非公開に戻る
	if r := allow("drive-path", 4, false); r.json(t)["visibility"] != "private" || r.json(t)["status"] != "checked" {
		t.Fatalf("許可を外すと非公開に戻る: %s", r.body)
	}
	// 他人は許可できない
	b := e.token(t, userB)
	if r := e.do("PUT", "/notebooks/"+slug+"/findings", b, "application/json", strings.NewReader(`{"kind":"email","cell_index":2,"allowed":true}`)); r.code != 404 {
		t.Fatalf("他人は 404: %d", r.code)
	}
}

func TestUploadLimitsAndErrors(t *testing.T) {
	e := newEnv(t, okRender(), func(c *config) { c.MaxNotebookBytes = 200; c.MaxNotebooksPerUser = 1 })
	a := e.token(t, userA)
	if r := e.upload(t, a, `{"a":"`+strings.Repeat("x", 300)+`"}`, nil); r.code != 413 {
		t.Fatalf("大きすぎる: %d", r.code)
	}
	if r := e.upload(t, a, `not json`, nil); r.code != 422 {
		t.Fatalf("JSON でない: %d", r.code)
	}
	if r := e.upload(t, a, "", nil); r.code != 400 {
		t.Fatalf("ファイルなし: %d", r.code)
	}
	for name, f := range map[string]map[string]string{
		"URL の形": {"competition_url": "javascript:alert(1)"},
		"長すぎる題":  {"title": strings.Repeat("あ", 201)},
		"colab":  {"colab_path": "../../etc/passwd"},
		"colab2": {"colab_path": "a b"},
	} {
		if r := e.upload(t, a, nbJSON, f); r.code != 400 {
			t.Errorf("%s は 400: %d", name, r.code)
		}
	}
	if r := e.do("POST", "/notebooks", a, "application/json", strings.NewReader(nbJSON)); r.code != 400 {
		t.Fatalf("multipart でない: %d", r.code)
	}
	if r := e.upload(t, a, nbJSON, nil); r.code != 201 {
		t.Fatalf("1 件目: %d %s", r.code, r.body)
	}
	if r := e.upload(t, a, nbJSON, nil); r.code != 409 {
		t.Fatalf("件数の上限: %d", r.code)
	}
}

func TestRendererFailures(t *testing.T) {
	status := 422
	e := newEnv(t, func(*http.Request) (int, any) { return status, map[string]string{"error": "x"} }, nil)
	a := e.token(t, userA)
	if r := e.upload(t, a, nbJSON, nil); r.code != 422 || strings.Contains(string(r.body), "x") && !strings.Contains(string(r.body), "ノートブック") {
		t.Fatalf("renderer が 422: %d %s", r.code, r.body)
	}
	status = 500
	if r := e.upload(t, a, nbJSON, nil); r.code != 502 {
		t.Fatalf("renderer が落ちている: %d", r.code)
	}
	var n int
	_ = e.pool.QueryRow(context.Background(), `SELECT count(*) FROM notebooks`).Scan(&n)
	if n != 0 {
		t.Fatalf("失敗したら何も残さない: %d", n)
	}
}

func TestSlugsAreUnique(t *testing.T) {
	e := newEnv(t, okRender(), nil)
	a := e.token(t, userA)
	s1 := e.upload(t, a, nbJSON, map[string]string{"title": "Same Title"}).json(t)["slug"]
	s2 := e.upload(t, a, nbJSON, map[string]string{"title": "Same Title"}).json(t)["slug"]
	if s1 != "same-title" || s2 != "same-title-2" {
		t.Fatalf("slug: %v %v", s1, s2)
	}
}

func TestSecurityHeadersAndBadPaths(t *testing.T) {
	e := newEnv(t, okRender(), nil)
	r := e.do("GET", "/notebooks", "", "", nil)
	if r.hdr.Get("X-Content-Type-Options") != "nosniff" || !strings.Contains(r.hdr.Get("Content-Security-Policy"), "sandbox") || r.hdr.Get("Cache-Control") != "no-store" {
		t.Fatalf("ヘッダー: %v", r.hdr)
	}
	for _, p := range []string{"/notebooks/NOPE", "/notebooks/a..b", "/notebooks/x/assets/a.html"} {
		if code := e.do("GET", p, "", "", nil).code; code != 404 {
			t.Errorf("%s は 404: %d", p, code)
		}
	}
	// パスの . と .. は、ルーターが整えて移す（中身には届かない）
	if code := e.do("GET", "/notebooks/x/assets/../../x", "", "", nil).code; code == 200 {
		t.Errorf("パスの .. は通らない: %d", code)
	}
	// 不正なトークンは、未ログインとして扱う（公開は見られる・非公開は 404・書き込みは 401）
	a := e.token(t, userA)
	slug := e.upload(t, a, nbJSON, map[string]string{"title": "T"}).json(t)["slug"].(string)
	if code := e.do("GET", "/notebooks/"+slug, "garbage", "", nil).code; code != 404 {
		t.Errorf("非公開は、不正なトークンでは 404: %d", code)
	}
	e.patch(a, slug, `{"visibility":"public"}`)
	if code := e.do("GET", "/notebooks/"+slug, "garbage", "", nil).code; code != 200 {
		t.Errorf("公開は、不正なトークンでも見られる: %d", code)
	}
	if code := e.upload(t, "garbage", nbJSON, nil).code; code != 401 {
		t.Errorf("書き込みは、不正なトークンで 401: %d", code)
	}
}
