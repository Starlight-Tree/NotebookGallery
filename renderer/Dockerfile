# NotebookGallery の renderer（Python）のイメージ。利用者のノートブックを扱うので、非 root・読み取り専用の想定で最小に作る。
# ビルドの文脈は、リポジトリの根（gallery/ を部品として入れるため）。docker-compose.yml の renderer を参照。
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY renderer/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
# 画面用の static/ と、静的サイトの index.html・base.html は要らない（断片の _article.html だけ使う）
COPY gallery/__init__.py gallery/check.py gallery/render.py ./gallery/
COPY gallery/templates/_article.html ./gallery/templates/_article.html
COPY renderer/server.py ./server.py
RUN useradd --system --uid 10001 --no-create-home renderer
USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=5s --timeout=3s --retries=10 --start-period=3s \
  CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2).status == 200 else 1)"]
CMD ["python", "server.py"]
