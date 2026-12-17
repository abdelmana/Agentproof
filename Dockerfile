# Agentproof — portal + engine in one image.
#   docker build -t agentproof .
#   docker run --rm -p 8765:8765 --env-file .env -v "$PWD/data:/app/data" agentproof
# Mount your own config with -v "$PWD/config.toml:/app/config.toml" (defaults to config.example.toml).

# --- 1. Web UI -------------------------------------------------------------------
FROM node:22-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# --- 2. Python runtime with Chromium ---------------------------------------------------
# Pinned to Debian 12 (bookworm): a distribution Playwright's system-dependency installer supports.
FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 DEBIAN_FRONTEND=noninteractive
WORKDIR /app
COPY requirements.txt ./
RUN pip install -r requirements.txt
RUN python -m playwright install-deps chromium \
 && python -m playwright install chromium \
 && rm -rf /var/lib/apt/lists/*
COPY crashtest/ crashtest/
COPY portal/ portal/
COPY demo_site/ demo_site/
COPY run.py config.example.toml ./
COPY --from=web /web/dist web/dist
EXPOSE 8765
VOLUME ["/app/data"]
CMD ["python", "-m", "portal", "--host", "0.0.0.0", "--no-browser"]
