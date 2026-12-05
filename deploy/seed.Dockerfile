# 取り込み（seed）用の 1 本のイメージ（Cloud Run Job）。renderer（Python）と API の seed（Go）、見本のノートブックを同居させる。
# 本番では Mac から DB に届かないので、取り込みは Cloud Run の中で行う。公開側（画面・API）には載せない。
# ビルドの文脈は、リポジトリの根。除外は deploy/seed.Dockerfile.dockerignore（BuildKit が使う。DOCKER_BUILDKIT=1）。
FROM golang:1.26.10 AS build
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download && go mod verify
COPY backend/*.go ./
COPY backend/migrations ./migrations
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /api .

FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY renderer/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
# renderer/Dockerfile と同じ部品（画面用の static/ は要らない）
COPY gallery/__init__.py gallery/check.py gallery/render.py ./gallery/
COPY gallery/templates/_article.html ./gallery/templates/_article.html
COPY renderer/server.py ./server.py
COPY --from=build /api /usr/local/bin/api
COPY notebooks /seed/notebooks
COPY backend/seed/manifest.json /seed/manifest.json
COPY deploy/seed-entrypoint.sh /usr/local/bin/seed-entrypoint.sh
RUN useradd --system --uid 10001 --no-create-home seeder && chmod 0555 /usr/local/bin/seed-entrypoint.sh
USER 10001:10001
ENTRYPOINT ["/usr/local/bin/seed-entrypoint.sh"]
