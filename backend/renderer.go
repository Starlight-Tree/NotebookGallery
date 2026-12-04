package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"
)

const (
	renderTimeout   = 60 * time.Second
	maxRenderedBody = 64 << 20 // renderer の応答の上限（図を base64 で含む）
)

type rendererClient struct {
	base   string
	client *http.Client
}

func newRendererClient(base string) *rendererClient {
	return &rendererClient{base: base, client: &http.Client{Timeout: renderTimeout}}
}

type renderedAsset struct {
	Name        string
	ContentType string
	Data        []byte
}

type renderedFinding struct {
	Kind      string `json:"kind"`
	CellIndex int    `json:"cell_index"`
}

type rendered struct {
	Title    string // ノートブックの先頭の H1（無ければ空）
	HTML     string
	Assets   []renderedAsset
	Preview  string
	Findings []renderedFinding
	Cells    int
}

// render は renderer（内部のサービス）に、ノートブックの描画と検査を頼む。
func (c *rendererClient) render(ctx context.Context, notebook []byte, title, assetPrefix string) (rendered, *httpError) {
	q := url.Values{}
	q.Set("prefix", assetPrefix)
	if title != "" {
		q.Set("title", title)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.base+"/render?"+q.Encode(), bytes.NewReader(notebook))
	if err != nil {
		return rendered{}, dbFailure(err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.client.Do(req)
	if err != nil {
		return rendered{}, &httpError{status: http.StatusBadGateway, detail: detailRenderDown, cause: err}
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxRenderedBody+1))
	if err != nil || len(body) > maxRenderedBody {
		return rendered{}, &httpError{status: http.StatusBadGateway, detail: detailRenderDown, cause: fmt.Errorf("renderer response")}
	}
	switch {
	case resp.StatusCode == http.StatusUnprocessableEntity:
		return rendered{}, newHTTPError(http.StatusUnprocessableEntity, detailRenderFailed)
	case resp.StatusCode != http.StatusOK:
		return rendered{}, &httpError{status: http.StatusBadGateway, detail: detailRenderDown, cause: fmt.Errorf("renderer status %d", resp.StatusCode)}
	}
	var raw struct {
		Title  *string `json:"title"`
		HTML   string  `json:"html"`
		Assets []struct {
			Name        string `json:"name"`
			ContentType string `json:"content_type"`
			Data        string `json:"data"`
		} `json:"assets"`
		Preview  *string           `json:"preview"`
		Findings []renderedFinding `json:"findings"`
		Cells    int               `json:"cells"`
	}
	if err := json.Unmarshal(body, &raw); err != nil {
		return rendered{}, &httpError{status: http.StatusBadGateway, detail: detailRenderDown, cause: err}
	}
	out := rendered{HTML: raw.HTML, Findings: raw.Findings, Cells: raw.Cells}
	if raw.Title != nil {
		out.Title = *raw.Title
	}
	if raw.Preview != nil {
		out.Preview = *raw.Preview
	}
	for _, a := range raw.Assets {
		if !assetNamePattern.MatchString(a.Name) || !allowedAssetType(a.ContentType) {
			continue // 想定外の名前・種類は、取り込まない
		}
		data, err := base64.StdEncoding.DecodeString(a.Data)
		if err != nil {
			continue
		}
		out.Assets = append(out.Assets, renderedAsset{Name: a.Name, ContentType: a.ContentType, Data: data})
	}
	return out, nil
}

func allowedAssetType(t string) bool {
	return t == "image/png" || t == "image/jpeg" || t == "image/svg+xml"
}
