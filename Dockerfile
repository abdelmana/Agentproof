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

# --- 2. Runtime: official Playwright image (Chromium and its system libraries preinstalled) ---
ARG PLAYWRIGHT_VERSION=1.66.0
FROM mcr.microsoft.com/playwright/python:v${PLAYWRIGHT_VERSION}-noble
ARG PLAYWRIGHT_VERSION
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_BREAK_SYSTEM_PACKAGES=1
WORKDIR /app
COPY requirements.txt ./
# Keep the Python package on the exact version whose browsers ship in the base image.
RUN python3 -m pip install -r requirements.txt "playwright==${PLAYWRIGHT_VERSION}"
COPY crashtest/ crashtest/
COPY portal/ portal/
COPY demo_site/ demo_site/
COPY run.py config.example.toml ./
COPY --from=web /web/dist web/dist
EXPOSE 8765
VOLUME ["/app/data"]
CMD ["python3", "-m", "portal", "--host", "0.0.0.0", "--no-browser"]
