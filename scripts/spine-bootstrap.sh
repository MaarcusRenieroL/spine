#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT_DIR/.env"
COMPOSE_FILE="$ROOT_DIR/docker/docker-compose.yml"

if ! command -v docker >/dev/null 2>&1; then
  echo "Error: docker is not installed. Install Docker (brew install --cask docker / apt install docker.io) and retry."
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "Error: docker compose plugin is not available."
  exit 1
fi

gen_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  else
    head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

if [ ! -f "$ENV_FILE" ]; then
  echo "Generating $ENV_FILE with secure random secrets..."
  cat >"$ENV_FILE" <<EOF
POSTGRES_DB=spine
POSTGRES_USER=spine
POSTGRES_PASSWORD=$(gen_secret)
SPINE_JWT_SECRET=$(gen_secret)
SPINE_PORT=3000
EOF
  chmod 600 "$ENV_FILE"
fi

echo "Starting Spine server + Postgres via docker compose..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d --build

PORT="$(grep -E '^SPINE_PORT=' "$ENV_FILE" | cut -d= -f2 || echo 3000)"
PORT="${PORT:-3000}"
HEALTH_URL="http://127.0.0.1:${PORT}/health"

echo "Waiting for Spine server health at $HEALTH_URL..."
for _ in $(seq 1 30); do
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

if ! curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
  echo "Error: Spine server did not become healthy in time. Check 'make logs'."
  exit 1
fi

HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || ipconfig getifaddr en0 2>/dev/null || echo 127.0.0.1)"
PAIR_URL="http://${HOST_IP}:${PORT}"
PAIR_JSON="{\"serverUrl\":\"${PAIR_URL}\"}"

echo ""
echo "Spine is live! Health:"
curl -fsS "$HEALTH_URL"
echo ""
echo ""
echo "Mobile Server Pairing Payload:"
echo "  $PAIR_JSON"
if command -v qrencode >/dev/null 2>&1; then
  echo ""
  qrencode -t ANSIUTF8 "$PAIR_JSON"
fi
