# NotebookGallery の API（Go）のイメージ。標準ライブラリと pgx だけなので、CGo なしで静的にビルドして distroless に置く（シェルも curl も無い）。
# ビルドの文脈は backend/。依存は go.sum で固定し、go mod verify で内容を確かめてからビルドする。
FROM golang:1.26.10 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download && go mod verify
COPY *.go ./
COPY migrations ./migrations
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /api .

FROM gcr.io/distroless/static-debian12
COPY --from=build /api /api
USER 10001:10001
EXPOSE 8000
# 引数なしは API の起動。道具は `/api migrate`・`/api healthcheck`（docker-compose.yml）
ENTRYPOINT ["/api"]
