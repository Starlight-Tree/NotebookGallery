#!/bin/sh
# 取り込み（seed）用のイメージの入口（Cloud Run Job）。renderer（Python）を背景で起動し、応答するのを待ってから `api seed` を流す。
# seed の終了コードをそのまま返す（renderer は後始末で止める）。
set -u
cd /app
python server.py &
renderer=$!

ready=0
i=0
while [ "$i" -lt 30 ]; do
  if python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2).status == 200 else 1)" 2>/dev/null; then
    ready=1
    break
  fi
  i=$((i + 1))
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "renderer が起動しませんでした" >&2
  kill "$renderer" 2>/dev/null
  exit 1
fi

RENDERER_URL=http://127.0.0.1:8000 /usr/local/bin/api seed "$@"
rc=$?
kill "$renderer" 2>/dev/null
exit "$rc"
