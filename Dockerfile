# Replayd: one container that serves the API and the built web app.
#   docker build -t replayd .
#   docker run -p 8000:8000 --env-file backend/.env replayd
# Needs DATABASE_URL, REPLAYD_SECRET and REPLAYD_PUBLIC_URL (production checks are on).

# ---- 1. build the frontend -------------------------------------------------------------------
FROM node:26-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- 2. the server ---------------------------------------------------------------------------
FROM python:3.15-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    # Production checks on (REPLAYD_SECRET and DATABASE_URL must be provided), reachable from the host's
    # proxy, and trusting its X-Forwarded-* headers. Only expose the container through that proxy.
    REPLAYD_ENV=production \
    HOST=0.0.0.0 \
    PORT=8000 \
    FORWARDED_ALLOW_IPS=*

WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install -r requirements.txt

COPY backend/app ./app
COPY backend/run.py ./
COPY --from=frontend /app/frontend/dist /app/frontend/dist

# Don't run as root.
RUN useradd --system --uid 10001 replayd
USER replayd

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ[\"PORT\"]}/api/health', timeout=4)"
CMD ["python", "run.py"]
