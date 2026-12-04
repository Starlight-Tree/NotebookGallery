package main

// ログインの確認。ログイン（セッション・JWT の発行）は Better Auth（画面のサーバーの中）の仕事で、この API は扱わない。
// 画面のサーバーが、ログイン中の人の JWT を Authorization: Bearer <JWT> で送ってくるので、ここで確かめる。
//   - 署名の検証は、Better Auth の JWKS（AUTH_JWKS_URL）の公開鍵（ES256）だけで行う。alg=none・HS256・RS256 は受け付けない。
//     iss は AUTH_BASE_URL、aud は AUTH_AUDIENCE。exp・iss・aud・sub は必須
//   - 利用者の ID は、検証に通ったトークンの sub だけから取る
//   - トークンの中身・Authorization ヘッダはログに出さない（失敗の種類だけ）
//   - 鍵を取れないときは、前に取れた鍵で続ける。前の鍵が無ければ検証できない（呼び出し側は 503）

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
)

const (
	jwtLeeway         = 10 * time.Second
	jwksFetchTimeout  = 5 * time.Second
	maxJWKSBytes      = 1_000_000
	jwksKeysTTL       = 600 * time.Second
	jwksMinRefreshGap = 60 * time.Second // 未知の kid を理由にした取り直しの最小間隔（でたらめな kid での増幅を防ぐ）
)

var (
	errInvalidToken    = errors.New("invalid token")
	errAuthUnavailable = errors.New("auth unavailable")
)

// Better Auth の利用者 ID（英数字と _ -）
var userIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

type identity struct {
	Sub   string
	Email string
}

func b64(raw any) ([]byte, bool) {
	s, ok := raw.(string)
	if !ok {
		return nil, false
	}
	out, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(s, "="))
	return out, err == nil
}

// parseJWK は、使ってよい鍵（EC P-256 の ES256）だけを返す。
func parseJWK(item map[string]any) (*ecdsa.PublicKey, bool) {
	alg, _ := item["alg"].(string)
	if item["kty"] != "EC" || item["crv"] != "P-256" || (alg != "" && alg != "ES256") {
		return nil, false
	}
	x, ok1 := b64(item["x"])
	y, ok2 := b64(item["y"])
	if !ok1 || !ok2 {
		return nil, false
	}
	pub := &ecdsa.PublicKey{Curve: elliptic.P256(), X: new(big.Int).SetBytes(x), Y: new(big.Int).SetBytes(y)}
	if !pub.Curve.IsOnCurve(pub.X, pub.Y) {
		return nil, false
	}
	return pub, true
}

func parseKeys(doc map[string]any) map[string]*ecdsa.PublicKey {
	keys := map[string]*ecdsa.PublicKey{}
	items, _ := doc["keys"].([]any)
	for _, it := range items {
		m, ok := it.(map[string]any)
		if !ok {
			continue
		}
		kid, _ := m["kid"].(string)
		if kid == "" {
			continue
		}
		if k, ok := parseJWK(m); ok {
			keys[kid] = k
		}
	}
	return keys
}

// jwksCache は JWKS の公開鍵の置き場。期限が来たら取り直し、未知の kid は間隔を空けて取り直す。
type jwksCache struct {
	url    string
	client *http.Client
	logf   func(string, ...any)

	mu          sync.Mutex
	keys        map[string]*ecdsa.PublicKey
	fetchedAt   time.Time
	attemptedAt time.Time
}

func newJWKSCache(url string, logf func(string, ...any)) *jwksCache {
	return &jwksCache{url: url, client: &http.Client{Timeout: jwksFetchTimeout}, logf: logf, keys: map[string]*ecdsa.PublicKey{}}
}

func (c *jwksCache) fetch() (map[string]*ecdsa.PublicKey, error) {
	req, err := http.NewRequest(http.MethodGet, c.url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "notebookgallery-api/1.0")
	resp, err := c.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return nil, errors.New("http status")
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxJWKSBytes+1))
	if err != nil {
		return nil, err
	}
	if len(body) > maxJWKSBytes {
		return nil, errors.New("JWKS が大きすぎます")
	}
	var doc map[string]any
	if err := json.Unmarshal(body, &doc); err != nil {
		return nil, err
	}
	return parseKeys(doc), nil
}

func (c *jwksCache) key(kid string) (*ecdsa.PublicKey, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := time.Now()
	expired := c.fetchedAt.IsZero() || now.Sub(c.fetchedAt) >= jwksKeysTTL
	if !expired {
		if k, ok := c.keys[kid]; ok {
			return k, nil
		}
	}
	recently := !c.attemptedAt.IsZero() && now.Sub(c.attemptedAt) < jwksMinRefreshGap
	if recently && len(c.keys) > 0 {
		return c.keys[kid], nil
	}
	c.attemptedAt = now
	keys, err := c.fetch()
	if err != nil {
		// 失敗の種類だけを残す（URL・本文は出さない）。前の鍵があれば、それで検証を続ける
		c.logf("JWKS を取得できませんでした (%T)", err)
		if len(c.keys) == 0 {
			return nil, errAuthUnavailable
		}
		return c.keys[kid], nil
	}
	c.keys = keys
	c.fetchedAt = time.Now()
	return c.keys[kid], nil
}

type jwtVerifier struct {
	issuer   string
	audience string
	cache    *jwksCache
}

func newJWTVerifier(cfg config, logf func(string, ...any)) *jwtVerifier {
	return &jwtVerifier{issuer: cfg.AuthIssuer, audience: cfg.AuthAudience, cache: newJWKSCache(cfg.AuthJWKSURL, logf)}
}

func claimTime(claims map[string]any, name string) (float64, bool, bool) {
	raw, present := claims[name]
	if !present {
		return 0, false, true
	}
	f, ok := raw.(float64)
	return f, true, ok
}

func audienceMatches(claim any, want string) bool {
	switch v := claim.(type) {
	case string:
		return v == want
	case []any:
		for _, a := range v {
			if s, ok := a.(string); ok && s == want {
				return true
			}
		}
	}
	return false
}

// verify はトークンを検証して、ログイン中の人を返す。受け付けないときは errInvalidToken、鍵が取れないときは errAuthUnavailable。
func (v *jwtVerifier) verify(token string) (identity, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return identity{}, errInvalidToken
	}
	headerRaw, ok := b64(parts[0])
	if !ok {
		return identity{}, errInvalidToken
	}
	var header map[string]any
	if err := json.Unmarshal(headerRaw, &header); err != nil || header == nil {
		return identity{}, errInvalidToken
	}
	alg, _ := header["alg"].(string)
	kid, _ := header["kid"].(string)
	if alg != "ES256" || kid == "" {
		return identity{}, errInvalidToken
	}
	key, err := v.cache.key(kid)
	if err != nil {
		return identity{}, err
	}
	if key == nil {
		return identity{}, errInvalidToken
	}
	sig, ok := b64(parts[2])
	if !ok || len(sig) != 64 {
		return identity{}, errInvalidToken
	}
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if !ecdsa.Verify(key, digest[:], new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:])) {
		return identity{}, errInvalidToken
	}
	payloadRaw, ok := b64(parts[1])
	if !ok {
		return identity{}, errInvalidToken
	}
	var claims map[string]any
	if err := json.Unmarshal(payloadRaw, &claims); err != nil || claims == nil {
		return identity{}, errInvalidToken
	}
	for _, name := range []string{"exp", "iss", "aud", "sub"} {
		if _, ok := claims[name]; !ok {
			return identity{}, errInvalidToken
		}
	}
	now := float64(time.Now().UnixNano()) / 1e9
	leeway := jwtLeeway.Seconds()
	exp, _, ok := claimTime(claims, "exp")
	if !ok || exp <= now-leeway {
		return identity{}, errInvalidToken
	}
	if nbf, present, ok := claimTime(claims, "nbf"); !ok || (present && nbf > now+leeway) {
		return identity{}, errInvalidToken
	}
	if iat, present, ok := claimTime(claims, "iat"); !ok || (present && iat > now+leeway) {
		return identity{}, errInvalidToken
	}
	if iss, _ := claims["iss"].(string); iss != v.issuer {
		return identity{}, errInvalidToken
	}
	if !audienceMatches(claims["aud"], v.audience) {
		return identity{}, errInvalidToken
	}
	sub, _ := claims["sub"].(string)
	if !userIDPattern.MatchString(sub) {
		return identity{}, errInvalidToken
	}
	email, _ := claims["email"].(string)
	return identity{Sub: sub, Email: strings.ToLower(strings.TrimSpace(email))}, nil
}
