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
FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 DEBIAN_FRONTEND=noninteractive
WORKDIR /app
# libatomic1: required by the Node.js driver bundled with Playwright (missing from slim images).
RUN apt-get update \
 && apt-get install -y --no-install-recommends libatomic1 \
 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
RUN pip install -r requirements.txt
RUN python -m playwright install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/*
COPY crashtest/ crashtest/
COPY portal/ portal/
COPY demo_site/ demo_site/
COPY run.py config.example.toml ./
COPY --from=web /web/dist web/dist
EXPOSE 8765
VOLUME ["/app/data"]
CMD ["python", "-m", "portal", "--host", "0.0.0.0", "--no-browser"]
