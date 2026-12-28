FROM node:22-bookworm-slim AS frontend
WORKDIR /build
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM python:3.12-slim-bookworm
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8000
COPY requirements-api.txt ./
RUN pip install --no-cache-dir -r requirements-api.txt
COPY *.ttf *.otf prepare_fonts.py ./
RUN python prepare_fonts.py
COPY api_server.py background_mask.py config.py poster.py bg*.png slogan*.png ./
COPY assets/backgrounds/ ./assets/backgrounds/
COPY template_files/ ./template_files/
COPY --from=frontend /build/dist/ ./web/dist/
RUN chmod -R a+rX /app
USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ['PORT'] + '/api/health', timeout=3)"
CMD ["sh", "-c", "exec uvicorn api_server:app --host 0.0.0.0 --port \"$PORT\""]
