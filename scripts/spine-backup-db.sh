#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$ROOT_DIR/backups"
RETENTION_DAYS="${SPINE_BACKUP_RETENTION_DAYS:-14}"
VERIFY_ONLY=0

if [ "${1:-}" = "--verify" ]; then
  VERIFY_ONLY=1
fi

mkdir -p "$BACKUP_DIR"

if [ "$VERIFY_ONLY" -eq 1 ]; then
  LATEST="$(ls -1t "$BACKUP_DIR"/spine-pg-*.sql.gz 2>/dev/null | head -n 1 || true)"
  if [ -z "$LATEST" ]; then
    echo "No backup archive found in $BACKUP_DIR"
    exit 1
  fi
  echo "Verifying $LATEST..."
  gzip -t "$LATEST"
  gzip -dc "$LATEST" | head -n 5 | grep -q "PostgreSQL database dump"
  echo "Verified OK: $LATEST"
  exit 0
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_FILE="$BACKUP_DIR/spine-pg-${STAMP}.sql.gz"
PG_USER="${POSTGRES_USER:-spine}"
PG_DB="${POSTGRES_DB:-spine}"
PG_CONTAINER="${SPINE_PG_CONTAINER:-root-postgres}"

echo "Dumping Postgres ($PG_DB) from container $PG_CONTAINER..."
docker exec "$PG_CONTAINER" pg_dump -U "$PG_USER" "$PG_DB" | gzip -9 >"$OUT_FILE"
gzip -t "$OUT_FILE"

echo "Pruning backups older than ${RETENTION_DAYS} days..."
find "$BACKUP_DIR" -name "spine-pg-*.sql.gz" -type f -mtime +"$RETENTION_DAYS" -delete

echo "Snapshot complete: $OUT_FILE"
